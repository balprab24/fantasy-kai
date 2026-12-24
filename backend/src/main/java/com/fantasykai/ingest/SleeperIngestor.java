package com.fantasykai.ingest;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sleeper, once a day: the player file, used twice -- {@link SleeperCrosswalk} attaches ids from
 * it, then {@code player_day} (V12) keeps what it says about each player today.
 *
 * <p><strong>One {@code /v1/players/nfl} call a day, no more</strong>: Sleeper's stated limit.
 * {@link #spentToday} enforces it across the schedule, a hand-run pull and a restart, and a failed
 * call counts. So a one-shot at noon means the evening pull leaves Sleeper alone.
 *
 * <p>Rostered percent and adds are not in that file. They come from two small endpoints, and they
 * are extras: if one is down the day is still saved without it, and the run is then recorded
 * FAILED, because a column that quietly went NULL for a month could never be filled in.
 */
@Component
public class SleeperIngestor implements Ingestor {

    static final String SOURCE = "sleeper.players";

    /** The most Sleeper returns, whatever is asked for (measured 2026-12-23 by asking for 1,000). */
    private static final int TRENDING_LIMIT = 100;

    private static final Logger log = LoggerFactory.getLogger(SleeperIngestor.class);

    private static final String UPSERT = """
            INSERT INTO player_day (player_id, seen_on, depth_chart_order, depth_chart_position, injury_status,
                                    injury_body_part, practice_participation, rostered_pct, adds, seen_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (player_id, seen_on) DO UPDATE
               SET depth_chart_order = EXCLUDED.depth_chart_order,
                   depth_chart_position = EXCLUDED.depth_chart_position,
                   injury_status = EXCLUDED.injury_status,
                   injury_body_part = EXCLUDED.injury_body_part,
                   practice_participation = EXCLUDED.practice_participation,
                   rostered_pct = EXCLUDED.rostered_pct,
                   adds = EXCLUDED.adds,
                   seen_at = EXCLUDED.seen_at
            """;

    private final SleeperClient client;
    private final SleeperCrosswalk crosswalk;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final Clock clock;

    public SleeperIngestor(SleeperClient client, SleeperCrosswalk crosswalk, JdbcTemplate jdbc,
            TransactionTemplate transaction, Clock clock) {
        this.client = client;
        this.crosswalk = crosswalk;
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.clock = clock;
    }

    @Override
    public String source() {
        return SOURCE;
    }

    /**
     * Today's rows are stored. A SUCCESS without any does not count: only the code before V12
     * could leave one, and on the day V12 is deployed it would cost the first day of history.
     *
     * @throws IngestException today's call was made and failed. It is not made again, and whoever
     *         ran this has to hear that rather than see a clean exit
     */
    @Override
    public boolean spentToday() {
        LocalDate today = IngestProperties.today(clock);
        if (Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM ingest_runs
                                WHERE source = ? AND status IN ('FAILED', 'RUNNING')
                                  AND started_at >= ? AND started_at < ?)
                """, Boolean.class, SOURCE,
                Timestamp.from(today.atStartOfDay(IngestProperties.EASTERN).toInstant()),
                Timestamp.from(today.plusDays(1).atStartOfDay(IngestProperties.EASTERN).toInstant())))) {
            throw new IngestException("today's one Sleeper call already failed or did not finish;"
                    + " it is not repeated until tomorrow (ingest_runs has the error)");
        }
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM player_day WHERE seen_on = ?)", Boolean.class, today));
    }

    /** {@code rowsRead} is the players in Sleeper's file; {@code rowsUpserted} the {@code player_day} rows. */
    @Override
    public IngestResult ingest(int season) {
        JsonNode players = client.get("/v1/players/nfl");
        if (!players.isObject() || players.isEmpty()) {
            throw new IngestException("Sleeper's player file is not an object of players");
        }

        // What went wrong without costing the day. Thrown at the end, after the rows are in.
        List<RuntimeException> problems = new ArrayList<>();
        attempt(problems, null, () -> transaction.execute(status -> crosswalk.attach(players)));
        Map<String, BigDecimal> rostered = attempt(problems, Map.of(), this::rostered);
        Map<String, Integer> adds = attempt(problems, Map.of(), this::adds);

        int saved = save(players, rostered, adds);
        log.info("{}: {} players read, {} saved for today; {} with a rostered percent, {} with adds",
                SOURCE, players.size(), saved, rostered.size(), adds.size());
        if (saved == 0) {
            problems.add(new IngestException("no player in Sleeper's file is one of ours; nothing was saved"));
        }
        if (!problems.isEmpty()) {
            IngestException failure = new IngestException("saved " + saved + " player_day rows, but: "
                    + String.join("; ", problems.stream().map(Throwable::getMessage).toList()), problems.getFirst());
            problems.stream().skip(1).forEach(failure::addSuppressed);
            throw failure;
        }
        return IngestResult.of(SOURCE, players.size(), saved);
    }

    private int save(JsonNode players, Map<String, BigDecimal> rostered, Map<String, Integer> adds) {
        LocalDate today = IngestProperties.today(clock);
        Timestamp now = Timestamp.from(Instant.now(clock));
        List<Object[]> rows = new ArrayList<>();
        jdbc.query("SELECT id, external_ids ->> 'sleeper' FROM players WHERE external_ids ->> 'sleeper' IS NOT NULL",
                rs -> {
                    String sleeperId = rs.getString(2);
                    JsonNode player = players.path(sleeperId);
                    Short order = order(player.path("depth_chart_order"));
                    String chart = text(player, "depth_chart_position");
                    String injury = text(player, "injury_status");
                    String bodyPart = text(player, "injury_body_part");
                    String practice = text(player, "practice_participation");
                    BigDecimal percent = rostered.get(sleeperId);
                    Integer added = adds.get(sleeperId);
                    // Two in three are retired or unsigned, with nothing to say. A player on a team
                    // gets a row even when every fact is NULL: "healthy, off the chart" is a fact.
                    if (text(player, "team") == null && order == null && injury == null && bodyPart == null
                            && practice == null && percent == null && added == null) {
                        return;
                    }
                    rows.add(new Object[] {rs.getLong(1), today, order, chart, injury, bodyPart, practice,
                            percent, added, now});
                });
        transaction.executeWithoutResult(status -> jdbc.batchUpdate(UPSERT, rows));
        return rows.size();
    }

    /** Percent of Sleeper leagues he is rostered in, by Sleeper id, for the week being played. */
    private Map<String, BigDecimal> rostered() {
        JsonNode state = client.get("/v1/state/nfl");
        String type = state.path("season_type").asText();
        int season = state.path("season").asInt();
        int week = state.path("week").asInt();
        if (!List.of("regular", "post").contains(type) || season == 0 || week < 1) {
            log.warn("{}: no week is being played ({} {} week {}), so no rostered percent today",
                    SOURCE, season, type, week);
            return Map.of();
        }
        JsonNode listed = client.get("/players/nfl/research/%s/%d/%d".formatted(type, season, week));
        if (listed.isNull()) {
            // What a week Sleeper has not opened yet returns. Nothing to read is not a failure.
            log.warn("{}: rostered percent for {} {} week {} is not out yet", SOURCE, season, type, week);
            return Map.of();
        }
        if (!listed.isObject()) {
            throw new IngestException("Sleeper's rostered percent is not an object");
        }
        Map<String, BigDecimal> rostered = new HashMap<>();
        listed.fields().forEachRemaining(entry -> {
            JsonNode owned = entry.getValue().path("owned");
            if (owned.isNumber()) {
                rostered.put(entry.getKey(), owned.decimalValue().setScale(1, RoundingMode.HALF_UP));
            }
        });
        if (rostered.isEmpty()) {
            throw new IngestException("Sleeper's rostered percent lists nobody with 'owned'");
        }
        return rostered;
    }

    /** Leagues that added him in the last 24 hours, by Sleeper id; the top 100 only. */
    private Map<String, Integer> adds() {
        JsonNode trending = client.get("/v1/players/nfl/trending/add?lookback_hours=24&limit=" + TRENDING_LIMIT);
        if (!trending.isArray()) {
            throw new IngestException("Sleeper's trending adds are not a list");
        }
        Map<String, Integer> adds = new HashMap<>();
        trending.forEach(player -> {
            if (player.path("count").canConvertToInt() && player.hasNonNull("player_id")) {
                adds.put(player.path("player_id").asText(), player.path("count").asInt());
            }
        });
        if (adds.isEmpty()) {
            throw new IngestException("Sleeper's trending adds list nobody with a 'count'");
        }
        return adds;
    }

    private static <T> T attempt(List<RuntimeException> problems, T otherwise, Supplier<T> work) {
        try {
            return work.get();
        } catch (RuntimeException e) {
            log.warn("{}: carrying on without: {}", SOURCE, e.toString());
            problems.add(e);
            return otherwise;
        }
    }

    private static Short order(JsonNode value) {
        return value.isIntegralNumber() && value.canConvertToInt() && value.asInt() == (short) value.asInt()
                ? (short) value.asInt() : null;
    }

    private static String text(JsonNode player, String field) {
        String value = player.path(field).asText("");
        return value.isBlank() || "null".equals(value) ? null : value.trim();
    }
}
