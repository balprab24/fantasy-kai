package com.fantasykai.projections;

import com.fantasykai.projections.AvailabilityService.RosterEntry;
import com.fantasykai.projections.RegularQuarterbacks.PastGame;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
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
 * <p>Nobody else counts, wherever the chart has him. A starter who is Doubtful can still be first on it, and from
 * 2015 to 2026 none of the 36 like that played.
 *
 * <p>The board waits before it takes one man off. Sleeper's Out carries no week, so early in a week it can still be
 * about the last game. If Sleeper lists him first and the official report does not rule him out, he keeps his place,
 * labelled, until this week's report covers his team ({@link ForBoard#outOnSleeper}).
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

    /**
     * What the chart decides for the board, by player.
     *
     * @param startingInstead who starts instead of him, for every quarterback it keeps off the board. Null when it
     *                        names nobody
     * @param outOnSleeper    who it lists first and only Sleeper has Out. On the board until this week's official
     *                        report covers his team, and off it after that
     */
    public record ForBoard(Map<Long, Quarterback> startingInstead, Set<Long> outOnSleeper) {}

    /**
     * @param reported whether anybody on his team is on this week's official report
     * @param seenOn   null for one Sleeper has said nothing about all week, and then so is the rest
     */
    private record Charted(int teamId, String team, boolean reported, LocalDate seenOn, Integer order, String injury,
            Quarterback player) {

        /** The same man on a day Sleeper did not have him: it has said nothing about him. */
        Charted unseen() {
            return new Charted(teamId, team, reported, null, null, null, player);
        }
    }

    /**
     * @param starters null when the chart does not say
     * @param off      everybody it keeps off the board
     */
    private record Chart(String team, Starters starters, List<Quarterback> off, Set<Quarterback> outOnSleeper) {}

    /** Driven by the ~100 rostered quarterbacks, so it reads player_day by its key however long that gets. */
    private static final String CHARTS = """
            SELECT q.team_id, t.abbr AS team, d.seen_on, d.injury_status, q.player_id, p.full_name,
                   CASE WHEN d.depth_chart_position = 'QB' THEN d.depth_chart_order END AS chart_order,
                   q.team_id IN (SELECT team_id FROM injury_report WHERE season = ? AND week = ?) AS reported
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
                .filter(chart -> chart.starters() != null)
                .collect(Collectors.toMap(Chart::team, Chart::starters));
    }

    /**
     * Every quarterback but the ones who could play is kept off the board. Hurt or not, and wherever the chart has
     * him: a hurt starter is not ranked beside his stand-in, even if Sleeper still has him first. The class says when
     * Sleeper's Out has to wait.
     *
     * <p>One who is Out or on a reserve list in the official report is not in it. That is why he is not ranked.
     *
     * @param roster {@link AvailabilityService#roster} for {@code week}, already read
     * @param known  {@link AvailabilityService#forWeek(SeasonWeek, Map)} for the same
     */
    public ForBoard forBoard(SeasonWeek week, Map<Long, RosterEntry> roster, Map<Long, Availability> known) {
        Map<Long, Quarterback> instead = new HashMap<>();
        Set<Long> outOnSleeper = new HashSet<>();
        for (Chart chart : charts(week, roster, known)) {
            Quarterback first = chart.starters() == null ? null : chart.starters().first();
            chart.off().forEach(quarterback -> instead.put(quarterback.playerId(), first));
            chart.outOnSleeper().forEach(quarterback -> outOnSleeper.add(quarterback.playerId()));
        }
        return new ForBoard(instead, outOnSleeper);
    }

    /** The newest reading of each man this week, whether or not his team plays. */
    private static final String NOW = """
            SELECT q.team_id, d.seen_on, d.injury_status, q.player_id,
                   CASE WHEN d.depth_chart_position = 'QB' THEN d.depth_chart_order END AS chart_order
              FROM unnest(?, ?) AS q (player_id, team_id)
              JOIN player_day d ON d.player_id = q.player_id AND d.seen_on BETWEEN ? AND ?
            """;

    /**
     * Every quarterback who should not start for his team in the weeks after this one. {@link #forBoard} is about one
     * game, and it takes a starter who is out for that game off the board. After it he is expected back, so his place
     * is his, and the man filling in has none.
     *
     * <p>That is the regular quarterback, by the count {@link RegularQuarterbacks} makes, if he is hurt now or healthy
     * again. Otherwise it is the first on the chart. A man on a reserve list is not expected back. A team
     * the chart says nothing about, or has two men level on, keeps them all.
     *
     * @param today the day it is, Eastern: a chart more than a week old is no news
     */
    public Set<Long> notStartingAfter(SeasonWeek week, Map<Long, RosterEntry> roster, Map<Long, Availability> known,
            LocalDate today) {
        List<RosterEntry> rostered = roster.values().stream().filter(entry -> "QB".equals(entry.position())).toList();
        if (rostered.isEmpty()) {
            return Set.of();
        }
        Map<Integer, List<Charted>> byTeam = jdbc.query(con -> {
            var ps = con.prepareStatement(NOW);
            ps.setArray(1, con.createArrayOf("bigint", rostered.stream().map(RosterEntry::playerId).toArray()));
            ps.setArray(2, con.createArrayOf("int", rostered.stream().map(RosterEntry::teamId).toArray()));
            ps.setObject(3, today.minusDays(7));
            ps.setObject(4, today);
            return ps;
        }, (rs, n) -> new Charted(rs.getInt("team_id"), null, false, rs.getObject("seen_on", LocalDate.class),
                rs.getObject("chart_order", Integer.class), rs.getString("injury_status"),
                new Quarterback(rs.getLong("player_id"), null)))
                .stream().collect(Collectors.groupingBy(Charted::teamId));
        Map<Integer, List<PastGame<Long>>> lastGames = regulars.lastGames(week);
        Set<Long> off = new HashSet<>();
        byTeam.forEach((team, rows) -> starterAfter(rows, known, lastGames.getOrDefault(team, List.of()))
                .ifPresent(starter -> rostered.stream()
                        .filter(entry -> entry.teamId() == team && entry.playerId() != starter)
                        .forEach(entry -> off.add(entry.playerId()))));
        return off;
    }

    private static Optional<Long> starterAfter(List<Charted> rows, Map<Long, Availability> known,
            List<PastGame<Long>> lastGames) {
        LocalDate newest = rows.stream().map(Charted::seenOn).max(LocalDate::compareTo).orElseThrow();
        Map<Long, Charted> day = rows.stream()
                .filter(row -> newest.equals(row.seenOn())
                        && AvailabilityRules.backLater(known.get(row.player().playerId()).status(), row.injury()))
                .collect(Collectors.toMap(row -> row.player().playerId(), row -> row));
        List<Long> first = day.values().stream().filter(row -> row.order() != null)
                .collect(Collectors.groupingBy(Charted::order, TreeMap::new,
                        Collectors.mapping(row -> row.player().playerId(), Collectors.toList())))
                .values().stream().findFirst().orElse(List.of());
        if (first.size() != 1) {
            return Optional.empty();
        }
        long top = first.getFirst();
        return RegularQuarterbacks.returning(id -> id != top && day.containsKey(id),
                id -> !AvailabilityRules.expectedToPlay(known.get(id).status(), day.get(id).injury()), top, lastGames)
                .or(() -> Optional.of(top));
    }

    /** One for each team that plays. */
    private List<Chart> charts(SeasonWeek week, Map<Long, RosterEntry> roster, Map<Long, Availability> known) {
        List<RosterEntry> rostered = roster.values().stream().filter(entry -> "QB".equals(entry.position())).toList();
        if (rostered.isEmpty()) {
            return List.of();
        }
        Map<Integer, List<Charted>> byTeam = jdbc.query(con -> {
            var ps = con.prepareStatement(CHARTS);
            ps.setInt(1, week.season());
            ps.setInt(2, week.week());
            ps.setArray(3, con.createArrayOf("bigint", rostered.stream().map(RosterEntry::playerId).toArray()));
            ps.setArray(4, con.createArrayOf("int", rostered.stream().map(RosterEntry::teamId).toArray()));
            ps.setInt(5, week.season());
            ps.setInt(6, week.week());
            return ps;
        }, (rs, n) -> new Charted(rs.getInt("team_id"), rs.getString("team"), rs.getBoolean("reported"),
                rs.getObject("seen_on", LocalDate.class), rs.getObject("chart_order", Integer.class),
                rs.getString("injury_status"), new Quarterback(rs.getLong("player_id"), rs.getString("full_name"))))
                .stream().collect(Collectors.groupingBy(Charted::teamId));
        Map<Integer, List<PastGame<Long>>> lastGames = regulars.lastGames(week);
        return byTeam.entrySet().stream()
                .map(team -> chart(team.getValue(), known, lastGames.getOrDefault(team.getKey(), List.of())))
                .toList();
    }

    /** @param rows one team's: every quarterback it has, on every day Sleeper had him */
    private static Chart chart(List<Charted> rows, Map<Long, Availability> known, List<PastGame<Long>> lastGames) {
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
        List<Quarterback> healthy = byOrder.isEmpty() ? List.of() : byOrder.values().iterator().next();
        Quarterback first = healthy.size() == 1 ? healthy.getFirst() : null;
        Quarterback returning = first == null ? null : RegularQuarterbacks.healthyAgain(
                id -> id != first.playerId() && day.containsKey(id)
                        && AvailabilityRules.noGameStatus(known.get(id).status(), day.get(id).injury()),
                first.playerId(), lastGames).map(id -> day.get(id).player()).orElse(null);

        Integer top = day.values().stream().map(Charted::order).filter(Objects::nonNull)
                .min(Comparator.naturalOrder()).orElse(null);
        Set<Quarterback> outOnSleeper = day.values().stream()
                .filter(row -> row.order() != null && row.order().equals(top)
                        && AvailabilityRules.OUT.equals(row.injury())
                        && AvailabilityRules.ranked("QB", known.get(row.player().playerId()).status()))
                .map(Charted::player).collect(Collectors.toSet());
        boolean reported = rows.getFirst().reported();
        List<Quarterback> off = day.values().stream().map(Charted::player)
                .filter(quarterback -> known.get(quarterback.playerId()).ranked())
                .filter(quarterback -> outOnSleeper.contains(quarterback) ? reported
                        : first != null && !quarterback.equals(first) && !quarterback.equals(returning))
                .toList();
        return new Chart(rows.getFirst().team(), first == null ? null : new Starters(first, returning), off,
                outOnSleeper);
    }
}
