package com.fantasykai.ingest;

import com.fantasykai.query.ScoringPosition;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.apache.commons.csv.CSVRecord;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Each skill player's snap share, plays and EPA in each game, into {@code player_game_role} (V17). It reads the files
 * {@link StatIngestor} and {@link SnapCountIngestor} read, and is apart from them so that a column renamed here cannot
 * cost anybody his stat line.
 */
@Component
public class PlayerRoleIngestor implements Ingestor {

    static final String SOURCE = "nflverse.player_role";

    private static final List<String> PLAYS = List.of("attempts", "sacks_suffered", "carries", "targets");
    private static final List<String> EPA = List.of("passing_epa", "rushing_epa", "receiving_epa");

    static final Set<String> STAT_COLUMNS = Stream.of(List.of("player_id", "game_id"), PLAYS, EPA)
            .flatMap(List::stream).collect(Collectors.toUnmodifiableSet());
    static final Set<String> SNAP_COLUMNS = Set.of("pfr_player_id", "game_id", "offense_pct");

    private static final String SEASONS_STORED =
            "SELECT DISTINCT g.season FROM player_game_role r JOIN games g ON g.id = r.game_id";

    private static final String UPSERT = """
            INSERT INTO player_game_role (player_id, game_id, snap_pct, plays, epa)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (player_id, game_id) DO UPDATE
               SET snap_pct = EXCLUDED.snap_pct, plays = EXCLUDED.plays, epa = EXCLUDED.epa
            """;

    private record PlayerGame(long player, String game) {}

    /** One row, from whichever of the two files he is in. */
    private static final class Role {
        private BigDecimal snapPct;
        private int plays;
        private double epa;
    }

    private final NflverseClient client;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public PlayerRoleIngestor(NflverseClient client, JdbcTemplate jdbc, TransactionTemplate transaction) {
        this.client = client;
        this.jdbc = jdbc;
        this.transaction = transaction;
    }

    @Override
    public String source() {
        return SOURCE;
    }

    @Override
    public IngestResult ingest(int season) {
        return PastSeasons.ingest(jdbc, SOURCE, SEASONS_STORED, season, this::season);
    }

    private IngestResult season(int season) {
        Map<String, Long> byGsis = new HashMap<>();
        Map<String, Long> byPfr = new HashMap<>();
        jdbc.query("SELECT id, position, gsis_id, external_ids ->> 'pfr' AS pfr_id FROM players", rs -> {
            if (ScoringPosition.ALL.contains(rs.getString("position"))) {
                byGsis.put(rs.getString("gsis_id"), rs.getLong("id"));
                byPfr.put(rs.getString("pfr_id"), rs.getLong("id"));
            }
        });
        // A row with no id names nobody.
        byGsis.remove(null);
        byPfr.remove(null);

        Map<PlayerGame, Role> roles = new HashMap<>();
        client.read("stats_player", "stats_player_week_%d.csv".formatted(season), STAT_COLUMNS, row -> {
            Role role = role(roles, byGsis.get(CsvValues.text(row, "player_id")), row);
            if (role != null) {
                role.plays = PLAYS.stream().mapToInt(column -> CsvValues.shortValue(row, column)).sum();
                role.epa = EPA.stream().map(column -> CsvValues.decimal(row, column)).filter(Objects::nonNull)
                        .mapToDouble(BigDecimal::doubleValue).reduce(0, Double::sum);
            }
            return role;
        });
        client.read("snap_counts", "snap_counts_%d.csv".formatted(season), SNAP_COLUMNS, row -> {
            Role role = role(roles, byPfr.get(CsvValues.text(row, "pfr_player_id")), row);
            if (role != null) {
                role.snapPct = CsvValues.fractionAsPercent(row, "offense_pct");
            }
            return role;
        });

        Map<String, Long> games = Lookups.games(jdbc, season);
        List<Object[]> rows = new ArrayList<>();
        roles.forEach((his, role) -> {
            Long game = games.get(his.game());
            if (game != null) {
                rows.add(new Object[] {his.player(), game, role.snapPct, role.plays, role.epa});
            }
        });
        transaction.executeWithoutResult(status -> jdbc.batchUpdate(UPSERT, rows));
        return IngestResult.of(SOURCE, roles.size(), rows.size());
    }

    /** Null for a row that is not a skill player's. */
    private static Role role(Map<PlayerGame, Role> roles, Long player, CSVRecord row) {
        return player == null ? null
                : roles.computeIfAbsent(new PlayerGame(player, CsvValues.text(row, "game_id")), his -> new Role());
    }
}
