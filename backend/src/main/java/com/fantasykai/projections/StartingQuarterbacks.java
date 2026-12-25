package com.fantasykai.projections;

import com.fantasykai.projections.AvailabilityService.RosterEntry;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Who plays quarterback for each team in a week: the healthy one highest on Sleeper's depth chart
 * ({@code player_day}). A projection is made from a player's own history, so two quarterbacks of one
 * team both have one and only one of them plays; the chart is what says which.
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

    private record Charted(int teamId, String team, LocalDate seenOn, Integer order, String injury,
            Quarterback player) {}

    /** @param newest what Sleeper had that day on each of the team's quarterbacks, by player */
    private record Chart(String team, Quarterback starter, Map<Long, Charted> newest) {}

    /** Driven by the ~100 rostered quarterbacks, so it reads player_day by its key however long that gets. */
    private static final String CHARTS = """
            SELECT q.team_id, t.abbr AS team, d.seen_on, d.injury_status, d.player_id, p.full_name,
                   CASE WHEN d.depth_chart_position = 'QB' THEN d.depth_chart_order END AS chart_order
              FROM unnest(?, ?) AS q (player_id, team_id)
              JOIN games g ON q.team_id IN (g.home_team_id, g.away_team_id)
                          AND g.season = ? AND g.week = ? AND g.season_type = 'REG' AND g.delisted_at IS NULL
              JOIN teams t ON t.id = q.team_id
              JOIN players p ON p.id = q.player_id
              JOIN player_day d ON d.player_id = q.player_id
                               AND d.seen_on >= (g.kickoff_at AT TIME ZONE 'America/New_York')::date - 7
                               AND d.seen_at < g.kickoff_at
            """;

    private final JdbcTemplate jdbc;
    private final AvailabilityService availability;

    public StartingQuarterbacks(JdbcTemplate jdbc, AvailabilityService availability) {
        this.jdbc = jdbc;
        this.availability = availability;
    }

    /** By team abbreviation. A team the chart says nothing about is not in it. */
    public Map<String, Quarterback> forWeek(int season, int week) {
        if (week > 18) {
            return Map.of();
        }
        SeasonWeek target = new SeasonWeek(season, week);
        Map<Long, RosterEntry> roster = availability.roster(target);
        return charts(target, quarterbacks(roster), availability.forWeek(target, roster)).values().stream()
                .collect(Collectors.toMap(Chart::team, Chart::starter));
    }

    /**
     * By player: who starts instead of him, for every healthy quarterback the chart does not have starting.
     *
     * <p>A hurt one is left out. Sleeper moves a starter down its chart, or off it, once he is ruled out, so
     * where he stands does not make him a backup. How he is listed decides about him, as it does for anybody.
     *
     * @param roster {@link AvailabilityService#roster} for {@code week}, already read
     * @param known  {@link AvailabilityService#forWeek(SeasonWeek, Map)} for the same
     */
    public Map<Long, Quarterback> startingInsteadOf(SeasonWeek week, Map<Long, RosterEntry> roster,
            Map<Long, Availability> known) {
        List<RosterEntry> quarterbacks = quarterbacks(roster);
        Map<Integer, Chart> charts = charts(week, quarterbacks, known);
        Map<Long, Quarterback> instead = new HashMap<>();
        for (RosterEntry quarterback : quarterbacks) {
            long id = quarterback.playerId();
            Chart chart = charts.get(quarterback.teamId());
            if (chart != null && chart.starter().playerId() != id && healthy(known.get(id), chart.newest().get(id))) {
                instead.put(id, chart.starter());
            }
        }
        return instead;
    }

    private static List<RosterEntry> quarterbacks(Map<Long, RosterEntry> roster) {
        return roster.values().stream().filter(entry -> "QB".equals(entry.position())).toList();
    }

    /** By both feeds. @param charted null for one Sleeper did not have that day */
    private static boolean healthy(Availability known, Charted charted) {
        return AvailabilityRules.expectedToPlay(known.status(), charted == null ? null : charted.injury());
    }

    /** By team, only where the chart says who starts. */
    private Map<Integer, Chart> charts(SeasonWeek week, List<RosterEntry> rostered, Map<Long, Availability> known) {
        if (rostered.isEmpty()) {
            return Map.of();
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

        Map<Integer, Chart> charts = new HashMap<>();
        byTeam.forEach((team, rows) -> {
            LocalDate newest = rows.stream().map(Charted::seenOn).max(LocalDate::compareTo).orElseThrow();
            List<Charted> day = rows.stream().filter(row -> row.seenOn().equals(newest)).toList();
            List<Charted> healthy = day.stream()
                    .filter(row -> row.order() != null && healthy(known.get(row.player().playerId()), row))
                    .toList();
            Integer first = healthy.stream().map(Charted::order).min(Integer::compareTo).orElse(null);
            List<Charted> top = healthy.stream().filter(row -> Objects.equals(row.order(), first)).toList();
            if (top.size() == 1) {
                charts.put(team, new Chart(top.getFirst().team(), top.getFirst().player(),
                        day.stream().collect(Collectors.toMap(row -> row.player().playerId(), row -> row))));
            }
        });
        return charts;
    }
}
