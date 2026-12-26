package com.fantasykai.projection;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projection.StreamerBacktest.Week;
import com.fantasykai.projection.StreamerData.Row;
import com.fantasykai.projection.StreamerData.Slot;
import com.fantasykai.scoring.StreamerStat;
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
        assertThat(List.of(18.0, 20.0, 39.0, 40.0, 59.0, 66.0)).extracting(StreamerStat::distance)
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
        List<Row> rows = StreamerData.load(cache, 2015, false).defenses(16);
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

    /**
     * The four mistakes v1 was graded with, and the fix for each: B's own fumble returned for a touchdown, no wind
     * recorded, a punter who kicked for A, and a name with an accent.
     */
    @Test
    void theFixedReadingPutsTheMistakesRight(@TempDir Path cache) throws IOException {
        season(cache, 2014, 2);
        season(cache, 2015, 2);
        Path games = cache.resolve("games.csv");
        Files.writeString(games, Files.readString(games).replace("outdoors,5,", "outdoors,NA,"));
        String kicks = "fg_made_0_19,fg_made_20_29,fg_made_30_39,fg_made_40_49,fg_made_50_59,fg_made_60_,fg_missed_0_19,"
                + "fg_missed_20_29,fg_missed_30_39,fg_missed_40_49,fg_missed_50_59,fg_missed_60_";
        for (int season : new int[] {2014, 2015}) {
            Path teams = cache.resolve("stats_team_week_" + season + ".csv");
            // fumble_recovery_tds is the twelfth stat: B's row, and nobody recovered A's fumble.
            Files.writeString(teams, Files.readString(teams).replace("200,-10,90,30,0,0,0,", "200,-10,90,30,0,0,1,"));
            Files.writeString(cache.resolve("stats_player_week_" + season + ".csv"), "season,week,season_type,team,"
                    + "player_display_name,position,position_group,fumble_recovery_tds,fumble_recovery_opp,fg_att,pat_att,"
                    + "pat_made,fg_made_list,fg_blocked_list," + kicks + "\n"
                    + season + ",1,REG,B,A Tackle,T,OL,1,0,0,0,0,,," + ",".repeat(11) + "\n"
                    + season + ",1,REG,A,A Punter,P,SPEC,0,0,0,2,2,,," + ",".repeat(11) + "\n"
                    + season + ",1,REG,B,Eddy Piñeiro,K,SPEC,0,0,1,1,1,45,," + "0,0,0,1,0,0,0,0,0,0,0,0\n");
        }
        StreamerData graded = StreamerData.load(cache, 2015, false);
        StreamerData fixed = StreamerData.load(cache, 2015, true);

        // B scored 17: 6 by its defense and, until the fix, 6 more by its own tackle.
        assertThat(graded.defenses(16).getFirst().line()[StreamerStat.POINTS_ALLOWED.ordinal()]).isEqualTo(5);
        assertThat(fixed.defenses(16).getFirst().line()[StreamerStat.POINTS_ALLOWED.ordinal()]).isEqualTo(11);
        assertThat(graded.kickers(16)).extracting(Row::name).containsExactly("apunter", "eddypieiro");
        assertThat(fixed.kickers(16)).extracting(Row::name).containsExactly("eddypineiro");
        assertThat(graded.kickers(16).getLast().inputs()[3]).isZero();
        assertThat(fixed.kickers(16).getLast().inputs()[3]).isNaN();
    }

    @Test
    void aFitWrittenAsRawWeightsSaysTheSame() {
        Ridge ridge = Ridge.fit(new double[][] {{1, 40}, {2, 10}, {4, 30}, {7, 20}}, new double[] {3, 5, 4, 9}, .1);
        double[] x = {3, 25};
        assertThat(new com.fantasykai.streamers.StreamerModel.Fit(ridge.rawStart(), ridge.rawWeights()).at(x))
                .isEqualTo(ridge.predict(x), org.assertj.core.data.Offset.offset(1e-9));
    }

    private static Row row(Slot slot, String name, double projected, double scored) {
        return new Row(slot, name, new double[] {projected}, new double[] {scored});
    }
}
