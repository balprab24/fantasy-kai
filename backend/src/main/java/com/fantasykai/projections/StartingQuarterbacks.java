package com.fantasykai.projections;

import com.fantasykai.projections.AvailabilityService.RosterEntry;
import com.fantasykai.projections.RegularQuarterbacks.PastGame;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Who plays quarterback for each team in a week: the healthy one highest on Sleeper's depth chart
 * ({@code player_day}). A projection is made from a player's own history, so two quarterbacks of one
 * team both have one and only one of them plays; the chart is what says which.
 *
 * <p>Sleeper moves a starter down its chart once he is ruled out. When a team's regular quarterback is healthy
 * again and still below the man who filled in, either could play, so both count until the chart puts him back
 * on top ({@link RegularQuarterbacks#healthyAgain}). That takes no game status in either feed. With one, even
 * Questionable, only the man the chart has first counts.
 *
 * <p>The chart is the newest day read <strong>before the game kicked off</strong>, so a starter hurt
 * during the game is still who started it, and at most a week old: an older one is no news about this
 * game, and on a Tuesday the last chart for a Monday game is exactly that old. The day counts for the
 * whole team, so nobody is read off a chart he has since left.
 *
 * <p>A team is absent when the chart does not say: none that recent, nobody healthy on it, or two
 * level at the top, which is a trade the roster feed has not caught up with. Playoff weeks have no
 * rosters here, and so no answer.
 */
@Component
public class StartingQuarterbacks {

    public record Quarterback(long playerId, String name) {}

    /**
     * Who could play for a team.
     *
     * @param first     the healthy one highest on the chart
     * @param returning its regular quarterback, healthy again with no game status, while the chart still has
     *                  {@code first} above him; null for nobody
     */
    public record Starters(Quarterback first, Quarterback returning) {}

    /** @param seenOn null for one Sleeper has said nothing about all week, and then so is the rest */
    private record Charted(int teamId, String team, LocalDate seenOn, Integer order, String injury,
            Quarterback player) {

        /** The same man on a day Sleeper did not have him: it has said nothing about him. */
        Charted unseen() {
            return new Charted(teamId, team, null, null, null, player);
        }
    }

    /** @param backups everybody the chart keeps off the board */
    private record Chart(String team, Starters starters, List<Quarterback> backups) {}

    /** Driven by the ~100 rostered quarterbacks, so it reads player_day by its key however long that gets. */
    private static final String CHARTS = """
            SELECT q.team_id, t.abbr AS team, d.seen_on, d.injury_status, q.player_id, p.full_name,
                   CASE WHEN d.depth_chart_position = 'QB' THEN d.depth_chart_order END AS chart_order
              FROM unnest(?, ?) AS q (player_id, team_id)
              JOIN games g ON q.team_id IN (g.home_team_id, g.away_team_id)
                          AND g.season = ? AND g.week = ? AND g.season_type = 'REG' AND g.delisted_at IS NULL
              JOIN teams t ON t.id = q.team_id
              JOIN players p ON p.id = q.player_id
              LEFT JOIN player_day d ON d.player_id = q.player_id
                                    AND d.seen_on >= (g.kickoff_at AT TIME ZONE 'America/New_York')::date - 7
                                    AND d.seen_at < g.kickoff_at
            """;

    private final JdbcTemplate jdbc;
    private final AvailabilityService availability;
    private final RegularQuarterbacks regulars;

    public StartingQuarterbacks(JdbcTemplate jdbc, AvailabilityService availability, RegularQuarterbacks regulars) {
        this.jdbc = jdbc;
        this.availability = availability;
        this.regulars = regulars;
    }

    /** By team abbreviation. A team the chart says nothing about is not in it. */
    public Map<String, Starters> forWeek(int season, int week) {
        if (week > 18) {
            return Map.of();
        }
        SeasonWeek target = new SeasonWeek(season, week);
        Map<Long, RosterEntry> roster = availability.roster(target);
        return charts(target, roster, availability.forWeek(target, roster)).stream()
                .collect(Collectors.toMap(Chart::team, Chart::starters));
    }

    /**
     * By player: who starts instead of him, for every quarterback below that man on the chart or off it. Hurt or
     * not, because a starter Sleeper has moved down is not ranked beside his stand-in until he has no game status.
     *
     * <p>Two kinds are not in it, and how they are listed decides about them, as it does for anybody. One is Out or
     * on a reserve list in the official report, which is why he is not ranked. The other is hurt and still above
     * the man who starts: Doubtful, say, before Sleeper has ruled him out.
     *
     * @param roster {@link AvailabilityService#roster} for {@code week}, already read
     * @param known  {@link AvailabilityService#forWeek(SeasonWeek, Map)} for the same
     */
    public Map<Long, Quarterback> startingInsteadOf(SeasonWeek week, Map<Long, RosterEntry> roster,
            Map<Long, Availability> known) {
        Map<Long, Quarterback> instead = new HashMap<>();
        for (Chart chart : charts(week, roster, known)) {
            chart.backups().forEach(backup -> instead.put(backup.playerId(), chart.starters().first()));
        }
        return instead;
    }

    /** One for each team whose chart says who starts. */
    private List<Chart> charts(SeasonWeek week, Map<Long, RosterEntry> roster, Map<Long, Availability> known) {
        List<RosterEntry> rostered = roster.values().stream().filter(entry -> "QB".equals(entry.position())).toList();
        if (rostered.isEmpty()) {
            return List.of();
        }
        Map<Integer, List<Charted>> byTeam = jdbc.query(con -> {
            var ps = con.prepareStatement(CHARTS);
            ps.setArray(1, con.createArrayOf("bigint", rostered.stream().map(RosterEntry::playerId).toArray()));
            ps.setArray(2, con.createArrayOf("int", rostered.stream().map(RosterEntry::teamId).toArray()));
            ps.setInt(3, week.season());
            ps.setInt(4, week.week());
            return ps;
        }, (rs, n) -> new Charted(rs.getInt("team_id"), rs.getString("team"),
                rs.getObject("seen_on", LocalDate.class), rs.getObject("chart_order", Integer.class),
                rs.getString("injury_status"), new Quarterback(rs.getLong("player_id"), rs.getString("full_name"))))
                .stream().collect(Collectors.groupingBy(Charted::teamId));
        Map<Integer, List<PastGame<Long>>> lastGames = regulars.lastGames(week);
        return byTeam.entrySet().stream()
                .flatMap(team -> chart(team.getValue(), known, lastGames.getOrDefault(team.getKey(), List.of())).stream())
                .toList();
    }

    /** @param rows one team's: every quarterback it has, on every day Sleeper had him */
    private static Optional<Chart> chart(List<Charted> rows, Map<Long, Availability> known,
            List<PastGame<Long>> lastGames) {
        LocalDate newest = rows.stream().map(Charted::seenOn).filter(Objects::nonNull).max(LocalDate::compareTo)
                .orElse(null);
        Map<Long, Charted> day = new HashMap<>();
        for (Charted row : rows) {
            if (newest != null && newest.equals(row.seenOn())) {
                day.put(row.player().playerId(), row);
            } else {
                day.putIfAbsent(row.player().playerId(), row.unseen());
            }
        }
        Map<Integer, List<Quarterback>> byOrder = day.values().stream()
                .filter(row -> row.order() != null && AvailabilityRules.expectedToPlay(
                        known.get(row.player().playerId()).status(), row.injury()))
                .collect(Collectors.groupingBy(Charted::order, TreeMap::new,
                        Collectors.mapping(Charted::player, Collectors.toList())));
        List<Quarterback> top = byOrder.isEmpty() ? List.of() : byOrder.values().iterator().next();
        if (top.size() != 1) {
            return Optional.empty();
        }
        Quarterback first = top.getFirst();
        int place = day.get(first.playerId()).order();
        Map<Long, Charted> behind = day.values().stream()
                .filter(row -> row.order() == null || row.order() > place)
                .collect(Collectors.toMap(row -> row.player().playerId(), row -> row));
        Quarterback returning = RegularQuarterbacks.healthyAgain(id -> behind.containsKey(id)
                        && AvailabilityRules.noGameStatus(known.get(id).status(), behind.get(id).injury()),
                first.playerId(), lastGames).map(id -> behind.get(id).player()).orElse(null);
        return Optional.of(new Chart(rows.getFirst().team(), new Starters(first, returning),
                behind.values().stream().map(Charted::player)
                        .filter(quarterback -> !quarterback.equals(returning)
                                && known.get(quarterback.playerId()).ranked()).toList()));
    }
}
