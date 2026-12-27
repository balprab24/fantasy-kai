package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fantasykai.projections.ProjectionDatabase;
import java.io.IOException;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What V18 stores, from rows shaped like nflverse's and written for the test. */
class DefenseFactorIngestTests {

    private static final String PLAYS = "season_type,game_id,posteam,down,fixed_drive,play_type,qb_dropback,qb_hit,sack,"
            + "game_seconds_remaining,qtr,score_differential,yardline_100,ydstogo\n";
    private static final String SNAPS = "game_type,game_id,team,pfr_player_id,defense_pct\n";

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final NflverseClient client = mock(NflverseClient.class);
    private final DefenseFactorIngestor ingestor = new DefenseFactorIngestor(client, db.jdbc, db.transaction);
    private int phi;

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        int hou = db.team("HOU");
        for (int season : new int[] {2023, 2024, 2025, 2026}) {
            long game = db.game(season, 1, phi, hou, Instant.parse(season + "-09-13T17:00:00Z"));
            db.jdbc.update("UPDATE games SET nflverse_game_id = ? WHERE id = ?", season + "_01_HOU_PHI", game);
            files(season);
        }
        long corner = db.player("Corner", "CB", phi);
        db.jdbc.update("UPDATE players SET external_ids = '{\"pfr\": \"CornA00\"}' WHERE id = ?", corner);
    }

    /** Three dropbacks, one hit and one sack; one pair of snaps 35 seconds apart. */
    private void files(int season) {
        files(season, "");
    }

    private void files(int season, String fourths) {
        String game = "REG," + season + "_01_HOU_PHI,";
        answer("pbp", "play_by_play_" + season + ".csv.gz", PLAYS
                + game + ",,1,kickoff,0,0,0,3600,1,0\n"
                + game + "PHI,1,1,pass,1,1,0,3600,1,0,75,10\n" + game + "PHI,2,1,pass,1,0,1,3565,1,0\n"
                + game + "PHI,3,1,no_play,1,1,0,3530,1,0\n" + game + "PHI,3,1,pass,1,0,0,3500,1,0\n"
                + fourths + "\n"
                + game + "XXX,1,2,run,0,0,0,3400,1,0\n"
                + "POST," + season + "_01_HOU_PHI,PHI,1,9,pass,1,1,1,3600,1,0\n");
        answer("snap_counts", "snap_counts_" + season + ".csv", SNAPS
                + game + "PHI,CornA00,0.94\n" + game + "PHI,GuarB00,0\n" + game + "PHI,NobodyKnown,1\n");
    }

    @Test
    void playsAndDefendersAreStored_andTheTwoSeasonsBefore() {
        IngestResult result = ingestor.ingest(2026);
        assertThat(result.rowsRead()).as("two offenses and two defenders, three seasons").isEqualTo(12);
        assertThat(result.rowsUpserted()).as("nobody knows XXX or NobodyKnown").isEqualTo(6);
        assertThat(db.jdbc.queryForMap("SELECT p.* FROM team_game_plays p JOIN games g ON g.id = p.game_id WHERE g.season = 2026"))
                .containsEntry("team_id", phi).containsEntry("dropbacks", 3).containsEntry("pressured", 2)
                .containsEntry("snap_gaps", 1).containsEntry("gap_seconds", 35);
        assertThat(db.jdbc.queryForObject("SELECT min(snap_pct) FROM defense_game_snaps", java.math.BigDecimal.class))
                .isEqualByComparingTo("94");
        assertThat(db.jdbc.queryForList("SELECT g.season FROM team_game_plays p JOIN games g ON g.id = p.game_id ORDER BY 1",
                Integer.class)).as("form never looks further back than that").containsExactly(2024, 2025, 2026);
    }

    @Test
    void aSecondPullReadsOnlyTheSeasonBeingPlayed_andChangesNothing() {
        ingestor.ingest(2026);
        List<Map<String, Object>> first = db.jdbc.queryForList("SELECT * FROM team_game_plays ORDER BY game_id");
        clearInvocations(client);
        ingestor.ingest(2026);
        verify(client, never()).read(anyString(), eq("play_by_play_2025.csv.gz"), any(), any());
        assertThat(db.jdbc.queryForList("SELECT * FROM team_game_plays ORDER BY game_id")).isEqualTo(first);
    }

    /** Stored by situation, and written afresh: one that a correction takes away is gone. */
    @Test
    void fourthDownsInRangeAreStoredAndCorrected() {
        String game = "REG,2026_01_HOU_PHI,PHI,4,";
        files(2026, game + "3,run,0,0,0,3000,1,0,37,1\n" + game + "4,field_goal,0,0,0,2000,1,0,30,1\n"
                + game + "5,punt,0,0,0,1900,1,0,38,1\n" + game + "6,pass,1,0,0,200,4,-7,4,6");
        ingestor.ingest(2026);
        String stored = "SELECT situation || ' ' || went || ' of ' || tries FROM team_game_fourth_downs ORDER BY 1";
        assertThat(db.jdbc.queryForList(stored, String.class)).containsExactly("1 far early 1 of 2", "6+ near chasing 1 of 1");
        files(2026, game + "3,run,0,0,0,3000,1,0,37,1");
        ingestor.ingest(2026);
        assertThat(db.jdbc.queryForList(stored, String.class)).containsExactly("1 far early 1 of 1");
    }

    @Test
    void aPastSeasonWithNoFileDoesNotCostTheOneBeingPlayed() {
        when(client.read(eq("pbp"), eq("play_by_play_2025.csv.gz"), any(), any()))
                .thenThrow(new AssetNotPublishedException("not published yet"));
        assertThat(ingestor.ingest(2026).rowsUpserted()).isEqualTo(4);
    }

    private void answer(String release, String asset, String body) {
        when(client.read(eq(release), eq(asset), any(), any())).thenAnswer(call -> {
            Set<String> required = call.getArgument(2);
            Function<CSVRecord, ?> mapper = call.getArgument(3);
            try (var csv = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get()
                    .parse(new StringReader(body))) {
                assertThat(csv.getHeaderNames()).containsAll(required);
                return csv.getRecords().stream().map(mapper).filter(Objects::nonNull).toList();
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        });
    }
}
