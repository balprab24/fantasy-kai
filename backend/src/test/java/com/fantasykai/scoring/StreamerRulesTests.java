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

    /** Every number either side of every edge of ESPN's table, each row paying something of its own. */
    @Test
    void everyEspnPointsAllowedEdgeFallsOnTheRightSide() {
        StreamerRules rules = StreamerRules.fromEspn(Map.of("pts_allow_0", 9.0, "pts_allow_1_6", 8.0, "pts_allow_7_13", 7.0,
                "pts_allow_14_17", 6.0, "pts_allow_18_21", 5.0, "pts_allow_22_27", 4.0, "pts_allow_28_34", 3.0,
                "pts_allow_35_45", 2.0, "pts_allow_46p", 1.0));
        double[][] edges = {{0, 9}, {1, 8}, {6, 8}, {7, 7}, {13, 7}, {14, 6}, {17, 6}, {18, 5}, {21, 5}, {22, 4}, {27, 4},
            {28, 3}, {34, 3}, {35, 2}, {45, 2}, {46, 1}, {99, 1}};
        for (double[] edge : edges) {
            assertThat(rules.defense(line(Map.of(POINTS_ALLOWED, edge[0]))).total()).as("%s allowed", edge[0]).isEqualTo(edge[1]);
        }
    }

    /** The yards table is Sleeper's, row for row. */
    @Test
    void everyEspnYardsAllowedEdgeFallsOnTheRightSide() {
        StreamerRules rules = StreamerRules.fromEspn(Map.of("yds_allow_0_100", 9.0, "yds_allow_100_199", 8.0,
                "yds_allow_200_299", 7.0, "yds_allow_300_349", 6.0, "yds_allow_350_399", 5.0, "yds_allow_400_449", 4.0,
                "yds_allow_450_499", 3.0, "yds_allow_500_549", 2.0, "yds_allow_550p", 1.0));
        double[][] edges = {{0, 9}, {99, 9}, {100, 8}, {199, 8}, {200, 7}, {299, 7}, {300, 6}, {349, 6}, {350, 5}, {399, 5},
            {400, 4}, {449, 4}, {450, 3}, {499, 3}, {500, 2}, {549, 2}, {550, 1}, {700, 1}};
        for (double[] edge : edges) {
            assertThat(rules.defense(line(Map.of(YARDS_ALLOWED, edge[0]))).total()).as("%s yards", edge[0]).isEqualTo(edge[1]);
        }
    }

    /** One platform's rows mean nothing to the other, so a league read with the wrong table would score 0 and not guess. */
    @Test
    void aRowOnlyOnePlatformHasIsReadByThatOneAlone() {
        for (String espn : new String[] {"pts_allow_14_17", "pts_allow_18_21", "pts_allow_22_27", "pts_allow_35_45", "pts_allow_46p"}) {
            assertThat(StreamerRules.reads(espn)).as(espn).isFalse();
            assertThat(StreamerRules.readsEspn(espn)).as(espn).isTrue();
            assertThat(StreamerRules.fromSleeper(Map.of(espn, 5.0)).scoresDefenses()).as(espn).isFalse();
        }
        for (String sleeper : new String[] {"pts_allow_14_20", "pts_allow_21_27", "pts_allow_35p"}) {
            assertThat(StreamerRules.reads(sleeper)).as(sleeper).isTrue();
            assertThat(StreamerRules.readsEspn(sleeper)).as(sleeper).isFalse();
            assertThat(StreamerRules.fromEspn(Map.of(sleeper, 5.0)).scoresDefenses()).as(sleeper).isFalse();
        }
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
