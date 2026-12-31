package com.fantasykai.ingest;

import com.fantasykai.scoring.StatKey;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * What an average player makes of each player's chances: ffverse's ffopportunity, into
 * {@code player_game_expected_stats} (V19). Its license is CC BY-SA 4.0, and the README has the credit.
 *
 * <p>The season's file is made again each morning after the 6:00 AM pull (12:38 UTC on 2026-12-25), so the evening pull
 * reads it too. Until then yesterday's games are not in it, and {@code WeekSignalJob} says so.
 */
@Component
public class ExpectedStatsIngestor implements Ingestor {

    static final String SOURCE = "ffopportunity.ep_weekly";

    /**
     * The model week-signals-v2 was fitted on. {@code latest-data} has the same files today, and would change to the next
     * model without anybody deciding to.
     */
    private static final String RELEASE = "v1.0.0-data";

    /** By our name, theirs. They expect no lost fumbles and no return touchdowns. The backtest reads the same ones. */
    public static final Map<StatKey, String> COLUMNS = Collections.unmodifiableMap(new EnumMap<>(Map.ofEntries(
            Map.entry(StatKey.PASS_YD, "pass_yards_gained_exp"), Map.entry(StatKey.PASS_TD, "pass_touchdown_exp"),
            Map.entry(StatKey.PASS_INT, "pass_interception_exp"), Map.entry(StatKey.PASS_2PT, "pass_two_point_conv_exp"),
            Map.entry(StatKey.RUSH_YD, "rush_yards_gained_exp"), Map.entry(StatKey.RUSH_TD, "rush_touchdown_exp"),
            Map.entry(StatKey.RUSH_2PT, "rush_two_point_conv_exp"), Map.entry(StatKey.REC, "receptions_exp"),
            Map.entry(StatKey.REC_YD, "rec_yards_gained_exp"), Map.entry(StatKey.REC_TD, "rec_touchdown_exp"),
            Map.entry(StatKey.REC_2PT, "rec_two_point_conv_exp"))));

    /** Earlier seasons with a game that has nothing stored. */
    private static final String MISSING = """
            SELECT DISTINCT g.season FROM games g
             WHERE g.season < ? AND g.season_type = 'REG' AND g.home_score IS NOT NULL AND g.delisted_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM player_game_expected_stats e WHERE e.game_id = g.id)
             ORDER BY g.season
            """;

    /** Built from {@link StatKey}'s names, which are the columns', and nothing else. */
    private static final String UPSERT = "INSERT INTO player_game_expected_stats (player_id, game_id, "
            + COLUMNS.keySet().stream().map(StatKey::json).collect(Collectors.joining(", ")) + ") VALUES (?, ?"
            + ", ?".repeat(COLUMNS.size()) + ") ON CONFLICT (player_id, game_id) DO UPDATE SET "
            + COLUMNS.keySet().stream().map(stat -> stat.json() + " = EXCLUDED." + stat.json())
                    .collect(Collectors.joining(", "));

    private record Row(String player, String game, List<BigDecimal> stats) {}

    private final NflverseClient client;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final IngestProperties props;

    public ExpectedStatsIngestor(NflverseClient client, JdbcTemplate jdbc, TransactionTemplate transaction,
            IngestProperties props) {
        this.client = client;
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.props = props;
    }

    @Override
    public String source() {
        return SOURCE;
    }

    @Override
    public IngestResult ingest(int season) {
        return PastSeasons.ingest(jdbc, SOURCE, MISSING, season, this::season);
    }

    private IngestResult season(int season) {
        Set<String> required = new HashSet<>(COLUMNS.values());
        required.addAll(Set.of("player_id", "game_id"));
        String asset = "ep_weekly_%d.csv".formatted(season);
        List<Row> rows = client.read(props.ffopportunityBaseUrl(), RELEASE, asset, required, record -> {
            // The plays nobody is credited with.
            String player = CsvValues.text(record, "player_id");
            return player == null ? null : new Row(player, CsvValues.text(record, "game_id"),
                    COLUMNS.values().stream().map(column -> {
                        BigDecimal value = CsvValues.decimal(record, column);
                        if (value == null) {
                            // None in 2020 to 2026. As a 0 it would say he had no chances.
                            throw new IngestException("%s has no %s for %s".formatted(asset, column, player));
                        }
                        return value;
                    }).toList());
        });

        Map<String, Long> players = Lookups.players(jdbc);
        Map<String, Long> games = Lookups.games(jdbc, season);
        List<Object[]> known = new ArrayList<>();
        for (Row row : rows) {
            Long player = players.get(row.player());
            Long game = games.get(row.game());
            if (player != null && game != null) {
                List<Object> values = new ArrayList<>(List.of(player, game));
                row.stats().forEach(value -> values.add(value.doubleValue()));
                known.add(values.toArray());
            }
        }
        transaction.executeWithoutResult(status -> jdbc.batchUpdate(UPSERT, known));
        return IngestResult.of(SOURCE, rows.size(), known.size());
    }
}
