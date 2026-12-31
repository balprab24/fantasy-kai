package com.fantasykai.streamers;

import com.fantasykai.query.StreamerQueryRepository.DefenseFacts;
import com.fantasykai.query.StreamerQueryRepository.KickerFacts;
import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.streamers.StreamerModel.Step;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

/** Writes {@code kicker_week_projection} and {@code defense_week_projection} (V17). Only ever an open row. */
@Repository
class StreamerRepository {

    /** One to write. {@code steps} ends with the projection itself. A null number is not known. */
    record KickerRow(int week, long playerId, long gameId, int teamId, List<Step> steps, Double teamPoints,
            boolean indoors, Double wind, KickerFacts facts) {}

    record DefenseRow(int week, int teamId, long gameId, List<Step> steps, Double opponentPoints, double sacksGivenUp,
            double interceptionsThrown, Factors factors, DefenseFacts facts) {}

    /** What the reasons V18 added name. */
    record Factors(Double pressureAllowed, Double opponentPace, Double ownPace, boolean indoors, Double wind, Double temp,
            Double rainChance, Integer startersOut) {}

    /** Who is already on the record for the week: neither a team nor a man gets a second row. */
    record Locked(Set<String> kickers, Set<String> defenses) {}

    /** Enum constants, nothing from a request. */
    private static final String INSERT_KICKER = insert("kicker_week_projection",
            "season, week, provider, player_id, game_id, team_id, team_points, indoors, wind, goes_for_it, goes_for_it_normal,"
            + " accuracy, generated_at", true);
    private static final String INSERT_DEFENSE = insert("defense_week_projection",
            "season, week, provider, team_id, game_id, opponent_points, sacks_given_up, interceptions_thrown, pressure_allowed,"
            + " opponent_pace, own_pace, indoors, wind, temp, rain_chance, starters_out, opponent_backup_qb,"
            + " generated_at", false);

    private final JdbcTemplate jdbc;

    StreamerRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static List<StreamerStat> stats(boolean kicking) {
        return Arrays.stream(StreamerStat.values()).filter(stat -> stat.kicking() == kicking).toList();
    }

    private static String insert(String table, String columns, boolean kicking) {
        String values = Arrays.stream(columns.split(",")).map(c -> "accuracy".equals(c.strip()) ? "?::jsonb" : "?")
                .collect(Collectors.joining(", "));
        return "INSERT INTO " + table + " (" + columns + ", "
                + stats(kicking).stream().map(StreamerStat::json).collect(Collectors.joining(", ")) + ", steps) VALUES ("
                + values + ", " + String.join(", ", Collections.nCopies(stats(kicking).size(), "?")) + ", ?::jsonb)";
    }

    /** A game that left the schedule never becomes part of the record, so its rows go before any is locked. */
    int lockKickedOff(Instant now) {
        int locked = 0;
        for (String table : List.of("kicker_week_projection", "defense_week_projection")) {
            jdbc.update("DELETE FROM " + table + " p USING games g WHERE g.id = p.game_id AND g.delisted_at IS NOT NULL"
                    + " AND p.locked_at IS NULL");
            locked += jdbc.update("UPDATE " + table + " p SET locked_at = g.kickoff_at FROM games g"
                    + " WHERE g.id = p.game_id AND p.locked_at IS NULL AND g.kickoff_at <= ?", utc(now));
        }
        return locked;
    }

    /** Whichever model said it: the first one on the record is the only one. */
    Locked locked(int season) {
        Set<String> kickers = new HashSet<>();
        jdbc.query("SELECT week, team_id, player_id FROM kicker_week_projection"
                + " WHERE season = ? AND locked_at IS NOT NULL", rs -> {
                    kickers.add(rs.getInt("week") + " team " + rs.getInt("team_id"));
                    kickers.add(rs.getInt("week") + " player " + rs.getLong("player_id"));
                }, season);
        Set<String> defenses = new HashSet<>(jdbc.queryForList("SELECT week || ' team ' || team_id FROM"
                + " defense_week_projection WHERE season = ? AND locked_at IS NOT NULL", String.class, season));
        return new Locked(kickers, defenses);
    }

    /**
     * Inside the caller's transaction, so a failure leaves the previous projections as they were. An older model's open
     * rows go too: left there, each would lock at its kickoff beside this one's.
     */
    void replaceOpen(int season, String provider, List<KickerRow> kickers, List<DefenseRow> defenses, Instant now) {
        for (String table : List.of("kicker_week_projection", "defense_week_projection")) {
            jdbc.update("DELETE FROM " + table + " WHERE season = ? AND locked_at IS NULL", season);
        }
        jdbc.batchUpdate(INSERT_KICKER, kickers.stream().map(k -> args(k.steps(), true, season, k.week(), provider,
                k.playerId(), k.gameId(), k.teamId(), k.teamPoints(), k.indoors(), k.wind(),
                k.facts().goesForIt(), k.facts().goesForItNormal(), k.facts().accuracy() == null ? null : JsonMapper.shared().writeValueAsString(k.facts().accuracy()), utc(now))).toList());
        jdbc.batchUpdate(INSERT_DEFENSE, defenses.stream().map(d -> args(d.steps(), false, season, d.week(), provider,
                d.teamId(), d.gameId(), d.opponentPoints(), d.sacksGivenUp(), d.interceptionsThrown(),
                d.factors().pressureAllowed(), d.factors().opponentPace(), d.factors().ownPace(), d.factors().indoors(),
                d.factors().wind(), d.factors().temp(), d.factors().rainChance(), d.factors().startersOut(),
                d.facts().opponentBackupQuarterback(), utc(now))).toList());
    }

    private static Object[] args(List<Step> steps, boolean kicking, Object... first) {
        List<StreamerStat> stats = stats(kicking);
        Object[] args = Arrays.copyOf(first, first.length + stats.size() + 1);
        double[] line = steps.getLast().line();
        for (int i = 0; i < stats.size(); i++) {
            args[first.length + i] = line[stats.get(i).ordinal()];
        }
        args[args.length - 1] = JsonMapper.shared().writeValueAsString(steps.subList(0, steps.size() - 1).stream()
                .map(step -> named(step, stats)).toList());
        return args;
    }

    /** By name, so that a stat added later does not move the ones already stored. */
    private static Map<String, Object> named(Step step, List<StreamerStat> stats) {
        Map<String, Double> line = new LinkedHashMap<>();
        stats.forEach(stat -> line.put(stat.json(), step.line()[stat.ordinal()]));
        Map<String, Object> named = new LinkedHashMap<>();
        named.put("reason", step.reason() == null ? "AVERAGE" : step.reason().name());
        named.put("line", line);
        return named;
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
