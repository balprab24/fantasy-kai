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
 * game, and on a Tuesday the last chart for a Monday game is exactly that old. The day counts for the whole team, so nobody is read off a chart he has since left.
 *
 * <p>A team is absent when the chart does not say: none that recent, nobody healthy on it, or two
 * level at the top, which is a trade the roster feed has not caught up with. Playoff weeks have no
 * rosters here, and so no answer.
 */
@Component
public class StartingQuarterbacks {

    public record Quarterback(long playerId, String name) {}

    private record Charted(String team, LocalDate seenOn, Integer order, String injury, Quarterback player) {}

    /** Driven by the ~100 rostered quarterbacks, so it reads player_day by its key however long that gets. */
    private static final String CHARTS = """
            SELECT t.abbr AS team, d.seen_on, d.injury_status, d.player_id, p.full_name,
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
        List<RosterEntry> rostered = roster.values().stream().filter(r -> "QB".equals(r.position())).toList();
        if (rostered.isEmpty()) {
            return Map.of();
        }
        Map<Long, Availability> known = availability.forWeek(target, roster);

        Map<String, List<Charted>> byTeam = jdbc.query(con -> {
            var ps = con.prepareStatement(CHARTS);
            ps.setArray(1, con.createArrayOf("bigint", rostered.stream().map(RosterEntry::playerId).toArray()));
            ps.setArray(2, con.createArrayOf("int", rostered.stream().map(RosterEntry::teamId).toArray()));
            ps.setInt(3, season);
            ps.setInt(4, week);
            return ps;
        }, (rs, n) -> new Charted(rs.getString("team"), rs.getObject("seen_on", LocalDate.class),
                rs.getObject("chart_order", Integer.class), rs.getString("injury_status"),
                new Quarterback(rs.getLong("player_id"), rs.getString("full_name"))))
                .stream().collect(Collectors.groupingBy(Charted::team));

        Map<String, Quarterback> starters = new HashMap<>();
        byTeam.forEach((team, rows) -> {
            LocalDate newest = rows.stream().map(Charted::seenOn).max(LocalDate::compareTo).orElseThrow();
            List<Charted> healthy = rows.stream()
                    .filter(row -> row.seenOn().equals(newest) && row.order() != null)
                    .filter(row -> AvailabilityRules.expectedToPlay(
                            known.get(row.player().playerId()).status(), row.injury()))
                    .toList();
            Integer first = healthy.stream().map(Charted::order).min(Integer::compareTo).orElse(null);
            List<Charted> top = healthy.stream().filter(row -> Objects.equals(row.order(), first)).toList();
            if (top.size() == 1) {
                starters.put(team, top.getFirst().player());
            }
        });
        return starters;
    }
}
