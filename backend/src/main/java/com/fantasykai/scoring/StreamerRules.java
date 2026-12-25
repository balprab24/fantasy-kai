package com.fantasykai.scoring;

import static com.fantasykai.scoring.StreamerStat.*;

import java.util.List;
import java.util.Map;

/**
 * How one league scores kickers and team defenses: a rate for each {@link StreamerStat}, and a table each for
 * points and yards allowed. Read from Sleeper's setting names, which every stored league already keeps.
 *
 * @param rates by {@link StreamerStat#ordinal()}
 */
public record StreamerRules(double[] rates, List<Tier> pointsAllowed, List<Tier> yardsAllowed) {

    /** {@code points} for allowing at most {@code upTo}, and more than the tier before it. */
    public record Tier(int upTo, double points) {}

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
        double[] rates = new double[COUNT];
        String[] distances = {"0_19", "20_29", "30_39", "40_49", "50_59", "60p"};
        for (int d = 0; d < DISTANCES; d++) {
            boolean fifty = d >= 4;
            rates[madeFrom(d).ordinal()] = of(settings, "fgm") + of(settings, "fgm_" + distances[d])
                    + (fifty ? of(settings, "fgm_50p") : 0);
            rates[missedFrom(d).ordinal()] = of(settings, "fgmiss") + of(settings, "fgmiss_" + distances[d])
                    + (fifty ? of(settings, "fgmiss_50p") : 0);
        }
        rates[FG_YARDS.ordinal()] = of(settings, "fgm_yds");
        rates[FG_YARDS_OVER_30.ordinal()] = of(settings, "fgm_yds_over_30");
        rates[PAT_MADE.ordinal()] = of(settings, "xpm");
        rates[PAT_MISSED.ordinal()] = of(settings, "xpmiss");
        rates[SACKS.ordinal()] = of(settings, "sack");
        rates[INTERCEPTIONS.ordinal()] = of(settings, "int");
        rates[FUMBLES_RECOVERED.ordinal()] = of(settings, "fum_rec");
        rates[FUMBLES_FORCED.ordinal()] = of(settings, "ff");
        rates[DEFENSE_TD.ordinal()] = of(settings, "def_td");
        rates[RETURN_TD.ordinal()] = of(settings, "def_st_td");
        rates[SAFETIES.ordinal()] = of(settings, "safe");
        rates[BLOCKED_KICKS.ordinal()] = of(settings, "blk_kick");
        rates[POINTS_ALLOWED.ordinal()] = of(settings, "pts_allow");
        rates[YARDS_ALLOWED.ordinal()] = of(settings, "yds_allow");
        return new StreamerRules(rates,
                List.of(tier(settings, 0, "pts_allow_0"), tier(settings, 6, "pts_allow_1_6"),
                        tier(settings, 13, "pts_allow_7_13"), tier(settings, 20, "pts_allow_14_20"),
                        tier(settings, 27, "pts_allow_21_27"), tier(settings, 34, "pts_allow_28_34"),
                        tier(settings, Integer.MAX_VALUE, "pts_allow_35p")),
                List.of(tier(settings, 99, "yds_allow_0_100"), tier(settings, 199, "yds_allow_100_199"),
                        tier(settings, 299, "yds_allow_200_299"), tier(settings, 349, "yds_allow_300_349"),
                        tier(settings, 399, "yds_allow_350_399"), tier(settings, 449, "yds_allow_400_449"),
                        tier(settings, 499, "yds_allow_450_499"), tier(settings, 549, "yds_allow_500_549"),
                        tier(settings, Integer.MAX_VALUE, "yds_allow_550p")));
    }

    private static double of(Map<String, Double> settings, String key) {
        return settings.getOrDefault(key, 0.0);
    }

    private static Tier tier(Map<String, Double> settings, int upTo, String key) {
        return new Tier(upTo, of(settings, key));
    }

    /** A game that was played. Unrounded. */
    public double kicker(double[] line) {
        return rated(line, FG_MADE_0_19, PAT_MISSED);
    }

    /** A game that was played: one number of points allowed, one tier. Unrounded. */
    public double defense(double[] line) {
        return defense(line, new double[] {0}, new double[] {0});
    }

    /**
     * A projected game. Its points and yards allowed are the middle of a spread, so each table is averaged over
     * {@code projected + miss} for every past miss.
     */
    public double defense(double[] line, double[] pointsMisses, double[] yardsMisses) {
        return rated(line, SACKS, YARDS_ALLOWED)
                + expected(pointsAllowed, line[POINTS_ALLOWED.ordinal()], pointsMisses)
                + expected(yardsAllowed, line[YARDS_ALLOWED.ordinal()], yardsMisses);
    }

    private double rated(double[] line, StreamerStat from, StreamerStat to) {
        double points = 0;
        for (int i = from.ordinal(); i <= to.ordinal(); i++) {
            points += line[i] * rates[i];
        }
        return points;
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
