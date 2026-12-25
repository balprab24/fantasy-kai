package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fantasykai.projections.ProjectionDatabase;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The facts V17 adds, from rows shaped like nflverse's and written for the test. */
class KickingDefenseIngestTests {

    private static final String PLAYER = "player_id,game_id,team,position_group,fumble_recovery_tds,fumble_recovery_opp,"
            + "fg_att,pat_att,fg_made_list,fg_blocked_list,fg_missed_0_19,fg_missed_20_29,fg_missed_30_39,"
            + "fg_missed_40_49,fg_missed_50_59,fg_missed_60_\n";
    private static final String TEAM =
            "team,opponent_team,game_id,def_safeties,passing_yards,sack_yards_lost,rushing_yards\n";

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final NflverseClient client = mock(NflverseClient.class);
    private final KickingDefenseIngestor ingestor = new KickingDefenseIngestor(client, db.jdbc, db.transaction);
    private long kicker;

    @BeforeEach
    void seed() {
        db.reset();
        int phi = db.team("PHI");
        int hou = db.team("HOU");
        for (int season : new int[] {2025, 2026}) {
            long game = db.game(season, 1, phi, hou, Instant.parse(season + "-09-13T17:00:00Z"));
            db.jdbc.update("UPDATE games SET nflverse_game_id = ? WHERE id = ?", season + "_01_HOU_PHI", game);
        }
        kicker = db.player("00-1", "Kicker", "K", phi);
        file(2025, PLAYER, TEAM);
        file(2026, PLAYER
                // Made from 44 and 28, missed from 52, blocked from 38.
                + "00-1,2026_01_HOU_PHI,PHI,SPEC,0,0,4,2,44;28,38,0,0,0,0,1,0\n"
                // Houston's end scored on Philadelphia's fumble, and Philadelphia's tackle on his own team's.
                + "00-2,2026_01_HOU_PHI,HOU,DL,1,1,0,0,,,0,0,0,0,0,0\n"
                + "00-3,2026_01_HOU_PHI,PHI,OL,1,0,0,0,,,0,0,0,0,0,0\n"
                // A receiver on special teams who scored on the other side's fumble does count.
                + "00-4,2026_01_HOU_PHI,PHI,WR,1,1,0,0,,,0,0,0,0,0,0\n"
                + "00-9,2026_01_HOU_PHI,HOU,SPEC,0,0,1,0,,,0,0,1,0,0,0\n",
                TEAM + "PHI,HOU,2026_01_HOU_PHI,1,250,-20,100\nHOU,PHI,2026_01_HOU_PHI,0,310,-7,60\n");
    }

    @Test
    void onlyWhatTheStatLinesLackIsStored() {
        IngestResult result = ingestor.ingest(2026);

        assertThat(result.rowsRead()).as("two kickers and two teams").isEqualTo(4);
        assertThat(result.rowsUpserted()).as("one kicker is nobody we know").isEqualTo(3);
        assertThat(db.jdbc.queryForMap("SELECT * FROM kicker_game_stats")).containsEntry("player_id", kicker)
                .containsEntry("fg_missed_30_39", 1).containsEntry("fg_missed_50_59", 1).containsEntry("fg_missed_40_49", 0)
                .containsEntry("fg_yards", 72).containsEntry("fg_yards_over_30", 14);
        assertThat(defense("PHI")).as("the receiver's touchdown, not the tackle's").containsEntry("fumble_td", 1)
                .containsEntry("safeties", 1).containsEntry("yards_allowed", 310 - 7 + 60);
        assertThat(defense("HOU")).containsEntry("fumble_td", 1).containsEntry("safeties", 0)
                .containsEntry("yards_allowed", 250 - 20 + 100);
    }

    @Test
    void aSecondPullChangesNothing() {
        ingestor.ingest(2026);
        Map<String, Object> first = defense("PHI");
        ingestor.ingest(2026);
        assertThat(defense("PHI")).isEqualTo(first);
        assertThat(db.jdbc.queryForObject("SELECT count(*) FROM defense_game_stats", Integer.class)).isEqualTo(2);
    }

    /** The first pull after V17 is the backfill, and the next one leaves a season it has alone. */
    @Test
    void aSeasonWithNothingStoredIsReadToo() {
        file(2025, PLAYER, TEAM + "PHI,HOU,2025_01_HOU_PHI,0,200,-10,90\nHOU,PHI,2025_01_HOU_PHI,0,180,0,50\n");
        ingestor.ingest(2026);
        assertThat(db.jdbc.queryForObject("SELECT count(*) FROM defense_game_stats", Integer.class)).isEqualTo(4);

        org.mockito.Mockito.clearInvocations(client);
        ingestor.ingest(2026);
        verify(client, never()).read(anyString(), eq("stats_team_week_2025.csv"), any(), any());
    }

    @Test
    void aPastSeasonWithNoFileDoesNotCostTheOneBeingPlayed() {
        when(client.read(eq("stats_team"), eq("stats_team_week_2025.csv"), any(), any()))
                .thenThrow(new AssetNotPublishedException("not published yet"));
        assertThat(ingestor.ingest(2026).rowsUpserted()).isEqualTo(3);
    }

    private Map<String, Object> defense(String team) {
        return db.jdbc.queryForMap("SELECT d.* FROM defense_game_stats d JOIN teams t ON t.id = d.team_id"
                + " JOIN games g ON g.id = d.game_id WHERE t.abbr = ? AND g.season = 2026", team);
    }

    private void file(int season, String players, String teams) {
        answer("stats_player", "stats_player_week_" + season + ".csv", players);
        answer("stats_team", "stats_team_week_" + season + ".csv", teams);
    }

    private void answer(String release, String asset, String body) {
        when(client.read(eq(release), eq(asset), any(), any())).thenAnswer(call -> {
            Function<CSVRecord, ?> mapper = call.getArgument(3);
            java.util.Set<String> required = call.getArgument(2);
            try (var csv = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get()
                    .parse(new java.io.StringReader(body))) {
                assertThat(csv.getHeaderNames()).containsAll(required);
                return List.copyOf(csv.getRecords().stream().map(mapper).toList());
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        });
    }
}
