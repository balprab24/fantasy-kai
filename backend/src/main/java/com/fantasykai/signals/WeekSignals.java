package com.fantasykai.signals;

import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.signals.SignalRates.Effects;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalDouble;

/**
 * What each signal multiplies his usual stat line by. Pure: the job and the backtest both ask this class,
 * so what was tested (docs/perf/week-signals.md and week-signals-v2.md) is what is served.
 */
public final class WeekSignals {

    /** The wind that starts to matter, in mph... */
    public static final int WIND = 10;
    /** ...and the wind that matters more. */
    public static final int STRONG_WIND = 15;
    /** Colder than this, in Fahrenheit. */
    public static final int COLD = 25;

    /**
     * A game four games older counts half as much. The effects were fitted with it, so it changes with a new
     * {@link SignalRates}, not with the provider whose half-life it matches.
     */
    private static final double HALF_LIFE_GAMES = 4;

    /** How many of a team's last games say who its regular quarterback is. */
    public static final int REGULAR_FROM_GAMES = 8;

    /** The effects were fitted and tested on players with this many games, so nobody with fewer has signals. */
    public static final int MIN_GAMES = 3;

    /** Nobody with fewer usual points has a role signal or an EPA signal: there is nothing to multiply. */
    public static final double MIN_USUAL_FOR_ROLE = 1;

    private WeekSignals() {}

    /**
     * What his team was due to score, on average over his games.
     *
     * @param newestFirst one a game he played; null for a game with no line, which counts for nothing
     */
    public static OptionalDouble recentTeamPoints(List<Double> newestFirst) {
        double sum = 0;
        double total = 0;
        for (int age = 0; age < newestFirst.size(); age++) {
            if (newestFirst.get(age) != null) {
                sum += weight(age) * newestFirst.get(age);
                total += weight(age);
            }
        }
        return total == 0 ? OptionalDouble.empty() : OptionalDouble.of(sum / total);
    }

    /**
     * The quarterback who threw the most in the most of his team's last games, the newest counting most.
     *
     * @param newestFirst who that was in each of the last {@link #REGULAR_FROM_GAMES}; null where nobody knows
     */
    public static <T> Optional<T> regularQuarterback(List<T> newestFirst) {
        Map<T, Double> games = new LinkedHashMap<>();
        for (int age = 0; age < Math.min(newestFirst.size(), REGULAR_FROM_GAMES); age++) {
            if (newestFirst.get(age) != null) {
                games.merge(newestFirst.get(age), weight(age), Double::sum);
            }
        }
        return games.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey);
    }

    /** How much a game this many games ago counts, next to his newest. */
    public static double weight(int age) {
        return Math.pow(0.5, age / HALF_LIFE_GAMES);
    }

    /** How a player was listed for a game he missed: hurt, or away on a reserve list. */
    public static boolean hurt(AvailabilityStatus listed) {
        return out(listed) || listed == AvailabilityStatus.QUESTIONABLE;
    }

    /** Known before the game not to be playing in it. */
    public static boolean out(AvailabilityStatus listed) {
        return switch (listed) {
            case RESERVE, OUT, DOUBTFUL -> true;
            case QUESTIONABLE, AVAILABLE, NOT_ON_ROSTER, UNKNOWN -> false;
        };
    }

    /**
     * @param teamPoints       what the line says his team should score
     * @param recentTeamPoints {@link #recentTeamPoints}
     */
    public static double line(Effects of, double teamPoints, double recentTeamPoints) {
        double more = teamPoints - recentTeamPoints;
        return 1 + (more > 0 ? of.raise() : of.cut()) * more;
    }

    /**
     * A null is a value nobody gave, and counts for nothing.
     *
     * @param rainChance in percent. A 35% chance of rain is 35% of what rain does
     */
    public static double weather(Effects of, Integer temp, Integer wind, Integer rainChance) {
        double change = 0;
        if (wind != null && wind >= WIND) {
            change += wind >= STRONG_WIND ? of.wind15() : of.wind10();
        }
        if (temp != null && temp < COLD) {
            change += of.cold();
        }
        if (rainChance != null) {
            change += of.wet() * rainChance / 100;
        }
        return 1 + change;
    }

    public static double back(Effects of) {
        return 1 + of.back();
    }

    public static double quarterbackOut(Effects of) {
        return 1 + of.quarterbackOut();
    }

    /** @param usualPoints in Half PPR, as {@link RecentRole#chances} are */
    public static double role(Effects of, RecentRole recent, double usualPoints) {
        return 1 + (recent.snapShare() == null ? 0 : of.snaps().change(recent.snapShare(), usualPoints))
                + (recent.snapChange() == null ? 0 : of.snapChange().change(recent.snapChange(), usualPoints))
                + of.chances().change(recent.chances() / usualPoints - 1, usualPoints);
    }

    public static double epa(Effects of, double epaPerPlay, double usualPoints) {
        return 1 + of.epa().change(epaPerPlay, usualPoints);
    }

    /**
     * The ones worth keeping: each has to move him by {@link SignalRates#smallest} Half PPR points once the
     * ones before it have been applied. A dropped one is not applied, so it moves nothing after it either.
     *
     * @param usualPoints his usual stat line in Half PPR. That has no bonuses, so multiplying the points
     *                    is the same as multiplying the line and scoring it
     */
    public static Map<WeekSignal, Double> kept(SignalRates rates, double usualPoints,
            Map<WeekSignal, Double> multipliers) {
        Map<WeekSignal, Double> kept = new EnumMap<>(WeekSignal.class);
        double points = usualPoints;
        for (WeekSignal signal : WeekSignal.values()) {
            Double multiplier = multipliers.get(signal);
            if (multiplier != null && Math.abs(points * (multiplier - 1)) >= rates.smallest()) {
                kept.put(signal, multiplier);
                points *= multiplier;
            }
        }
        return kept;
    }
}
