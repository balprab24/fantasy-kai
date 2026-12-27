package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.leagues.EspnScoringMapper.Item;
import com.fantasykai.scoring.Bonus;
import com.fantasykai.scoring.RulesetValidator;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.scoring.StreamerRules;
import com.fantasykai.scoring.StreamerStat;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class EspnScoringMapperTests {

    private static final int DST = 16;

    private final EspnScoringMapper mapper = new EspnScoringMapper(new RulesetValidator());

    private static Item item(int stat, double points) {
        return new Item(stat, points, Map.of());
    }

    private static Item defense(int stat, double points) {
        return new Item(stat, 0, Map.of(DST, points));
    }

    private LeagueScoring map(Item... items) {
        return mapper.map(false, List.of(items));
    }

    /** ESPN's own settings for a new PPR league. */
    private static List<Item> defaults() {
        List<Item> items = new ArrayList<>();
        for (JsonNode item : EspnFixtures.file("leaguedefaults.json").path("settings").path("scoringSettings").path("scoringItems")) {
            Map<Integer, Double> overrides = new TreeMap<>();
            item.path("pointsOverrides").properties().forEach(e -> overrides.put(Integer.valueOf(e.getKey()), e.getValue().asDouble()));
            items.add(new Item(item.path("statId").asInt(), item.path("points").asDouble(), overrides));
        }
        return items;
    }

    /** Everything a scoring came to, in one line: "rec=1 TE.rec=1.5 rush_yd>=100=3 sack=1 espn_63=6". */
    private static String said(LeagueScoring scoring) {
        TreeSet<String> said = new TreeSet<>();
        if (scoring.ruleset() != null) {
            scoring.ruleset().base().forEach((stat, rate) -> said.add(stat.json() + "=" + number(rate)));
            scoring.ruleset().positionOverrides().forEach((position, rates) -> rates.forEach(
                    (stat, rate) -> said.add(position + "." + stat.json() + "=" + number(rate))));
            for (Bonus bonus : scoring.ruleset().bonuses()) {
                said.add(bonus.stat().json() + ">=" + bonus.gte() + "=" + number(bonus.points()));
            }
        }
        scoring.unmodeled().forEach((key, points) -> said.add(key + "=" + number(points)));
        return String.join(" ", said);
    }

    private static String number(double value) {
        return value == Math.rint(value) ? String.valueOf((long) value) : String.valueOf(value);
    }

    /**
     * What each of ESPN's numbers comes to when a league pays 3 points for it and nothing else. The numbers that are
     * not here must be reported and must score nothing.
     */
    private static final Map<Integer, String> SCORED = """
            3 pass_yd=3
            4 pass_td=3
            5 pass_yd=0.6
            6 pass_yd=0.3
            7 pass_yd=0.15
            8 pass_yd=0.12
            9 pass_yd=0.06
            10 pass_yd=0.03
            17 pass_yd>=300=3 pass_yd>=400=-3
            18 pass_yd>=400=3
            19 pass_2pt=3
            20 pass_int=3
            24 rush_yd=3
            25 rush_td=3
            26 rush_2pt=3
            27 rush_yd=0.6
            28 rush_yd=0.3
            29 rush_yd=0.15
            30 rush_yd=0.12
            31 rush_yd=0.06
            32 rush_yd=0.03
            37 rush_yd>=100=3 rush_yd>=200=-3
            38 rush_yd>=200=3
            41 rec=3
            42 rec_yd=3
            43 rec_td=3
            44 rec_2pt=3
            47 rec_yd=0.6
            48 rec_yd=0.3
            49 rec_yd=0.15
            50 rec_yd=0.12
            51 rec_yd=0.06
            52 rec_yd=0.03
            53 rec=3
            56 rec_yd>=100=3 rec_yd>=200=-3
            57 rec_yd>=200=3
            72 fum_lost=3
            73 fum_lost=3 pass_int=3
            74 fgm_50p=3
            75 fgm_50p=3 fgmiss_50p=3
            76 fgmiss_50p=3
            77 fgm_40_49=3
            78 fgm_40_49=3 fgmiss_40_49=3
            79 fgmiss_40_49=3
            80 fgm_0_19=3 fgm_20_29=3 fgm_30_39=3
            81 fgm_0_19=3 fgm_20_29=3 fgm_30_39=3 fgmiss_0_19=3 fgmiss_20_29=3 fgmiss_30_39=3
            82 fgmiss_0_19=3 fgmiss_20_29=3 fgmiss_30_39=3
            83 fgm=3
            84 fgm=3 fgmiss=3
            85 fgmiss=3
            86 xpm=3
            87 xpm=3 xpmiss=3
            88 xpmiss=3
            89 pts_allow_0=3
            90 pts_allow_1_6=3
            91 pts_allow_7_13=3
            92 pts_allow_14_17=3
            94 def_td=3 espn_94=3
            95 espn_95=3 int=3
            96 espn_96=3 fum_rec=3
            97 blk_kick=3 espn_97=3
            98 espn_98=3 safe=3
            99 espn_99=3 sack=3
            100 espn_100=3 sack=6
            105 def_st_td=3 def_td=3 ret_td=3
            106 espn_106=3 ff=3
            120 pts_allow=3
            121 pts_allow_18_21=3
            122 pts_allow_22_27=3
            123 pts_allow_28_34=3
            124 pts_allow_35_45=3
            125 pts_allow_46p=3
            127 yds_allow=3
            128 yds_allow_0_100=3
            129 yds_allow_100_199=3
            130 yds_allow_200_299=3
            131 yds_allow_300_349=3
            132 yds_allow_350_399=3
            133 yds_allow_400_449=3
            134 yds_allow_450_499=3
            135 yds_allow_500_549=3
            136 yds_allow_550p=3
            187 pts_allow=3
            188 pts_allow_0=3
            189 pts_allow_1_6=3
            190 pts_allow_7_13=3
            191 pts_allow_14_17=3
            192 pts_allow_18_21=3
            193 pts_allow_22_27=3
            194 pts_allow_28_34=3
            195 pts_allow_35_45=3
            196 pts_allow_46p=3
            198 fgm_50_59=3
            199 fgm_50_59=3 fgmiss_50_59=3
            200 fgmiss_50_59=3
            201 fgm_60p=3
            202 fgm_60p=3 fgmiss_60p=3
            203 fgmiss_60p=3
            214 fgm_yds=3
            217 fgm_yds=0.6
            218 fgm_yds=0.3
            219 fgm_yds=0.15
            220 fgm_yds=0.12
            221 fgm_yds=0.06
            222 fgm_yds=0.03
            """.lines().map(line -> line.split(" ", 2)).collect(Collectors.toMap(r -> Integer.valueOf(r[0]), r -> r[1]));

    @Test
    void everyScoringItemIsScoredAsItsNumberSaysOrReported() {
        for (int stat = 0; stat <= 260; stat++) {
            // Beside a rate of 1 for something else: a ruleset with a bonus and no rate is refused.
            LeagueScoring scoring = stat == 4 ? map(item(stat, 3)) : map(item(stat, 3), item(4, 1));

            assertThat(said(scoring).replaceFirst(" ?pass_td=1", "").strip()).as("ESPN's %d, %s", stat, EspnStats.label(stat))
                    .isEqualTo(SCORED.getOrDefault(stat, "espn_" + stat + "=3"));
        }
    }

    /**
     * The community clients call 62 any 2-point conversion. ESPN's own lines for players with one never had it, so a
     * league that pays it is told, and one conversion is not paid twice.
     */
    @Test
    void theNumberForAnyConversionIsReportedAndNotGuessed() {
        assertThat(said(map(item(19, 2), item(26, 2), item(44, 2), item(62, 2))))
                .isEqualTo("espn_62=2 pass_2pt=2 rec_2pt=2 rush_2pt=2");
    }

    /** Every setting we claim to have read is one the kicking and defense rules read, and nothing they read is reported. */
    @Test
    void whatIsKeptForKickersAndDefensesIsWhatTheirRulesRead() {
        for (int stat : SCORED.keySet()) {
            map(item(stat, 3)).unmodeled().keySet().stream().filter(key -> !key.startsWith("espn_"))
                    .forEach(key -> assertThat(StreamerRules.readsEspn(key)).as("%d's %s", stat, key).isTrue());
        }
        assertThat(StreamerRules.readsEspn("espn_99")).isFalse();
    }

    @Test
    void everyNumberEspnUsesHasWordsAndANewOneKeepsItsNumber() {
        for (int stat = 0; stat <= 234; stat++) {
            assertThat(EspnStats.label(stat)).as("%d", stat).doesNotContain("ESPN");
        }
        assertThat(EspnStats.label(235)).isEqualTo("ESPN scoring item 235");
    }

    /** A new ESPN league, checked against the points ESPN itself lists for one. */
    @Test
    void espnsOwnDefaultsAreScored() {
        LeagueScoring scoring = mapper.map(false, defaults());

        assertThat(scoring.error()).isNull();
        assertThat(scoring.ruleset().base()).isEqualTo(Map.ofEntries(
                Map.entry(StatKey.PASS_YD, 0.04), Map.entry(StatKey.PASS_TD, 4.0), Map.entry(StatKey.PASS_INT, -2.0),
                Map.entry(StatKey.PASS_2PT, 2.0), Map.entry(StatKey.RUSH_YD, 0.1), Map.entry(StatKey.RUSH_TD, 6.0),
                Map.entry(StatKey.RUSH_2PT, 2.0), Map.entry(StatKey.REC, 1.0), Map.entry(StatKey.REC_YD, 0.1),
                Map.entry(StatKey.REC_TD, 6.0), Map.entry(StatKey.REC_2PT, 2.0), Map.entry(StatKey.FUM_LOST, -2.0),
                Map.entry(StatKey.RET_TD, 6.0)));
        assertThat(scoring.ruleset().positionOverrides()).isEmpty();
        assertThat(scoring.ruleset().bonuses()).isEmpty();
        assertThat(scoring.unmodeled().keySet().stream().filter(key -> key.startsWith("espn_")))
                .as("a player's own fumble or interception taken back, 2-point returns, 1-point safeties")
                .containsExactlyInAnyOrder("espn_63", "espn_103", "espn_104", "espn_206", "espn_206_DST", "espn_209",
                        "espn_209_DST");
        assertThat(scoring.approximations()).singleElement().asString().contains("return touchdowns", "6 points");
    }

    /** The defaults, all the way to points. ESPN pays 5, 4, 3, 1, 0, 0, -1, -3 and -5 from no points allowed to 46. */
    @Test
    void aDefaultDefenseAndKickerScoreAsEspnPaysThem() {
        StreamerRules rules = StreamerRules.fromEspn(mapper.map(false, defaults()).unmodeled());
        double[] line = new double[StreamerStat.COUNT];
        line[StreamerStat.POINTS_ALLOWED.ordinal()] = 17;
        line[StreamerStat.YARDS_ALLOWED.ordinal()] = 299;
        line[StreamerStat.SACKS.ordinal()] = 3;
        line[StreamerStat.INTERCEPTIONS.ordinal()] = 1;
        line[StreamerStat.FUMBLES_RECOVERED.ordinal()] = 1;
        line[StreamerStat.DEFENSE_TD.ordinal()] = 1;
        line[StreamerStat.RETURN_TD.ordinal()] = 1;
        line[StreamerStat.SAFETIES.ordinal()] = 1;
        line[StreamerStat.BLOCKED_KICKS.ordinal()] = 1;
        assertThat(rules.defense(line).total()).isEqualTo(1 + 2 + 3 + 2 + 2 + 6 + 6 + 2 + 2);

        double[] kicks = new double[StreamerStat.COUNT];
        kicks[StreamerStat.FG_MADE_30_39.ordinal()] = 1;
        kicks[StreamerStat.FG_MADE_40_49.ordinal()] = 1;
        kicks[StreamerStat.FG_MADE_50_59.ordinal()] = 1;
        kicks[StreamerStat.FG_MADE_60_PLUS.ordinal()] = 1;
        kicks[StreamerStat.FG_MISSED_50_59.ordinal()] = 1;
        kicks[StreamerStat.PAT_MADE.ordinal()] = 2;
        assertThat(rules.kicker(kicks).total()).isEqualTo(3 + 4 + 5 + 6 - 1 + 2);
    }

    /** ESPN's positions are not its lineup slots. As slots, 4 is a receiver, and this premium would be on the wrong men. */
    @Test
    void aPositionsOwnPriceIsKeyedByPositionNotByLineupSlot() {
        LeagueScoring scoring = map(new Item(53, 1, Map.of(4, 1.5, 3, 0.5)), new Item(4, 4, Map.of(1, 6.0)));

        assertThat(scoring.ruleset().positionOverrides()).isEqualTo(Map.of("TE", Map.of(StatKey.REC, 1.5),
                "WR", Map.of(StatKey.REC, 0.5), "QB", Map.of(StatKey.PASS_TD, 6.0)));
        assertThat(scoring.ruleset().base()).containsEntry(StatKey.REC, 1.0);
        assertThat(scoring.unmodeled()).isEmpty();
    }

    /** Paid only by position, with nothing for everybody: the base says 0 and does not go missing. */
    @Test
    void aStatOnlyOnePositionIsPaidForIsZeroForTheRest() {
        assertThat(said(map(new Item(53, 0, Map.of(4, 0.5))))).isEqualTo("TE.rec=0.5 rec=0");
    }

    @Test
    void aPriceForAPositionWeDoNotRankIsReported() {
        assertThat(map(new Item(4, 4, Map.of(7, 9.0))).unmodeled()).isEqualTo(Map.of("espn_4_P", 9.0));
        assertThat(map(new Item(4, 4, Map.of(7, 4.0))).unmodeled()).as("the same price is no news").isEmpty();
        assertThat(map(new Item(4, 4, Map.of(99, 9.0))).unmodeled()).isEqualTo(Map.of("espn_4_99", 9.0));
        assertThat(map(item(3, 1), new Item(77, 4, Map.of(5, 3.0))).unmodeled())
                .as("a kicker's own price, and one nobody we rank is paid").isEqualTo(Map.of("fgm_40_49", 3.0, "espn_77", 4.0));
    }

    @Test
    void aRangeOfYardsIsTwoThresholdsThatAddUp() {
        LeagueScoring scoring = map(item(3, 0.04), item(17, 3), item(18, 5), item(56, 2), item(57, 2));

        assertThat(scoring.ruleset().bonuses()).containsExactly(new Bonus(StatKey.PASS_YD, 300, 3),
                new Bonus(StatKey.PASS_YD, 400, 2), new Bonus(StatKey.REC_YD, 100, 2));
        assertThat(scoring.unmodeled()).isEmpty();
    }

    /** A bonus of 25 is past what a ruleset takes. The rest of the league still scores, and this is said. */
    @Test
    void aRangeWeCannotScoreIsReportedWhole() {
        LeagueScoring large = map(item(3, 0.04), item(17, -10), item(18, 15));
        assertThat(large.ruleset().bonuses()).isEmpty();
        assertThat(large.unmodeled()).isEqualTo(Map.of("espn_17", -10.0, "espn_18", 15.0));

        LeagueScoring byPosition = map(item(3, 0.04), new Item(37, 3, Map.of(1, 6.0)));
        assertThat(byPosition.ruleset().bonuses()).isEmpty();
        assertThat(byPosition.unmodeled()).isEqualTo(Map.of("espn_37", 3.0, "espn_37_QB", 6.0));
    }

    @Test
    void everySoManyYardsSaysItIsClose() {
        LeagueScoring scoring = map(item(8, 1), item(28, 1), item(218, 1));

        assertThat(said(scoring)).isEqualTo("fgm_yds=0.1 pass_yd=0.04 rush_yd=0.1");
        assertThat(scoring.approximations()).hasSize(3).allMatch(note -> note.contains("yard by yard"));
        assertThat(scoring.approximations().getFirst()).startsWith("Points for every");
    }

    @Test
    void touchdownsThatShareAStatAreScoredOnlyAtOnePrice() {
        assertThat(said(map(defense(103, 6), defense(104, 6)))).isEqualTo("def_td=6");
        assertThat(said(map(defense(103, 6), defense(104, 4)))).isEqualTo("espn_103_DST=6 espn_104_DST=4");
        assertThat(said(map(defense(103, 6)))).as("the other one pays nothing").isEqualTo("espn_103_DST=6");
        assertThat(said(map(defense(101, 6), defense(102, 6), defense(93, 6)))).isEqualTo("def_st_td=6");
        assertThat(said(map(defense(101, 6), defense(102, 6), defense(93, 2)))).isEqualTo("def_st_td=6 espn_93_DST=2");
        assertThat(said(map(defense(101, 6), defense(102, 3)))).isEqualTo("espn_101_DST=6 espn_102_DST=3");

        assertThat(said(map(item(101, 6), item(102, 6)))).isEqualTo("def_st_td=6 ret_td=6");
        assertThat(said(map(item(101, 6), item(102, 4)))).isEqualTo("espn_101=6 espn_102=4");
        assertThat(said(map(new Item(101, 6, Map.of(3, 8.0)), item(102, 6))))
                .as("one receiver's price apart is apart").isEqualTo("def_st_td=6 espn_101=6 espn_101_WR=8 espn_102=6");
    }

    /** A second number for the same thing adds to the first, as each of a league's items does on ESPN. */
    @Test
    void twoItemsForOneThingAddUp() {
        assertThat(said(map(item(3, 0.04), item(8, 1)))).isEqualTo("pass_yd=0.08");
        assertThat(said(map(item(74, 5), item(201, 1)))).isEqualTo("fgm_50p=5 fgm_60p=1");
        assertThat(said(map(defense(89, 5), defense(188, 5)))).isEqualTo("pts_allow_0=10");
    }

    /** RulesetValidator: rejections are loud. The league still gets told why. */
    @Test
    void scoringOutsideTheValidatorsBoundsIsRefusedNotClamped() {
        LeagueScoring scoring = map(item(4, 50), item(15, 2));

        assertThat(scoring.ruleset()).isNull();
        assertThat(scoring.error()).contains("pass_td", "50");
        assertThat(scoring.unmodeled()).as("still reported").containsKey("espn_15");
    }

    @Test
    void aLeagueThatCountsCategoriesHasNoRulesetAndSaysSo() {
        LeagueScoring scoring = mapper.map(true, List.of(item(3, 1), defense(99, 1)));

        assertThat(scoring.ruleset()).isNull();
        assertThat(scoring.error()).contains("category");
        assertThat(said(scoring)).isEqualTo("espn_3=1 espn_99_DST=1");
    }

    /** In a league with a linebacker slot a tackle is a defender's. Without one it is a setting of the defense's. */
    @Test
    void whatIsReportedIsGroupedForTheMember() {
        Map<String, Double> scoring = map(item(15, 2), item(108, 1), item(215, 1), defense(206, 2), item(156, 1)).unmodeled();

        assertThat(Unmodeled.describe(scoring, Map.of("LB", 1))).extracting(Unmodeled.Item::key, i -> i.group().name(), Unmodeled.Item::label)
                .containsExactlyInAnyOrder(
                        org.assertj.core.groups.Tuple.tuple("espn_15", "OFFENSE", "Passing touchdowns of 40+ yards"),
                        org.assertj.core.groups.Tuple.tuple("espn_108", "DEFENSIVE_PLAYERS", "Solo tackles"),
                        org.assertj.core.groups.Tuple.tuple("espn_156", "OFFENSE", "Team losses"),
                        org.assertj.core.groups.Tuple.tuple("espn_206_DST", "TEAM_DEFENSE", "2-point returns (D/ST)"),
                        org.assertj.core.groups.Tuple.tuple("espn_215", "KICKING", "Yards of field goals missed"),
                        org.assertj.core.groups.Tuple.tuple("LB", "ROSTER", "1 × LB lineup slot"));
        assertThat(Unmodeled.describe(Map.of("espn_108", 1.0), Map.of()).getFirst().group())
                .isEqualTo(Unmodeled.Group.TEAM_DEFENSE);
    }
}
