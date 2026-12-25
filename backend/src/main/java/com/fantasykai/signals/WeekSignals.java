package com.fantasykai.signals;

import com.fantasykai.signals.SignalRates.Effects;
import java.util.EnumMap;
import java.util.Map;

/**
 * What each signal multiplies his usual stat line by. Pure: the job and the backtest both ask this class,
 * so what was tested (docs/perf/week-signals.md) is what is served.
 */
public final class WeekSignals {

    /** The wind that starts to matter, in mph... */
    public static final int WIND = 10;
    /** ...and the wind that matters more. */
    public static final int STRONG_WIND = 15;
    /** Colder than this, in Fahrenheit. */
    public static final int COLD = 25;

    private WeekSignals() {}

    /**
     * @param teamPoints       what the line says his team should score
     * @param recentTeamPoints the same over his recent games, with his usual line's own weights
     */
    public static double line(Effects of, double teamPoints, double recentTeamPoints) {
        return 1 + of.line() * (teamPoints - recentTeamPoints);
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
