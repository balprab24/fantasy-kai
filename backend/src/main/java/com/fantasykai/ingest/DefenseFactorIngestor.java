package com.fantasykai.ingest;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * What {@code streamers-v3} added for defenses ({@code V18}): pressure and pace from nflverse's play-by-play, and who
 * played for each defense from its snap counts. And each team's fourth downs in range, which are only shown. Apart from {@link SnapCountIngestor}, which reads the same snap file, so
 * that a column renamed here cannot cost anybody his snap share.
 *
 * <p>Recent form is 34 games, so it reads either of the last two seasons too when nothing is stored for it. The first
 * pull after {@code V18} is the backfill.
 */
@Component
public class DefenseFactorIngestor implements Ingestor {

    static final String SOURCE = "nflverse.play_by_play";

    private static final Logger log = LoggerFactory.getLogger(DefenseFactorIngestor.class);

    private static final Set<String> SNAP_COLUMNS = Set.of("pfr_player_id", "game_id", "team", "defense_pct", "game_type");

    private static final String UPSERT_PLAYS = """
            INSERT INTO team_game_plays (team_id, game_id, dropbacks, pressured, snap_gaps, gap_seconds)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT (team_id, game_id) DO UPDATE
               SET dropbacks = EXCLUDED.dropbacks, pressured = EXCLUDED.pressured,
                   snap_gaps = EXCLUDED.snap_gaps, gap_seconds = EXCLUDED.gap_seconds
            """;

    /** A situation that a correction took away has to go, so a game's rows are written afresh. */
    private static final String CLEAR_FOURTHS = "DELETE FROM team_game_fourth_downs WHERE team_id = ? AND game_id = ?";

    private static final String INSERT_FOURTHS =
            "INSERT INTO team_game_fourth_downs (team_id, game_id, situation, tries, went) VALUES (?, ?, ?, ?, ?)";

    private static final String UPSERT_SNAPS = """
            INSERT INTO defense_game_snaps (player_id, game_id, team_id, snap_pct)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (player_id, game_id) DO UPDATE
               SET team_id = EXCLUDED.team_id, snap_pct = EXCLUDED.snap_pct
            """;

    private static final String SEASONS_WITH_NOTHING = """
            SELECT DISTINCT season FROM games
             WHERE season BETWEEN ? - 2 AND ? - 1
               AND season NOT IN (SELECT g.season FROM team_game_plays p JOIN games g ON g.id = p.game_id)
             ORDER BY season
            """;

    private record Snaps(String player, String game, String team, BigDecimal pct) {}

    private final NflverseClient client;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public DefenseFactorIngestor(NflverseClient client, JdbcTemplate jdbc, TransactionTemplate transaction) {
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
        int read = 0;
        int stored = 0;
        for (int missing : jdbc.queryForList(SEASONS_WITH_NOTHING, Integer.class, season, season)) {
            log.info("{}: nothing stored for {}, reading it too", SOURCE, missing);
            try {
                IngestResult result = season(missing);
                read += result.rowsRead();
                stored += result.rowsUpserted();
            } catch (AssetNotPublishedException e) {
                // Left to fail the run, it would cost the season being played every day.
                log.error("{}: {} has no file, so its games count for nothing: {}", SOURCE, missing, e.getMessage());
            }
        }
        IngestResult result = season(season);
        return IngestResult.of(SOURCE, read + result.rowsRead(), stored + result.rowsUpserted());
    }

    private IngestResult season(int season) {
        PlayCounter plays = new PlayCounter();
        client.read("pbp", "play_by_play_%d.csv.gz".formatted(season), PlayCounter.COLUMNS, row -> {
            plays.add(row);
            return Boolean.TRUE; // counted as it streams, so a season's 48,000 plays are never held
        });
        List<Snaps> snaps = client.read("snap_counts", "snap_counts_%d.csv".formatted(season), SNAP_COLUMNS, row -> {
            BigDecimal pct = CsvValues.fractionAsPercent(row, "defense_pct");
            return pct == null || pct.signum() == 0 || !"REG".equals(CsvValues.text(row, "game_type")) ? null
                    : new Snaps(CsvValues.text(row, "pfr_player_id"), CsvValues.text(row, "game_id"),
                            CsvValues.text(row, "team"), pct);
        });
        Map<String, Integer> teams = Lookups.teams(jdbc);
        Map<String, Long> games = new HashMap<>();
        jdbc.query("SELECT nflverse_game_id, id FROM games WHERE season = ?", rs -> {
            games.put(rs.getString(1), rs.getLong(2));
        }, season);
        Map<String, Long> players = new HashMap<>();
        jdbc.query("SELECT external_ids ->> 'pfr', id FROM players WHERE external_ids ->> 'pfr' IS NOT NULL", rs -> {
            players.put(rs.getString(1), rs.getLong(2));
        });

        List<Object[]> offenses = new ArrayList<>();
        List<Object[]> fourths = new ArrayList<>();
        plays.counts().forEach((side, n) -> {
            Integer team = teams.get(side.team());
            Long game = games.get(side.game());
            offenses.add(known(team, game, n.dropbacks(), n.pressured(), n.gaps(), n.seconds()));
            n.fourths().forEach((situation, tally) -> fourths.add(known(team, game, situation, tally[0], tally[1])));
        });
        List<Object[]> defenders = new ArrayList<>();
        snaps.forEach(s -> defenders.add(known(players.get(s.player()), games.get(s.game()), teams.get(s.team()), s.pct())));
        int read = offenses.size() + defenders.size();
        offenses.removeIf(Objects::isNull);
        defenders.removeIf(Objects::isNull);
        fourths.removeIf(Objects::isNull);

        transaction.executeWithoutResult(status -> {
            jdbc.batchUpdate(UPSERT_PLAYS, offenses);
            jdbc.batchUpdate(CLEAR_FOURTHS, offenses.stream().map(o -> new Object[] {o[0], o[1]}).toList());
            jdbc.batchUpdate(INSERT_FOURTHS, fourths);
            jdbc.batchUpdate(UPSERT_SNAPS, defenders);
        });
        int stored = offenses.size() + defenders.size();
        if (stored < read) {
            log.warn("season {}: {} of {} offense and defender rows not stored (unknown player, team or game)", season,
                    read - stored, read);
        }
        return IngestResult.of(SOURCE, read, stored);
    }

    /** Null when one of them is nobody we know. */
    private static Object[] known(Object... row) {
        for (Object value : row) {
            if (value == null) {
                return null;
            }
        }
        return row;
    }
}
