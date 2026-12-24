package com.fantasykai.query;

import com.fantasykai.injuries.BodyPart;
import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.Practice;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.query.InjuryCallRow.NextMan;
import com.fantasykai.query.InjuryCallRow.Player;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.scoring.StatLine;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** A week's injury calls ({@code player_week_call}), what each player did in practice and how widely he is rostered. */
@Repository
public class InjuryQueryRepository {

    /** What the injury file said on the day we read it. */
    public record PracticeDay(LocalDate seenOn, String injury, Practice practice, String status) {}

    /** Both men's stat columns, each under its own prefix: enum constants, nothing from a request. */
    private static final String CALLS = """
            SELECT c.*, p.full_name, p.position, team.abbr AS team, g.kickoff_at,
                   CASE WHEN g.home_team_id = c.team_id THEN away.abbr ELSE home.abbr END AS opponent,
                   g.home_team_id = c.team_id AS at_home,
                   n.full_name AS next_name, n.position AS next_position,
                   s.player_id AS projected, ns.player_id AS next_projected, %s, %s
              FROM player_week_call c
              JOIN players p  ON p.id = c.player_id
              JOIN teams team ON team.id = c.team_id
              JOIN games g    ON g.id = c.game_id
              JOIN teams home ON home.id = g.home_team_id
              JOIN teams away ON away.id = g.away_team_id
              LEFT JOIN players n ON n.id = c.next_player_id
              LEFT JOIN player_week_projection s ON s.season = c.season AND s.week = c.week
                    AND s.provider = ? AND s.player_id = c.player_id
              LEFT JOIN player_week_projection ns ON ns.season = c.season AND ns.week = c.week
                    AND ns.provider = ? AND ns.player_id = c.next_player_id
             WHERE c.season = ? AND c.week = ? AND g.delisted_at IS NULL
             ORDER BY g.kickoff_at NULLS LAST, g.id, p.full_name, p.id
            """.formatted(columns("s", "his_"), columns("ns", "next_"));

    /** Up to the day of the game: what the file says after it is not something he did in practice. */
    private static final String PRACTICE = """
            SELECT d.player_id, d.seen_on, COALESCE(d.practice_injury, d.report_injury) AS injury,
                   d.practice_status, d.report_status
              FROM player_week_call c
              JOIN games g ON g.id = c.game_id
              JOIN injury_day d ON d.season = c.season AND d.week = c.week AND d.player_id = c.player_id
             WHERE c.season = ? AND c.week = ?
               AND (g.kickoff_at IS NULL OR d.seen_on <= (g.kickoff_at AT TIME ZONE 'America/New_York')::date)
             ORDER BY d.player_id, d.seen_on
            """;

    /**
     * Percent of Sleeper's leagues each man in the week's calls was rostered in, hurt or next, on the newest
     * day the list was read up to the day of his game. A day no row has a percent, the list was not read
     * (V12): it is passed over, and a week back is as far as it goes. A hurt man here has seven usual points or
     * is on half the teams, so a list that was read has one of them on it.
     */
    private static final String ROSTERED = """
            WITH men AS (
                SELECT DISTINCT m.player_id,
                       (COALESCE(g.kickoff_at, c.generated_at) AT TIME ZONE 'America/New_York')::date AS last_day
                  FROM player_week_call c
                  JOIN games g ON g.id = c.game_id
                 CROSS JOIN LATERAL (VALUES (c.player_id), (c.next_player_id)) AS m (player_id)
                 WHERE c.season = ? AND c.week = ? AND m.player_id IS NOT NULL),
            days AS (
                SELECT men.player_id, d.seen_on, d.rostered_pct,
                       max(d.seen_on) FILTER (WHERE d.rostered_pct IS NOT NULL) OVER (PARTITION BY men.last_day) AS newest
                  FROM men
                  JOIN player_day d ON d.player_id = men.player_id
                   AND d.seen_on BETWEEN men.last_day - 7 AND men.last_day)
            SELECT player_id, rostered_pct FROM days WHERE seen_on = newest AND rostered_pct IS NOT NULL
            """;

