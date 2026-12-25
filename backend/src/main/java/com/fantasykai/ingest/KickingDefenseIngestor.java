package com.fantasykai.ingest;

import com.fantasykai.scoring.StreamerStat;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.csv.CSVRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * What {@code player_game_stats} does not have about kickers and defenses ({@code V17}): where a kick was missed from,
 * how long the good ones were, touchdowns on fumbles, team safeties and yards allowed. It reads the same player file as
 * {@link StatIngestor} and nflverse's team file, and is apart from it so that a column renamed here cannot cost anybody
 * his stat line.
 *
 * <p>A season with games and nothing stored is read too, so the first pull after {@code V17} is also the backfill.
 */
@Component
public class KickingDefenseIngestor implements Ingestor {

    static final String SOURCE = "nflverse.kicking_defense";

    private static final Logger log = LoggerFactory.getLogger(KickingDefenseIngestor.class);

    private static final String[] MISSED = {"fg_missed_0_19", "fg_missed_20_29", "fg_missed_30_39", "fg_missed_40_49",
        "fg_missed_50_59", "fg_missed_60_"};

    private static final Set<String> PLAYER_COLUMNS = Set.of("player_id", "game_id", "team", "position_group",
            "fumble_recovery_tds", "fumble_recovery_opp", "fg_att", "pat_att", "fg_made_list", "fg_blocked_list",
            MISSED[0], MISSED[1], MISSED[2], MISSED[3], MISSED[4], MISSED[5]);

    private static final Set<String> TEAM_COLUMNS = Set.of("team", "opponent_team", "game_id", "def_safeties",
            "passing_yards", "sack_yards_lost", "rushing_yards");

    private static final Set<String> OFFENSE = Set.of("QB", "RB", "WR", "TE", "OL");

    private static final String UPSERT_KICKER = """
            INSERT INTO kicker_game_stats (player_id, game_id, fg_missed_0_19, fg_missed_20_29, fg_missed_30_39,
                                           fg_missed_40_49, fg_missed_50_59, fg_missed_60_plus, fg_yards,
                                           fg_yards_over_30)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (player_id, game_id) DO UPDATE
               SET fg_missed_0_19 = EXCLUDED.fg_missed_0_19, fg_missed_20_29 = EXCLUDED.fg_missed_20_29,
                   fg_missed_30_39 = EXCLUDED.fg_missed_30_39, fg_missed_40_49 = EXCLUDED.fg_missed_40_49,
                   fg_missed_50_59 = EXCLUDED.fg_missed_50_59, fg_missed_60_plus = EXCLUDED.fg_missed_60_plus,
                   fg_yards = EXCLUDED.fg_yards, fg_yards_over_30 = EXCLUDED.fg_yards_over_30
            """;

    private static final String UPSERT_DEFENSE = """
            INSERT INTO defense_game_stats (team_id, game_id, fumble_td, safeties, yards_allowed)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (team_id, game_id) DO UPDATE
               SET fumble_td = EXCLUDED.fumble_td, safeties = EXCLUDED.safeties,
                   yards_allowed = EXCLUDED.yards_allowed
            """;

    private static final String SEASONS_WITH_NOTHING = """
            SELECT DISTINCT season FROM games
             WHERE season < ? AND season NOT IN (SELECT g.season FROM defense_game_stats d JOIN games g ON g.id = d.game_id)
             ORDER BY season
            """;

    /** One team in one game. */
    private record Side(String team, String game) {}

