package com.fantasykai.query;

import com.fantasykai.scoring.StreamerStat;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The stored lines of kickers and defenses (V17). Points do not exist here: {@code StreamerRules} makes them. */
@Repository
public class StreamerQueryRepository {

    /** The line with only the reasons up to and including this one. The first is AVERAGE. */
    public record Step(String reason, double[] line) {}

    /** What the two have in common: whose game it is and what was projected. {@code line} is the whole projection. */
    public record Projected(int teamId, String team, String opponent, boolean home, Instant kickoff, String provider,
            double[] line, List<Step> steps, Instant generatedAt, Instant lockedAt) {}

    /** A null number was not known when the row was made. */
    public record KickerRow(long playerId, String name, BigDecimal rosteredPct, Projected projected, Double teamPoints,
            boolean indoors, Double wind, KickerFacts facts) {}

    /**
     * True, and not in the projection: each was tried and did not lower the miss (docs/perf/streamers-factors.md).
     *
     * @param goesForIt       the share of his team's fourth downs in range (the opponent's 37 or closer) lately that it ran
     *                        or passed on, the newest games counting most; null when not known, as is the next
     * @param goesForItNormal the share the league goes for it on in the same situations, that season and the one before
     * @param accuracy        his last 100 games, nearest first, only the distances he has tried; empty for a man who has
     *                        never tried one, and null when nobody looked
     */
    public record KickerFacts(Double goesForIt, Double goesForItNormal, List<FromDistance> accuracy) {}

    /** @param normal the share the league makes from there, in the seasons he tried them */
    public record FromDistance(String distance, int made, int tries, double normal) {}

    /**
     * True, and not in the projection, which only has it as far as the betting line has moved.
     *
     * @param opponentBackupQuarterback its regular quarterback, by who threw the most lately but for games he missed hurt,
     *                                  is out. One who was benched is nobody's regular. Null when not known
     */
    public record DefenseFacts(Boolean opponentBackupQuarterback) {}

    public record DefenseRow(Projected projected, Double opponentPoints, double sacksGivenUp,
            double interceptionsThrown, Double pressureAllowed, Double opponentPace, Double ownPace, Boolean indoors,
            Double wind, Double temp, Double rainChance, Integer startersOut, DefenseFacts facts) {}

    /** One week's line for a man or a team, for a lineup. {@code provider} is the model whose spread scores it. */
    public record WeekLine(int week, String provider, double[] line) {}

    /** By our player id, and by our team id. */
    public record Lines(Map<Long, List<WeekLine>> kickers, Map<Integer, List<WeekLine>> defenses) {}

    /** The columns both have. A neutral site is nobody's home. */
    private static final String GAME = """
             p.team_id, team.abbr AS team, g.kickoff_at,
                   CASE WHEN g.home_team_id = p.team_id THEN away.abbr ELSE home.abbr END AS opponent,
                   g.home_team_id = p.team_id AND g.location IS DISTINCT FROM 'Neutral' AS at_home,
                   p.provider, p.steps::text AS steps, p.generated_at, p.locked_at
            """;

    private static final String JOINS = """
              JOIN teams team ON team.id = p.team_id
              JOIN games g    ON g.id = p.game_id
              JOIN teams home ON home.id = g.home_team_id
              JOIN teams away ON away.id = g.away_team_id
            """;

    /**
     * How many of Sleeper's leagues have him: the newest day we read in the week up to the projection. One
     * Sleeper does not list has no number, which is under 1 percent or unknown, never 0.
     */
    private static final String KICKERS = "SELECT p.player_id, pl.full_name, r.rostered_pct, p.team_points, p.indoors, p.wind,"
            + " p.goes_for_it, p.goes_for_it_normal, p.accuracy::text AS accuracy, "
            + columns(true) + "," + GAME + "  FROM kicker_week_projection p\n  JOIN players pl ON pl.id = p.player_id\n" + JOINS + """
              LEFT JOIN LATERAL (
                    SELECT d.rostered_pct FROM player_day d
                     WHERE d.player_id = p.player_id AND d.rostered_pct IS NOT NULL
                       AND d.seen_on BETWEEN (p.generated_at AT TIME ZONE 'America/New_York')::date - 7
                                         AND (p.generated_at AT TIME ZONE 'America/New_York')::date
                     ORDER BY d.seen_on DESC LIMIT 1) r ON TRUE
             WHERE p.season = ? AND p.week = ? AND g.delisted_at IS NULL
            """ + said("kicker_week_projection");

    private static final String DEFENSES = "SELECT p.opponent_points, p.sacks_given_up, p.interceptions_thrown,"
            + " p.pressure_allowed, p.opponent_pace, p.own_pace, p.indoors, p.wind, p.temp, p.rain_chance, p.starters_out,"
            + " p.opponent_backup_qb, "
            + columns(false) + "," + GAME + "  FROM defense_week_projection p\n" + JOINS
            + " WHERE p.season = ? AND p.week = ? AND g.delisted_at IS NULL" + said("defense_week_projection");