    private final JdbcTemplate jdbc;

    public InjuryQueryRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<InjuryCallRow> calls(int season, int week, String provider) {
        return jdbc.query(CALLS, (rs, n) -> {
            String last = rs.getString("practice");
            InjuryOdds.Reason reason = InjuryOdds.Reason.valueOf(rs.getString("reason"));
            return new InjuryCallRow(
                    new Player(rs.getLong("player_id"), rs.getString("full_name"), rs.getString("position"),
                            rs.getString("team")),
                    rs.getString("opponent"), rs.getBoolean("at_home"), instant(rs, "kickoff_at"),
                    rs.getString("rates"), rs.getString("injury"), BodyPart.valueOf(rs.getString("body_part")),
                    last == null ? null : Practice.valueOf(last),
                    status(reason, rs.getString("status")), reason, rs.getObject("odds", Double.class),
                    rs.getInt("cases"), rs.getDouble("plays_multiplier"),
                    line(rs, "projected", "position", "his_"), nextMan(rs), instant(rs, "generated_at"),
                    instant(rs, "locked_at"));
        }, provider, provider, season, week);
    }

    /** By player, oldest first. A day the file was not read has no entry. */
    public Map<Long, List<PracticeDay>> practice(int season, int week) {
        Map<Long, List<PracticeDay>> days = new HashMap<>();
        jdbc.query(PRACTICE, rs -> {
            days.computeIfAbsent(rs.getLong("player_id"), id -> new ArrayList<>()).add(new PracticeDay(
                    rs.getObject("seen_on", LocalDate.class), rs.getString("injury"),
                    Practice.of(rs.getString("practice_status")), rs.getString("report_status")));
        }, season, week);
        return days;
    }

    /** By player. One Sleeper does not list is absent, which is under 1 percent or unknown, never 0. */
    public Map<Long, BigDecimal> rostered(int season, int week) {
        Map<Long, BigDecimal> rostered = new HashMap<>();
        jdbc.query(ROSTERED, rs -> {
            rostered.put(rs.getLong("player_id"), rs.getBigDecimal("rostered_pct"));
        }, season, week);
        return rostered;
    }

    /** Stored only where the reason is not already it (V15). */
    private static AvailabilityStatus status(InjuryOdds.Reason reason, String stored) {
        return switch (reason) {
            case RESERVE, OUT, DOUBTFUL, QUESTIONABLE -> AvailabilityStatus.valueOf(reason.name());
            case CLEARED, PRACTICE, NO_PRACTICE -> null;
            case LOW_USUAL -> stored == null ? null : AvailabilityStatus.valueOf(stored);
        };
    }

    private static NextMan nextMan(ResultSet rs) throws SQLException {
        Long id = rs.getObject("next_player_id", Long.class);
        return id == null ? null : new NextMan(
                new Player(id, rs.getString("next_name"), rs.getString("next_position"), rs.getString("team")),
                rs.getBoolean("next_hurt"), rs.getObject("next_multiplier", Double.class),
                line(rs, "next_projected", "next_position", "next_"));
    }

    private static StatLine line(ResultSet rs, String projected, String position, String prefix) throws SQLException {
        if (rs.getObject(projected) == null) {
            return null;
        }
        double[] values = new double[StatKey.COUNT];
        for (StatKey stat : StatKey.values()) {
            values[stat.index()] = rs.getDouble(prefix + stat.json());
        }
        return new StatLine(rs.getString(position), values);
    }

    private static String columns(String table, String prefix) {
        return Arrays.stream(StatKey.values()).map(stat -> table + "." + stat.json() + " AS " + prefix + stat.json())
                .collect(Collectors.joining(", "));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime at = rs.getObject(column, OffsetDateTime.class);
        return at == null ? null : at.toInstant();
    }
}
