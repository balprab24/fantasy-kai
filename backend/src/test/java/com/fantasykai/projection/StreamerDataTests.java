package com.fantasykai.projection;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projection.StreamerBacktest.Week;
import com.fantasykai.projection.StreamerData.Row;
import com.fantasykai.projection.StreamerData.Slot;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class StreamerDataTests {

    @Test
    void everySourceAgreesOnATeamAndAName() {
        assertThat(StreamerData.today("LAR")).isEqualTo(StreamerData.today("STL")).isEqualTo("LA");
        assertThat(StreamerData.today("OAK")).isEqualTo("LV");
        assertThat(StreamerData.plain("Matthew Wright Jr.")).isEqualTo(StreamerData.plain("matthew wright"));
        assertThat(StreamerData.plain("Ka'imi Fairbairn")).isEqualTo("kaimifairbairn");
    }

    @Test
    void aKickFallsInItsDistance() {
        assertThat(List.of(18.0, 20.0, 39.0, 40.0, 59.0, 66.0)).extracting(StreamerData::distance)
                .containsExactly(0, 1, 2, 3, 4, 5);
    }

    /** The pick is the best projection nobody drafted, and it is graded on what it scored. */
    @Test
    void aDraftedDefenseIsNeverOurPick() {
        Slot slot = new Slot(2030, 1, "any");
        List<Row> rows = List.of(row(slot, "A", 12, 3), row(slot, "B", 9, 7), row(slot, "C", 8, 20),
                row(slot, "D", 1, 5));
        List<Week> weeks = StreamerBacktest.grade(rows, 2030, 1, List.of("A", "D"), r -> r.inputs()[0],
                r -> r.line()[0]);
        assertThat(weeks).containsExactly(new Week(2030, 1, "B", 9, 7, 4));
    }

    /** A is favored by 3 at home in 2014, and again in 2015, when its defense has a far bigger day. */
    @Test
    void aGameIsReadFromBothSides_andNothingLaterReachesItsInputs(@TempDir Path cache) throws IOException {
        season(cache, 2014, 2);
        season(cache, 2015, 7);
        List<Row> rows = StreamerData.load(cache, 2015).defenses(16);
        assertThat(rows).extracting(r -> r.slot().season() + r.name()).containsExactly("2015A", "2015B");
        Row a = rows.getFirst();
        // Total 44, A by 3: B should score 20.5 and A 23.5. Form is 2014's: 2 sacks and interceptions, not 7.
        assertThat(a.inputs()).startsWith(20.5, 3, 1, 2, 2).contains(2, org.assertj.core.data.Index.atIndex(6));
        assertThat(rows.getLast().inputs()).startsWith(23.5, -3, 0, 1, 1).contains(1, org.assertj.core.data.Index.atIndex(6));
        // B scored 17, 6 of it by its defense. B passed for 200, lost 10 on sacks and ran for 90.
        assertThat(a.line()[StreamerStat.POINTS_ALLOWED.ordinal()]).isEqualTo(11);
        assertThat(a.line()[StreamerStat.YARDS_ALLOWED.ordinal()]).isEqualTo(280);
        assertThat(a.line()[StreamerStat.SACKS.ordinal()]).isEqualTo(7);
    }

    /** A's defense had {@code big} sacks and interceptions; B's had one of each and a touchdown. */
    private static void season(Path cache, int season, int big) throws IOException {
        Path games = cache.resolve("games.csv");
        if (!Files.exists(games)) {
            Files.writeString(games, "season,week,game_type,home_team,away_team,home_score,away_score,spread_line,"
                    + "total_line,roof,wind,location\n");
        }
        Files.writeString(games, season + ",1,REG,A,B,24,17,3,44,outdoors,5,Home\n", StandardOpenOption.APPEND);
        List<String> columns = List.of("def_sacks", "def_interceptions", "sacks_suffered", "passing_interceptions",
                "def_tds", "passing_yards", "sack_yards_lost", "rushing_yards", "attempts", "fumble_recovery_opp",
                "def_fumbles_forced", "fumble_recovery_tds", "special_teams_tds", "def_safeties", "def_punt_blocks",
                "def_pat_blocks", "def_fg_blocks", "passing_tds");
        String none = ",0".repeat(columns.size() - 9);
        Files.writeString(cache.resolve("stats_team_week_" + season + ".csv"),
                "season,week,season_type,team," + String.join(",", columns) + "\n"
                + season + ",1,REG,A," + big + "," + big + ",1,1,0,250,-7,100,30" + none + "\n"
                + season + ",1,REG,B,1,1," + big + "," + big + ",1,200,-10,90,30" + none + "\n");
        Files.writeString(cache.resolve("stats_player_week_" + season + ".csv"), "season_type,fg_att,pat_att\n");
    }

    @Test
    void aFitWrittenAsRawWeightsSaysTheSame() {
        Ridge ridge = Ridge.fit(new double[][] {{1, 40}, {2, 10}, {4, 30}, {7, 20}}, new double[] {3, 5, 4, 9}, .1);
        double[] x = {3, 25};
        assertThat(new StreamerModel.Fit(ridge.rawStart(), ridge.rawWeights()).at(x))
                .isEqualTo(ridge.predict(x), org.assertj.core.data.Offset.offset(1e-9));
    }

    private static Row row(Slot slot, String name, double projected, double scored) {
        return new Row(slot, name, new double[] {projected}, new double[] {scored});
    }
}
