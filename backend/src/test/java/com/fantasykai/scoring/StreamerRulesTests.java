package com.fantasykai.scoring;

import static com.fantasykai.scoring.StreamerStat.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;

class StreamerRulesTests {

    private static final double[] NO_MISS = {0};

    private static double[] line(Map<StreamerStat, Double> stats) {
        double[] line = new double[StreamerStat.COUNT];
        stats.forEach((stat, value) -> line[stat.ordinal()] = value);
        return line;
    }

    /** Minnesota in week 1 of 2025, whose line and points Sleeper publishes: 18 allowed, 5 without the 14-20 point. */
    @Test
    void aPlayedDefenseScoresAsSleeperDoes() {
        double[] line = line(Map.of(SACKS, 2.0, FUMBLES_FORCED, 1.0, FUMBLES_RECOVERED, 1.0, POINTS_ALLOWED, 18.0));
        assertThat(StreamerRules.SLEEPER_DEFAULT.defense(line).total()).isEqualTo(6);
    }

    @Test
    void everyTierEdgeFallsOnTheRightSide() {
        double[][] edges = {{0, 10}, {1, 7}, {6, 7}, {7, 4}, {13, 4}, {14, 1}, {20, 1}, {21, 0}, {27, 0}, {28, -1},
            {34, -1}, {35, -4}, {70, -4}};
        for (double[] edge : edges) {
            assertThat(StreamerRules.SLEEPER_DEFAULT.defense(line(Map.of(POINTS_ALLOWED, edge[0]))).total())
                    .as("%s allowed", edge[0]).isEqualTo(edge[1]);
        }
    }

    /** 13.5 projected, a point either way: half the time 13 or fewer, half the time more. */
    @Test
    void aProjectedDefenseIsAveragedOverTheSpread() {
        double[] line = line(Map.of(POINTS_ALLOWED, 13.5));
        assertThat(StreamerRules.SLEEPER_DEFAULT.defense(line, new double[] {-1, 1}, NO_MISS).total()).isEqualTo(2.5);
        assertThat(StreamerRules.SLEEPER_DEFAULT.defense(line, new double[] {-40}, NO_MISS).total()).isEqualTo(10);
    }

    @Test
    void anotherLeaguesTablesAreUsed() {
        StreamerRules rules = StreamerRules.fromSleeper(Map.of("yds_allow_200_299", 3.0, "pts_allow", -0.5, "fgm", 1.0,
                "fgm_50p", 4.0, "fgm_60p", 2.0, "fgm_yds", 0.1, "fgmiss_30_39", -2.0));
        assertThat(rules.defense(line(Map.of(YARDS_ALLOWED, 250.0, POINTS_ALLOWED, 10.0))).total()).isEqualTo(-2);
        assertThat(rules.kicker(line(Map.of(FG_MADE_60_PLUS, 1.0, FG_YARDS, 61.0, FG_MISSED_30_39, 1.0))).total())
                .isEqualTo(1 + 4 + 2 + 6.1 - 2, org.assertj.core.data.Offset.offset(1e-9));
    }
}
