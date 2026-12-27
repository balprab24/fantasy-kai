package com.fantasykai.signals;

import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.signals.WeekSignal.Skipped;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * A usual stat line with the week's signals on it, one after another, and what each is worth under one
 * league's rules: the score after it less the score before it. So the usual points and the reasons add up to
 * the points under any rules, a bonus that is won or lost on the way included. Unrounded: rounding is the API
 * boundary's.
 *
 * @param line       this week's stat line
 * @param multiplier everything it was multiplied by
 * @param usual      the points before any signal
 * @param points     the points after all of them
 * @param reasons    in the order they were applied
 */
public record ThisWeek(StatLine line, double multiplier, double usual, double points, List<Reason> reasons) {

    /**
     * @param points  null for one that was skipped
     * @param skipped null for one that was not
     */
    public record Reason(WeekSignal signal, Double points, Skipped skipped, SignalInputs inputs) {

        /** As the API shows it. */
        public Reason rounded() {
            return points == null ? this
                    : new Reason(signal, ScoringEngine.roundForDisplay(points), null, inputs);
        }
    }

    public static ThisWeek of(StatLine usual, List<PlayerSignal> signals, ResolvedRuleset rules) {
        double usualPoints = ScoringEngine.score(usual, rules);
        StatLine line = usual;
        double multiplier = 1;
        double points = usualPoints;
        List<Reason> reasons = new ArrayList<>();
        // The order is part of the numbers, so it is not left to whoever read them.
        for (PlayerSignal signal : signals.stream().sorted(Comparator.comparing(PlayerSignal::signal)).toList()) {
            if (signal.multiplier() == null) {
                reasons.add(new Reason(signal.signal(), null, signal.skipped(), null));
                continue;
            }
            multiplier *= signal.multiplier();
            line = usual.times(multiplier);
            double after = ScoringEngine.score(line, rules);
            reasons.add(new Reason(signal.signal(), after - points, null, signal.inputs()));
            points = after;
        }
        return new ThisWeek(line, multiplier, usualPoints, points, List.copyOf(reasons));
    }
}
