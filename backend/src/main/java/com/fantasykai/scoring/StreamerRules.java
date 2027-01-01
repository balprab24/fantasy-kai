package com.fantasykai.scoring;

import static com.fantasykai.scoring.StreamerStat.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * How one league scores kickers and team defenses: a rate for each {@link StreamerStat}, and a table each for
 * points and yards allowed. Read from Sleeper's setting names, which every stored league already keeps. An ESPN
 * league is stored under the same names; only its points-allowed table has other rows.
 *
 * @param rates by {@link StreamerStat#ordinal()}
 */
public record StreamerRules(double[] rates, List<Tier> pointsAllowed, List<Tier> yardsAllowed) {

    /** {@code points} for allowing at most {@code upTo}, and more than the tier before it. */
    public record Tier(int upTo, double points) {}

    /** Each setting that pays a rate, and what it pays for. Two on one stat add up, as they do on Sleeper. */
    private static final Map<String, List<StreamerStat>> RATES = new LinkedHashMap<>();
    /** Each setting that is a row of a table, and the most it covers. Lowest first. */
    private static final Map<String, Integer> POINTS_TIERS = new LinkedHashMap<>();
    /** ESPN's: the two platforms agree up to 13 points and from 28 to 34, and nowhere else. */
    private static final Map<String, Integer> ESPN_POINTS_TIERS = new LinkedHashMap<>();
    private static final Map<String, Integer> YARDS_TIERS = new LinkedHashMap<>();

    static {
        String[] distances = {"0_19", "20_29", "30_39", "40_49", "50_59", "60p"};
        RATES.put("fgm", List.of(values()).subList(0, DISTANCES));
        RATES.put("fgmiss", List.of(values()).subList(DISTANCES, 2 * DISTANCES));
        for (int d = 0; d < DISTANCES; d++) {
            RATES.put("fgm_" + distances[d], List.of(madeFrom(d)));
            RATES.put("fgmiss_" + distances[d], List.of(missedFrom(d)));
        }
        RATES.put("fgm_50p", List.of(FG_MADE_50_59, FG_MADE_60_PLUS));
        RATES.put("fgmiss_50p", List.of(FG_MISSED_50_59, FG_MISSED_60_PLUS));
        RATES.put("fgm_yds", List.of(FG_YARDS));
        RATES.put("fgm_yds_over_30", List.of(FG_YARDS_OVER_30));
        RATES.put("xpm", List.of(PAT_MADE));
        RATES.put("xpmiss", List.of(PAT_MISSED));
        RATES.put("sack", List.of(SACKS));
        RATES.put("int", List.of(INTERCEPTIONS));
        RATES.put("fum_rec", List.of(FUMBLES_RECOVERED));
        RATES.put("ff", List.of(FUMBLES_FORCED));
        RATES.put("def_td", List.of(DEFENSE_TD));
        RATES.put("def_st_td", List.of(RETURN_TD));
        RATES.put("safe", List.of(SAFETIES));
        RATES.put("blk_kick", List.of(BLOCKED_KICKS));
        RATES.put("pts_allow", List.of(POINTS_ALLOWED));
        RATES.put("yds_allow", List.of(YARDS_ALLOWED));

        POINTS_TIERS.put("pts_allow_0", 0);
        POINTS_TIERS.put("pts_allow_1_6", 6);
        POINTS_TIERS.put("pts_allow_7_13", 13);
        POINTS_TIERS.put("pts_allow_14_20", 20);
        POINTS_TIERS.put("pts_allow_21_27", 27);
        POINTS_TIERS.put("pts_allow_28_34", 34);
        POINTS_TIERS.put("pts_allow_35p", Integer.MAX_VALUE);

        ESPN_POINTS_TIERS.put("pts_allow_0", 0);
        ESPN_POINTS_TIERS.put("pts_allow_1_6", 6);
        ESPN_POINTS_TIERS.put("pts_allow_7_13", 13);
        ESPN_POINTS_TIERS.put("pts_allow_14_17", 17);
        ESPN_POINTS_TIERS.put("pts_allow_18_21", 21);
        ESPN_POINTS_TIERS.put("pts_allow_22_27", 27);
        ESPN_POINTS_TIERS.put("pts_allow_28_34", 34);
        ESPN_POINTS_TIERS.put("pts_allow_35_45", 45);
        ESPN_POINTS_TIERS.put("pts_allow_46p", Integer.MAX_VALUE);

        YARDS_TIERS.put("yds_allow_0_100", 99);
        YARDS_TIERS.put("yds_allow_100_199", 199);
        YARDS_TIERS.put("yds_allow_200_299", 299);
        YARDS_TIERS.put("yds_allow_300_349", 349);
        YARDS_TIERS.put("yds_allow_350_399", 399);
        YARDS_TIERS.put("yds_allow_400_449", 449);
        YARDS_TIERS.put("yds_allow_450_499", 499);
        YARDS_TIERS.put("yds_allow_500_549", 549);
        YARDS_TIERS.put("yds_allow_550p", Integer.MAX_VALUE);
    }

    /** What a new Sleeper league scores. The kicking half matched Sleeper's own points on 459 of 459 lines. */
    public static final StreamerRules SLEEPER_DEFAULT = fromSleeper(Map.ofEntries(
            Map.entry("fgm_0_19", 3.0), Map.entry("fgm_20_29", 3.0), Map.entry("fgm_30_39", 3.0),
            Map.entry("fgm_40_49", 4.0), Map.entry("fgm_50p", 5.0), Map.entry("fgmiss", -1.0),
            Map.entry("xpm", 1.0), Map.entry("xpmiss", -1.0),
            Map.entry("sack", 1.0), Map.entry("int", 2.0), Map.entry("fum_rec", 2.0), Map.entry("ff", 1.0),
            Map.entry("def_td", 6.0), Map.entry("def_st_td", 6.0), Map.entry("safe", 2.0), Map.entry("blk_kick", 2.0),
            Map.entry("pts_allow_0", 10.0), Map.entry("pts_allow_1_6", 7.0), Map.entry("pts_allow_7_13", 4.0),
            Map.entry("pts_allow_14_20", 1.0), Map.entry("pts_allow_28_34", -1.0), Map.entry("pts_allow_35p", -4.0)));

    public StreamerRules {
        if (rates.length != StreamerStat.COUNT) {
            throw new IllegalArgumentException("expected " + StreamerStat.COUNT + " rates, got " + rates.length);
        }
        pointsAllowed = List.copyOf(pointsAllowed);
        yardsAllowed = List.copyOf(yardsAllowed);
    }

    /** A setting that is absent is worth 0, as it is on Sleeper. */
    public static StreamerRules fromSleeper(Map<String, Double> settings) {
        return from(settings, POINTS_TIERS);
    }

    /** The same names, and ESPN's points-allowed table. A setting that is absent is worth 0, as it is on ESPN. */
    public static StreamerRules fromEspn(Map<String, Double> settings) {
        return from(settings, ESPN_POINTS_TIERS);
    }

    private static StreamerRules from(Map<String, Double> settings, Map<String, Integer> pointsTiers) {
        double[] rates = new double[COUNT];
        RATES.forEach((key, stats) -> stats.forEach(
                stat -> rates[stat.ordinal()] += settings.getOrDefault(key, 0.0)));
        return new StreamerRules(rates, tiers(settings, pointsTiers), tiers(settings, YARDS_TIERS));
    }

    private static List<Tier> tiers(Map<String, Double> settings, Map<String, Integer> table) {
        return table.entrySet().stream().map(e -> new Tier(e.getValue(), settings.getOrDefault(e.getKey(), 0.0))).toList();
    }

    /** Whether this Sleeper setting is one {@link #fromSleeper} counts. */
    public static boolean reads(String key) {
        return RATES.containsKey(key) || POINTS_TIERS.containsKey(key) || YARDS_TIERS.containsKey(key);
    }

    /** Whether {@link #fromEspn} counts it. */
    public static boolean readsEspn(String key) {
        return RATES.containsKey(key) || ESPN_POINTS_TIERS.containsKey(key) || YARDS_TIERS.containsKey(key);
    }

    /** Whether the league pays a kicker anything at all. */
    public boolean scoresKickers() {
        return anyRate(true);
    }

    public boolean scoresDefenses() {
        return anyRate(false) || pointsAllowed.stream().anyMatch(t -> t.points() != 0)
                || yardsAllowed.stream().anyMatch(t -> t.points() != 0);
    }

    private boolean anyRate(boolean kicking) {
        for (StreamerStat stat : values()) {
            if (stat.kicking() == kicking && rates[stat.ordinal()] != 0) {
                return true;
            }
        }
        return false;
    }

    /** A game, played or projected. Unrounded. */
    public StreamerScore kicker(double[] line) {
        return StreamerScore.of(rated(line, true));
    }

    /** A game that was played: one number of points allowed, one tier. Unrounded. */
    public StreamerScore defense(double[] line) {
        return defense(line, new double[] {0}, new double[] {0});
    }

    /**
     * A projected game. Its points and yards allowed are the middle of a spread, so each table is averaged over
     * {@code projected + miss} for every past miss.
     */
    public StreamerScore defense(double[] line, double[] pointsMisses, double[] yardsMisses) {
        List<StreamerScore.Part> parts = rated(line, false);
        table(parts, pointsAllowed, POINTS_ALLOWED, line, pointsMisses);
        table(parts, yardsAllowed, YARDS_ALLOWED, line, yardsMisses);
        return StreamerScore.of(parts);
    }

    private List<StreamerScore.Part> rated(double[] line, boolean kicking) {
        List<StreamerScore.Part> parts = new ArrayList<>();
        for (StreamerStat stat : values()) {
            double rate = rates[stat.ordinal()];
            if (stat.kicking() == kicking && rate != 0) {
                double value = line[stat.ordinal()];
                parts.add(new StreamerScore.Part(stat.json(), value, rate, value * rate));
            }
        }
        return parts;
    }

    private static void table(List<StreamerScore.Part> parts, List<Tier> tiers, StreamerStat stat, double[] line,
            double[] misses) {
        if (tiers.stream().anyMatch(tier -> tier.points() != 0)) {
            double middle = line[stat.ordinal()];
            parts.add(new StreamerScore.Part(stat.json(), middle, null, expected(tiers, middle, misses)));
        }
    }

    private static double expected(List<Tier> tiers, double middle, double[] misses) {
        double points = 0;
        for (double miss : misses) {
            // Allowed is a whole number and never negative.
            long allowed = Math.max(0, Math.round(middle + miss));
            points += tiers.stream().filter(tier -> allowed <= tier.upTo()).findFirst().orElseThrow().points();
        }
        return points / misses.length;
    }
}
