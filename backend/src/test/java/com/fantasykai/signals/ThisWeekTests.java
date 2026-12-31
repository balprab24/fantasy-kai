package com.fantasykai.signals;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.scoring.Bonus;
import com.fantasykai.scoring.Presets;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.Ruleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.signals.ThisWeek.Reason;
import com.fantasykai.signals.WeekSignal.Skipped;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** What each signal is worth under a league's rules, and that it all adds up. */
class ThisWeekTests {

    /** 3 for 100 rushing yards, 2 for 60 receiving, and a third of a point a catch, so nothing is a round number. */
    private static final ResolvedRuleset BONUSES = ResolvedRuleset.compile(new Ruleset(1,
            Map.of(StatKey.RUSH_YD, 0.1, StatKey.RUSH_TD, 6.0, StatKey.REC, 0.33, StatKey.REC_YD, 0.1,
                    StatKey.FUM_LOST, -2.0),
            Map.of(), List.of(new Bonus(StatKey.RUSH_YD, 100, 3), new Bonus(StatKey.REC_YD, 60, 2))));

    private static final Map<String, ResolvedRuleset> RULES = Map.of(
            "Standard", ResolvedRuleset.compile(Presets.standard()),
            "Half PPR", ResolvedRuleset.compile(Presets.halfPpr()),
            "Full PPR", ResolvedRuleset.compile(Presets.fullPpr()),
            "TE Premium", ResolvedRuleset.compile(Presets.tePremium()),
            "bonuses", BONUSES);

    private static final StatLine RUNNER = StatLine.of("RB", Map.of(StatKey.RUSH_YD, 104.0, StatKey.RUSH_TD, 0.7,
            StatKey.REC, 3.3, StatKey.REC_YD, 24.9, StatKey.FUM_LOST, 0.1));

    /** Worked out by hand here: the line after each signal, scored, less the line before it, scored. */
    @Test
    void aSignalIsWorthTheScoreAfterItLessTheScoreBeforeIt() {
        List<PlayerSignal> signals = List.of(signal(WeekSignal.LINE, 0.95), signal(WeekSignal.WEATHER, 0.98),
                signal(WeekSignal.TEAMMATE, 1.2));
        RULES.forEach((name, rules) -> {
            ThisWeek week = ThisWeek.of(RUNNER, signals, rules);
            double[] scores = {score(1, rules), score(0.95, rules), score(0.95 * 0.98, rules),
                score(0.95 * 0.98 * 1.2, rules)};
            assertThat(week.usual()).as(name).isEqualTo(scores[0]);
            assertThat(week.points()).as(name).isCloseTo(scores[3], within(1e-9));
            assertThat(week.reasons()).as(name).extracting(Reason::signal)
                    .containsExactly(WeekSignal.LINE, WeekSignal.WEATHER, WeekSignal.TEAMMATE);
            for (int i = 0; i < 3; i++) {
                assertThat(week.reasons().get(i).points()).as("%s, %s", name, week.reasons().get(i).signal())
                        .isCloseTo(scores[i + 1] - scores[i], within(1e-9));
            }
        });
    }

    /** 104 yards is 98.8 after the betting line, so that is what loses the bonus. The extra work wins it back. */
    @Test
    void aBonusWonOrLostBelongsToTheSignalThatDidIt() {
        ThisWeek week = ThisWeek.of(RUNNER, List.of(signal(WeekSignal.LINE, 0.95), signal(WeekSignal.WEATHER, 0.98),
                signal(WeekSignal.TEAMMATE, 1.2)), BONUSES);
        ThisWeek plain = ThisWeek.of(RUNNER, List.of(signal(WeekSignal.LINE, 0.95), signal(WeekSignal.WEATHER, 0.98),
                signal(WeekSignal.TEAMMATE, 1.2)), ResolvedRuleset.compile(new Ruleset(1,
                Map.of(StatKey.RUSH_YD, 0.1, StatKey.RUSH_TD, 6.0, StatKey.REC, 0.33, StatKey.REC_YD, 0.1,
                        StatKey.FUM_LOST, -2.0), Map.of(), List.of())));

        assertThat(week.reasons().get(0).points()).isCloseTo(plain.reasons().get(0).points() - 3, within(1e-9));
        assertThat(week.reasons().get(1).points()).isCloseTo(plain.reasons().get(1).points(), within(1e-9));
        assertThat(week.reasons().get(2).points()).isCloseTo(plain.reasons().get(2).points() + 3, within(1e-9));
    }

    /** Any line, any signals, in any order they are handed over, under every ruleset. */
    @Test
    void theUsualPointsAndTheReasonsAddUpToThePointsUnderEveryRuleset() {
        Random random = new Random(7);
        for (int i = 0; i < 500; i++) {
            double[] stats = random.doubles(StatKey.COUNT, 0, 120).toArray();
            StatLine usual = new StatLine(List.of("QB", "RB", "WR", "TE").get(i % 4), stats);
            List<PlayerSignal> signals = new ArrayList<>();
            for (WeekSignal signal : WeekSignal.values()) {
                if (random.nextBoolean()) {
                    signals.add(random.nextInt(4) == 0 ? skipped(signal, Skipped.NO_LINE)
                            : signal(signal, random.nextDouble(0.7, 2.5)));
                }
            }
            Collections.shuffle(signals, random);
            RULES.forEach((name, rules) -> {
                ThisWeek week = ThisWeek.of(usual, signals, rules);
                double sum = week.usual() + week.reasons().stream().filter(r -> r.points() != null)
                        .mapToDouble(Reason::points).sum();
                assertThat(sum).as(name).isCloseTo(week.points(), within(1e-9));
                assertThat(week.points()).as(name).isEqualTo(ScoringEngine.score(week.line(), rules));
                assertThat(week.reasons()).as(name).extracting(Reason::signal).isSorted().hasSameSizeAs(signals);
            });
        }
    }

    @Test
    void aSkippedSignalSaysWhyAndMovesNothing() {
        ThisWeek week = ThisWeek.of(RUNNER, List.of(skipped(WeekSignal.WEATHER, Skipped.ROOF_UNKNOWN)), BONUSES);

        assertThat(week.reasons()).containsExactly(new Reason(WeekSignal.WEATHER, null, Skipped.ROOF_UNKNOWN, null));
        assertThat(week.points()).isEqualTo(week.usual());
        assertThat(week.multiplier()).isEqualTo(1);
    }

    @Test
    void withNoSignalsThisWeekIsHisUsual() {
        ThisWeek week = ThisWeek.of(RUNNER, List.of(), BONUSES);

        assertThat(week.reasons()).isEmpty();
        assertThat(week.line()).isSameAs(RUNNER);
        assertThat(week.points()).isEqualTo(ScoringEngine.score(RUNNER, BONUSES));
    }

    private static double score(double multiplier, ResolvedRuleset rules) {
        double[] stats = RUNNER.values().clone();
        for (int i = 0; i < stats.length; i++) {
            stats[i] *= multiplier;
        }
        return ScoringEngine.score(new StatLine("RB", stats), rules);
    }

    private static PlayerSignal signal(WeekSignal signal, double multiplier) {
        return new PlayerSignal(1, 1, signal, multiplier, null, new SignalInputs.Back(15, AvailabilityStatus.OUT));
    }

    private static PlayerSignal skipped(WeekSignal signal, Skipped why) {
        return new PlayerSignal(1, 1, signal, null, why, null);
    }
}
