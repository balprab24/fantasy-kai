package com.fantasykai.projection;

import static com.fantasykai.scoring.StreamerStat.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.projection.StreamerData.Slot;
import com.fantasykai.projection.StreamerPlays.Offense;
import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.streamers.StreamerForm.Kicks;
import java.io.IOException;
import java.io.StringReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.IntStream;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class StreamerFactorsTests {

    private static final String PLAYS = "season,week,season_type,game_id,weather,posteam,down,fixed_drive,fixed_drive_result,"
            + "play_type,yardline_100,ydstogo,qtr,score_differential,qb_dropback,qb_hit,sack,game_seconds_remaining\n";

    private static StreamerPlays plays(String... rows) throws IOException {
        String csv = PLAYS + String.join("\n", IntStream.range(0, rows.length)
                .mapToObj(i -> "2020,1,REG,g,Rain Temp: 30,OAK," + rows[i]).toList());
        try (CSVParser parser = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get()
                .parse(new StringReader(csv))) {
            return StreamerPlays.read(parser);
        }
    }

    /** He started eight games ago and has not played since: one game in eight is no starter. A ninth game back is not read. */
    @Test
    void aStarterIsOneOfTheLastEightGames() {
        java.util.Map<String, Double> with = java.util.Map.of("old", 100.0, "new", 40.0);
        java.util.Map<String, Double> without = java.util.Map.of("new", 60.0);
        List<java.util.Map<String, Double>> games = new java.util.ArrayList<>(java.util.Collections.nCopies(4, without));
        games.addAll(java.util.Collections.nCopies(4, with));
        assertThat(com.fantasykai.streamers.StreamerForm.starters(games)).containsExactlyInAnyOrder("old", "new");
        games.addFirst(without);
        assertThat(com.fantasykai.streamers.StreamerForm.starters(games)).containsExactly("new");
        games.addFirst(java.util.Map.of());
        assertThat(com.fantasykai.streamers.StreamerForm.starters(games)).as("a game with no snaps stored is not eight men missing")
                .containsExactly("new");
        assertThat(com.fantasykai.streamers.StreamerForm.starters(List.<java.util.Map<String, Double>>of())).isEmpty();
    }

    private static Offense offense(StreamerPlays plays) {
        assertThat(plays.offenses).containsOnlyKeys(new Slot(2020, 1, "LV"));
        return plays.offenses.values().iterator().next();
    }

    @Test
    void aFourthDownCountsInRange_andNotWhenAPenaltyWipedItOut() throws IOException {
        Offense offense = offense(plays(
                "4,1,Touchdown,run,37,1,1,0,0,0,0,3000", "4,2,Field goal,field_goal,37,1,2,0,0,0,0,2000",
                "4,3,Punt,punt,38,1,1,0,0,0,0,1900", "4,4,Turnover on downs,no_play,20,1,1,0,1,0,0,1800",
                "4,5,Turnover on downs,pass,3,7,4,-4,1,0,0,300"));
        assertThat(offense.fourths).hasSize(2);
        assertThat(offense.fourths.get("1 far early")).containsExactly(2, 1);
        assertThat(offense.fourths.get("6+ near chasing")).containsExactly(1, 1);
        // Drive 3 never reached the 37. Of the others, drive 1 scored.
        assertThat(offense.reached).isEqualTo(4);
        assertThat(offense.stalled).isEqualTo(3);
    }

    /** A sack nobody marked as a hit is still pressure, and a hit and a sack on one play are one. */
    @Test
    void pressureIsAHitOrASack() throws IOException {
        Offense offense = offense(plays("1,1,Punt,pass,60,10,1,0,1,1,1,3000", "2,1,Punt,pass,60,10,1,0,1,0,1,2970",
                "3,1,Punt,pass,60,10,1,0,1,0,0,2930", "1,2,Punt,run,60,10,1,0,0,1,0,2000",
                "1,2,Punt,no_play,60,10,1,0,1,1,0,1990"));
        assertThat(offense.counts.dropbacks()).isEqualTo(3);
        assertThat(offense.counts.pressured()).isEqualTo(2);
    }

    /** Only two snaps in a row, of one drive, close and before the fourth quarter. */
    @Test
    void paceIsTheClockBetweenSnaps() throws IOException {
        Offense offense = offense(plays("1,1,Punt,run,60,10,1,0,0,0,0,3000", "2,1,Punt,run,60,10,1,0,0,0,0,2970",
                "3,1,Punt,no_play,60,10,1,0,0,0,0,2960", "3,1,Punt,run,60,10,1,0,0,0,0,2950",
                "1,2,Punt,run,60,10,1,9,0,0,0,2000", "2,2,Punt,run,60,10,1,9,0,0,0,1970",
                "1,3,Punt,run,60,10,4,0,0,0,0,900", "2,3,Punt,run,60,10,4,0,0,0,0,870"));
        assertThat(offense.counts.gaps()).isEqualTo(1);
        assertThat(offense.counts.seconds()).isEqualTo(30);
    }

    /** The league went for it on 2 of 4. Last season still counts, and the one before it does not. */
    @Test
    void goingForItIsAgainstTheLeagueInTheSameSituation() {
        StreamerPlays.League league = new StreamerPlays.League();
        league.add(2018, List.of(fourths(100, 0)));
        league.add(2019, List.of(fourths(1, 1)));
        league.add(2020, List.of(fourths(2, 1), fourths(1, 0)));
        assertThat(league.above(fourths(2, 2))).isEqualTo(1, within(1e-12));
        assertThat(league.above(fourths(2, 0))).isEqualTo(-1, within(1e-12));
    }

    private static Offense fourths(int all, int went) {
        Offense offense = new Offense();
        offense.fourths.put("1 far early", new int[] {all, went});
        return offense;
    }

    /** Two kickers, each 1 of 2, one of them from 55: the league makes 1 of 1 from 25 and 1 of 3 from 55. */
    @Test
    void accuracyIsAgainstTheLeagueFromTheSameDistance() {
        StreamerFactors.Kicking kicking = new StreamerFactors.Kicking();
        double[] far = new double[StreamerStat.COUNT];
        far[FG_MADE_50_59.ordinal()] = 1;
        far[FG_MISSED_50_59.ordinal()] = 1;
        double[] near = new double[StreamerStat.COUNT];
        near[FG_MADE_20_29.ordinal()] = 1;
        near[FG_MISSED_50_59.ordinal()] = 1;
        kicking.add(2020, List.of(new Kicks<>("far", true, far), new Kicks<>("near", true, near)));
        assertThat(kicking.of("far")).containsExactly(new double[] {1 / 3.0, 2}, within(1e-12));
        assertThat(kicking.of("near")).containsExactly(new double[] {-1 / 3.0, 2}, within(1e-12));
        assertThat(kicking.of("nobody")).containsExactly(0, 0);
    }

    /** One starter on a reserve list, one Out, one Questionable, one Out who hardly plays, and one who has left. */
    @Test
    void onlyAStarterKnownToBeOutCounts(@TempDir Path cache) throws IOException {
        Files.writeString(cache.resolve("games.csv"), "season,week,game_type\n");
        Files.writeString(cache.resolve("players.csv"), "gsis_id,pfr_id\na,A\nb,B\nc,C\nd,D\ne,E\n");
        String stats = "season,week,season_type,team,position,player_id,attempts\n";
        String snaps = "season,week,game_type,team,pfr_player_id,defense_pct\n";
        Files.writeString(cache.resolve("stats_player_week_2014.csv"), stats);
        Files.writeString(cache.resolve("snap_counts_2014.csv"), snaps);
        Files.writeString(cache.resolve("stats_player_week_2015.csv"), stats + "2015,1,REG,ARI,QB,q1,30\n2015,1,REG,ARI,QB,q2,5\n"
                + "2015,1,REG,ARI,WR,w,40\n");
        Files.writeString(cache.resolve("snap_counts_2015.csv"), snaps + "2015,1,REG,ARI,A,1\n2015,1,REG,ARI,B,.5\n"
                + "2015,1,REG,ARI,C,1\n2015,1,REG,ARI,D,.4\n2015,1,REG,ARI,E,1\n");
        Files.writeString(cache.resolve("roster_weekly_2015.csv"), "game_type,gsis_id,week,team,status\n"
                + "REG,a,2,ARZ,RES\nREG,b,2,ARZ,ACT\nREG,c,2,ARZ,ACT\nREG,d,2,ARZ,ACT\nREG,e,2,DAL,RES\nREG,q1,2,ARZ,ACT\n");
        Files.writeString(cache.resolve("injuries_2015.csv"), "game_type,gsis_id,week,report_status\n"
                + "REG,b,2,Out\nREG,c,2,Questionable\nREG,d,2,Out\nREG,q1,2,Doubtful\n");
        StreamerData data = StreamerData.empty();
        StreamerAbsences absences = StreamerAbsences.load(data, cache, 2015, 2015);
        Slot game = new Slot(2015, 2, "ARI");
        List<Slot> before = List.of(new Slot(2015, 1, "ARI"));
        assertThat(absences.startersOut(game, before)).isEqualTo(2);
        assertThat(absences.quarterbackOut(game, before)).isTrue();
        assertThat(absences.quarterbackOut(new Slot(2015, 3, "ARI"), before)).isFalse();
    }
}