    private final JdbcTemplate jdbc;

    public StreamerQueryRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** This model's row, or, for a game that kicked off under an older one, what that one said. Takes the model twice. */
    private static String said(String table) {
        return " AND (p.provider = ? OR p.locked_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM " + table + " q"
                + " WHERE q.season = p.season AND q.week = p.week AND q.team_id = p.team_id AND q.provider = ?))";
    }

    private static List<FromDistance> accuracy(String json) {
        return json == null ? null : List.of(JsonMapper.shared().readValue(json, FromDistance[].class));
    }

    /** Enum constants, nothing from a request. */
    private static String columns(boolean kicking) {
        return stats(kicking).stream().map(stat -> "p." + stat.json()).collect(Collectors.joining(", "));
    }

    private static List<StreamerStat> stats(boolean kicking) {
        return Arrays.stream(StreamerStat.values()).filter(stat -> stat.kicking() == kicking).toList();
    }

    public List<KickerRow> kickers(int season, int week, String provider) {
        return jdbc.query(KICKERS, (rs, n) -> new KickerRow(rs.getLong("player_id"), rs.getString("full_name"),
                rs.getBigDecimal("rostered_pct"), projected(rs, true), rs.getObject("team_points", Double.class),
                rs.getBoolean("indoors"), rs.getObject("wind", Double.class),
                new KickerFacts(rs.getObject("goes_for_it", Double.class), rs.getObject("goes_for_it_normal", Double.class),
                        accuracy(rs.getString("accuracy")))), season, week, provider, provider);
    }

    public List<DefenseRow> defenses(int season, int week, String provider) {
        return jdbc.query(DEFENSES, (rs, n) -> new DefenseRow(projected(rs, false),
                rs.getObject("opponent_points", Double.class), rs.getDouble("sacks_given_up"),
                rs.getDouble("interceptions_thrown"), rs.getObject("pressure_allowed", Double.class),
                rs.getObject("opponent_pace", Double.class), rs.getObject("own_pace", Double.class),
                rs.getObject("indoors", Boolean.class), rs.getObject("wind", Double.class), rs.getObject("temp", Double.class),
                rs.getObject("rain_chance", Double.class), rs.getObject("starters_out", Integer.class),
                new DefenseFacts(rs.getObject("opponent_backup_qb", Boolean.class))),
                season, week, provider, provider);
    }

    /** Every kicker's and every defense's line, {@code from} to {@code to}: about 60 rows a week. */
    public Lines lines(int season, int from, int to, String provider) {
        Map<Long, List<WeekLine>> kickers = new HashMap<>();
        jdbc.query(lines("kicker_week_projection", "player_id", true), rs -> {
            kickers.computeIfAbsent(rs.getLong("player_id"), id -> new ArrayList<>())
                    .add(new WeekLine(rs.getInt("week"), rs.getString("provider"), line(rs, true)));
        }, season, from, to, provider, provider);
        Map<Integer, List<WeekLine>> defenses = new HashMap<>();
        jdbc.query(lines("defense_week_projection", "team_id", false), rs -> {
            defenses.computeIfAbsent(rs.getInt("team_id"), id -> new ArrayList<>())
                    .add(new WeekLine(rs.getInt("week"), rs.getString("provider"), line(rs, false)));
        }, season, from, to, provider, provider);
        return new Lines(kickers, defenses);
    }

    private static String lines(String table, String key, boolean kicking) {
        return "SELECT p.week, p.provider, p." + key + ", " + columns(kicking) + " FROM " + table + " p"
                + " JOIN games g ON g.id = p.game_id AND g.delisted_at IS NULL"
                + " WHERE p.season = ? AND p.week BETWEEN ? AND ?" + said(table);
    }

    private static Projected projected(ResultSet rs, boolean kicking) throws SQLException {
        List<Step> steps = new ArrayList<>();
        for (JsonNode step : JsonMapper.shared().readTree(rs.getString("steps"))) {
            double[] line = new double[StreamerStat.COUNT];
            for (StreamerStat stat : stats(kicking)) {
                line[stat.ordinal()] = step.path("line").path(stat.json()).asDouble(0);
            }
            steps.add(new Step(step.path("reason").asString(""), line));
        }
        return new Projected(rs.getInt("team_id"), rs.getString("team"), rs.getString("opponent"),
                rs.getBoolean("at_home"), instant(rs, "kickoff_at"), rs.getString("provider"), line(rs, kicking), steps,
                instant(rs, "generated_at"), instant(rs, "locked_at"));
    }

    private static double[] line(ResultSet rs, boolean kicking) throws SQLException {
        double[] line = new double[StreamerStat.COUNT];
        for (StreamerStat stat : stats(kicking)) {
            line[stat.ordinal()] = rs.getDouble(stat.json());
        }
        return line;
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime at = rs.getObject(column, OffsetDateTime.class);
        return at == null ? null : at.toInstant();
    }
}