    private final NflverseClient client;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public KickingDefenseIngestor(NflverseClient client, JdbcTemplate jdbc, TransactionTemplate transaction) {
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
        for (int missing : jdbc.queryForList(SEASONS_WITH_NOTHING, Integer.class, season)) {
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
        List<CSVRecord> players = client.read("stats_player", "stats_player_week_%d.csv".formatted(season),
                PLAYER_COLUMNS, record -> record);
        List<CSVRecord> teams = client.read("stats_team", "stats_team_week_%d.csv".formatted(season),
                TEAM_COLUMNS, record -> record);
        Map<String, Long> playerIds = Lookups.players(jdbc);
        Map<String, Integer> teamIds = Lookups.teams(jdbc);
        Map<String, Long> gameIds = new HashMap<>();
        jdbc.query("SELECT nflverse_game_id, id FROM games WHERE season = ?", rs -> {
            gameIds.put(rs.getString(1), rs.getLong(2));
        }, season);

        List<Object[]> kickers = new ArrayList<>();
        Map<Side, Integer> fumbleTouchdowns = new HashMap<>();
        int kicked = 0;
        for (CSVRecord row : players) {
            int touchdowns = fumbleTouchdowns(row);
            if (touchdowns > 0) {
                fumbleTouchdowns.merge(side(row, "team"), touchdowns, Integer::sum);
            }
            if (CsvValues.shortValue(row, "fg_att") + CsvValues.shortValue(row, "pat_att") == 0) {
                continue;
            }
            kicked++;
            Long player = playerIds.get(CsvValues.text(row, "player_id"));
            Long game = gameIds.get(CsvValues.text(row, "game_id"));
            if (player != null && game != null) {
                kickers.add(kicks(player, game, row));
            }
        }

        Map<Side, CSVRecord> offenses = new HashMap<>();
        teams.forEach(row -> offenses.put(side(row, "team"), row));
        List<Object[]> defenses = new ArrayList<>();
        for (CSVRecord row : teams) {
            CSVRecord them = offenses.get(side(row, "opponent_team"));
            Integer team = teamIds.get(CsvValues.text(row, "team"));
            Long game = gameIds.get(CsvValues.text(row, "game_id"));
            if (them != null && team != null && game != null) {
                defenses.add(new Object[] {team, game, fumbleTouchdowns.getOrDefault(side(row, "team"), 0),
                    CsvValues.shortValue(row, "def_safeties"),
                    CsvValues.shortValue(them, "passing_yards") - Math.abs(CsvValues.shortValue(them, "sack_yards_lost"))
                            + CsvValues.shortValue(them, "rushing_yards")});
            }
        }

        // Together: a game with one half of its rows would be read as a game without the other's facts.
        transaction.executeWithoutResult(status -> {
            jdbc.batchUpdate(UPSERT_KICKER, kickers);
            jdbc.batchUpdate(UPSERT_DEFENSE, defenses);
        });
        int read = kicked + teams.size();
        int stored = kickers.size() + defenses.size();
        if (stored < read) {
            log.warn("season {}: {} of {} kicker and team rows not stored (unknown player, team, game or opponent)",
                    season, read - stored, read);
        }
        return IngestResult.of(SOURCE, read, stored);
    }

    private static Side side(CSVRecord row, String teamColumn) {
        return new Side(CsvValues.text(row, teamColumn), CsvValues.text(row, "game_id"));
    }

    /**
     * Touchdowns that count for his defense or special teams. nflverse has one column for every fumble returned to the
     * end zone, and an offense can return its own: 26 times from 2014 to 2025. Those are the offense's.
     */
    static int fumbleTouchdowns(CSVRecord row) {
        int touchdowns = CsvValues.shortValue(row, "fumble_recovery_tds");
        boolean theirs = CsvValues.shortValue(row, "fumble_recovery_opp") > 0;
        return theirs || !OFFENSE.contains(String.valueOf(CsvValues.text(row, "position_group"))) ? touchdowns : 0;
    }

    private static Object[] kicks(long player, long game, CSVRecord row) {
        int[] missed = new int[StreamerStat.DISTANCES];
        for (int d = 0; d < missed.length; d++) {
            missed[d] = CsvValues.shortValue(row, MISSED[d]);
        }
        distances(row, "fg_blocked_list").forEach(yards -> missed[StreamerStat.distance(yards)]++);
        int yards = 0;
        int over30 = 0;
        for (int made : distances(row, "fg_made_list")) {
            yards += made;
            over30 += Math.max(0, made - 30);
        }
        return new Object[] {player, game, missed[0], missed[1], missed[2], missed[3], missed[4], missed[5], yards, over30};
    }

    /** nflverse writes them "44;38". */
    private static List<Integer> distances(CSVRecord row, String column) {
        String list = CsvValues.text(row, column);
        List<Integer> distances = new ArrayList<>();
        if (list != null) {
            for (String yards : list.split(";")) {
                if (!yards.isBlank()) {
                    distances.add(new BigDecimal(yards.trim()).intValue());
                }
            }
        }
        return distances;
    }
}
