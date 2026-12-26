package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.scoring.StatKey;
import java.io.IOException;
import java.io.StringReader;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** V19's two sources: which seasons they read, and what stops them. {@link IngestionTests} has the real rows. */
class RoleIngestTests {

    private static final String NFLVERSE = "https://nflverse.invalid";
    private static final String FFOPPORTUNITY = "https://ffopportunity.invalid";
    private static final IngestProperties PROPS = new IngestProperties(NFLVERSE, "https://sleeper.invalid", FFOPPORTUNITY,
            2024, "-", false, false, false, Duration.ofMinutes(3));

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final Map<String, String> served = new HashMap<>();
    private final List<String> asked = new ArrayList<>();

    private final NflverseClient client = new NflverseClient(PROPS) {
        @Override
        public <T> List<T> read(String baseUrl, String release, String asset, Set<String> required,
                Function<CSVRecord, T> mapper) {
            String address = baseUrl + "/" + release + "/" + asset;
            asked.add(address);
            if (!served.containsKey(address)) {
                throw new AssetNotPublishedException("not published yet: " + address);
            }
            try (CSVParser parser = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get()
                    .parse(new StringReader(served.get(address)))) {
                verifyHeader(URI.create(address), parser.getHeaderMap().keySet(), required);
                return parser.stream().map(mapper).filter(java.util.Objects::nonNull).toList();
            } catch (IOException e) {
                throw new IngestException(address, e);
            }
        }
    };

    private final PlayerRoleIngestor roles = new PlayerRoleIngestor(client, db.jdbc, db.transaction);
    private final ExpectedStatsIngestor expected = new ExpectedStatsIngestor(client, db.jdbc, db.transaction, PROPS);
    private int phi;
    private int hou;
    private long smith;
    private long elliott;

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
        smith = db.player("00-01", "DeVonta Smith", "WR", phi);
        elliott = db.player("00-02", "Jake Elliott", "K", phi);
        db.jdbc.update("UPDATE players SET external_ids = jsonb_build_object('pfr', 'pfr-' || gsis_id)");
        for (int season = 2024; season <= 2026; season++) {
            db.jdbc.update("UPDATE games SET nflverse_game_id = 'game-' || season, home_score = 20 WHERE id = ?",
                    db.game(season, 1, phi, hou, Instant.parse(season + "-09-10T17:00:00Z")));
            plays(season, "game-" + season + ",00-01,0,0,1,7,,0.25,-1.5\n");
            snaps(season, "game-" + season + ",pfr-00-01,0.8" + (season - 2020) + "\n");
            chances(season, "game-" + season + ",00-01," + (season - 2020));
        }
    }

    @Test
    void theFirstPullReadsEverySeasonThereIsAndTheNextOnlyThisOne() {
        assertThat(roles.ingest(2026)).isEqualTo(new IngestResult(PlayerRoleIngestor.SOURCE, 3, 3, 0));
        assertThat(expected.ingest(2026)).isEqualTo(new IngestResult(ExpectedStatsIngestor.SOURCE, 3, 3, 0));
        assertThat(role()).containsExactly("2024 84.00 8 -1.25", "2025 85.00 8 -1.25", "2026 86.00 8 -1.25");
        assertThat(yards()).containsExactly("2024 4", "2025 5", "2026 6");

        asked.clear();
        snaps(2026, "game-2026,pfr-00-01,0.9\n");
        chances(2026, "game-2026,00-01,60");
        roles.ingest(2026);
        expected.ingest(2026);
        assertThat(asked).as("an earlier season is read once").containsExactly(NFLVERSE + "/stats_player/stats_player_week_2026.csv",
                NFLVERSE + "/snap_counts/snap_counts_2026.csv", FFOPPORTUNITY + "/v1.0.0-data/ep_weekly_2026.csv");
        assertThat(role()).last().as("corrected, not doubled").isEqualTo("2026 90.00 8 -1.25");
        assertThat(yards()).containsExactly("2024 4", "2025 5", "2026 60");
    }

    /** No file, or one that cannot be read: every other season is stored, the run says which one failed, and it is read again. */
    @ParameterizedTest
    @CsvSource({"2024, false", "2025, false", "2024, true", "2025, true"})
    void aPastSeasonThatFailsCostsTheOthersNothing(int bad, boolean broken) {
        String snapFile = NFLVERSE + "/snap_counts/snap_counts_" + bad + ".csv";
        String chanceFile = FFOPPORTUNITY + "/v1.0.0-data/ep_weekly_" + bad + ".csv";
        String snaps = broken ? served.put(snapFile, "not a snap file\n") : served.remove(snapFile);
        String chances = broken ? served.put(chanceFile, "not that either\n") : served.remove(chanceFile);

        for (Ingestor one : List.of(roles, expected)) {
            assertThatThrownBy(() -> one.ingest(2026)).as("a season that is over has a file, so this is not SKIPPED")
                    .isExactlyInstanceOf(IngestException.class).hasMessageContaining("could not read {" + bad + "=");
        }
        String other = bad == 2024 ? "2025" : "2024";
        assertThat(role()).extracting(row -> row.substring(0, 4)).containsExactly(other, "2026");
        assertThat(yards()).extracting(row -> row.substring(0, 4)).containsExactly(other, "2026");

        served.put(snapFile, snaps);
        served.put(chanceFile, chances);
        roles.ingest(2026);
        expected.ingest(2026);
        assertThat(role()).hasSize(3);
        assertThat(yards()).hasSize(3);
    }

    /** The source was down when the season ended, or one of its two files was. The rest being there does not hide it. */
    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void aSeasonWithAGameMissingIsReadAgainUntilItIsThere(boolean snapsFirst) {
        roles.ingest(2026);
        expected.ingest(2026);
        db.jdbc.update("UPDATE games SET nflverse_game_id = 'last-2025', home_score = 24 WHERE id = ?",
                db.game(2025, 18, phi, hou, Instant.parse("2026-01-04T18:00:00Z")));
        // None of these three is a hole: one nobody played, one taken off the schedule, and a playoff game.
        db.game(2025, 17, phi, hou, Instant.parse("2025-12-28T18:00:00Z"));
        db.jdbc.update("UPDATE games SET home_score = 3, delisted_at = now() WHERE id = ?",
                db.game(2025, 16, phi, hou, Instant.parse("2025-12-21T18:00:00Z")));
        db.jdbc.update("UPDATE games SET home_score = 31 WHERE id = ?",
                db.game(2025, 19, "WC", phi, hou, Instant.parse("2026-01-11T18:00:00Z")));

        String snaps = "game-2025,pfr-00-01,0.85\nlast-2025,pfr-00-01,0.5\n";
        String plays = "game-2025,00-01,0,0,1,7,,0.25,-1.5\nlast-2025,00-01,0,0,0,4,,,2\n";
        if (snapsFirst) {
            snaps(2025, snaps);
        } else {
            plays(2025, plays);
        }
        roles.ingest(2026);
        assertThat(db.jdbc.queryForObject("SELECT count(*) FROM player_game_role", Integer.class)).as("half of it").isEqualTo(4);

        snaps(2025, snaps);
        plays(2025, plays);
        chances(2025, "game-2025,00-01,5", "last-2025,00-01,55");
        roles.ingest(2026);
        expected.ingest(2026);
        assertThat(role()).contains("2025 50.00 4 2").hasSize(4);
        assertThat(yards()).contains("2025 55").hasSize(4);

        asked.clear();
        roles.ingest(2026);
        expected.ingest(2026);
        assertThat(asked).hasSize(3).allMatch(address -> address.contains("2026"));
    }

    /** Before week 1 the season has no file yet, which is not a failure. The seasons before it are in by then. */
    @Test
    void aSeasonThatHasNotStartedIsNothingYet() {
        served.keySet().removeIf(address -> address.contains("2026"));
        assertThatThrownBy(() -> roles.ingest(2026)).isInstanceOf(AssetNotPublishedException.class);
        assertThatThrownBy(() -> expected.ingest(2026)).isInstanceOf(AssetNotPublishedException.class);
        assertThat(role()).hasSize(2);
        assertThat(yards()).hasSize(2);

        db.jdbc.update("DELETE FROM player_game_role");
        served.keySet().removeIf(address -> address.contains("2025"));
        assertThatThrownBy(() -> roles.ingest(2026)).as("nothing yet does not hide a failure")
                .isExactlyInstanceOf(IngestException.class).hasMessageContainingAll("2025=", "2026=");
    }

    /** One with no snap row has an unknown share, and one with no stat row had no plays. Whatever their position. */
    @Test
    void whatOneFileDoesNotHaveIsUnknownInSnapsAndNothingInPlays() {
        long brown = db.player("00-03", "A.J. Brown", "WR", null);
        db.jdbc.update("UPDATE players SET external_ids = jsonb_build_object('pfr', 'pfr-00-03') WHERE id = ?", brown);
        plays(2026, "game-2026,00-01,1,2,3,4,0.5,0.25,NA\ngame-2026,00-02,1,0,0,0,1,,\ngame-2026,,0,0,0,5,,,2\n"
                + "game-of-nobody,00-01,0,0,0,9,,,9\n");
        snaps(2026, "game-2026,pfr-00-03,0.31\ngame-2026,pfr-00-02,0\ngame-2026,,0.5\n");

        IngestResult result = roles.ingest(2026);
        assertThat(result.rowsSkipped()).as("the game nobody has").isOne();
        assertThat(db.jdbc.queryForList("SELECT player_id || ' ' || COALESCE(snap_pct::text, 'unknown') || ' ' || plays"
                + " || ' ' || epa FROM player_game_role r JOIN games g ON g.id = r.game_id WHERE g.season = 2026"
                + " ORDER BY player_id", String.class))
                .containsExactly(smith + " unknown 10 0.75", elliott + " 0.00 1 1", brown + " 31.00 0 0");
    }

    /** As a 0 it would say he had no chances. "NA" for the player is a play nobody is credited with. */
    @ParameterizedTest
    @ValueSource(strings = {"", "NA", "many"})
    void anExpectedStatThatIsNotANumberStoresNothingAndSaysWhich(String wrong) {
        chances(2026, "game-2026,NA,5", "game-2026,00-01," + wrong);
        assertThatThrownBy(() -> expected.ingest(2026)).isInstanceOf(IngestException.class)
                .hasMessage("ep_weekly_2026.csv has no pass_yards_gained_exp for 00-01");
        assertThat(yards()).extracting(row -> row.substring(0, 4)).as("the seasons before it are whole")
                .containsExactly("2024", "2025");
    }

    @Test
    void aRenamedColumnFailsTheRunAndNamesItself() {
        served.replaceAll((address, file) -> file.replace("offense_pct", "off_pct").replace("rush_yards_gained_exp", "ru"));
        assertThatThrownBy(() -> roles.ingest(2026)).hasMessageContaining("offense_pct");
        assertThatThrownBy(() -> expected.ingest(2026)).hasMessageContaining("rush_yards_gained_exp");
        assertThat(role()).isEmpty();
        assertThat(yards()).isEmpty();
    }

    /** Eleven of StatKey's thirteen, by its names. The other two are not in the file, and a 0 would be made up. */
    @Test
    void theColumnsAreStatKeysAndNoneIsAPointValue() {
        List<String> columns = db.jdbc.queryForList("SELECT column_name FROM information_schema.columns"
                + " WHERE table_name IN ('player_game_expected_stats', 'player_game_role')", String.class);
        assertThat(columns).noneMatch(column -> column.matches(".*(point|pts|fantasy|score).*"));
        assertThat(columns).containsAll(ExpectedStatsIngestor.COLUMNS.keySet().stream().map(StatKey::json).toList());
        assertThat(ExpectedStatsIngestor.COLUMNS).hasSize(11).doesNotContainKeys(StatKey.FUM_LOST, StatKey.RET_TD);
    }

    /** 0.94 is 94%, and nobody was on the field for more than all of it. */
    @Test
    void aShareIsAPercentOfTheSnaps() {
        snaps(2026, "game-2026,pfr-00-01,1.01\n");
        assertThatThrownBy(() -> roles.ingest(2026)).hasMessageContaining("ck_role_snap_pct");
    }

    // ---- the small print ---------------------------------------------------------------

    private void plays(int season, String rows) {
        served.put(NFLVERSE + "/stats_player/stats_player_week_" + season + ".csv",
                "game_id,player_id,attempts,sacks_suffered,carries,targets,passing_epa,rushing_epa,receiving_epa\n" + rows);
    }

    private void snaps(int season, String rows) {
        served.put(NFLVERSE + "/snap_counts/snap_counts_" + season + ".csv", "game_id,pfr_player_id,offense_pct\n" + rows);
    }

    /** Each row is a game, a player and his expected passing yards. The rest are zeros. */
    private void chances(int season, String... rows) {
        List<String> stats = List.copyOf(ExpectedStatsIngestor.COLUMNS.values());
        assertThat(stats).first().isEqualTo("pass_yards_gained_exp");
        served.put(FFOPPORTUNITY + "/v1.0.0-data/ep_weekly_" + season + ".csv", "game_id,player_id," + String.join(",", stats)
                + "\n" + List.of(rows).stream().map(row -> row + ",0".repeat(stats.size() - 1) + "\n")
                        .collect(Collectors.joining()));
    }

    private List<String> role() {
        return db.jdbc.queryForList("SELECT g.season || ' ' || r.snap_pct || ' ' || r.plays || ' ' || r.epa"
                + " FROM player_game_role r JOIN games g ON g.id = r.game_id ORDER BY g.season", String.class);
    }

    private List<String> yards() {
        return db.jdbc.queryForList("SELECT g.season || ' ' || e.pass_yd FROM player_game_expected_stats e"
                + " JOIN games g ON g.id = e.game_id ORDER BY g.season", String.class);
    }
}
