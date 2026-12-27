package com.fantasykai.signals;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.query.ScoringPosition;
import com.fantasykai.signals.SignalRates.Effects;
import com.fantasykai.signals.SignalRates.Measure;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.DatabindException;

/** The rules for a multiplier and the frozen file behind them. How right they are is docs/perf/week-signals-v2.md. */
class WeekSignalsTests {

    /** Round numbers, so a rule is checked by hand and not against the fit. */
    private static final Effects EFFECTS = new Effects(0.02, 0.04, -0.03, -0.05, -0.10, -0.20, -0.12, -0.04,
            new Measure(0.4, 0.2, 0.03, -0.3, 0.2), new Measure(0.5, 0, 0, -0.6, 0.6),
            new Measure(0.3, 0, 0, -0.8, 1), new Measure(0.2, 0.1, 0.01, -0.5, 1.5));
    private static final SignalRates RATES =
            new SignalRates("by-hand", List.of(2025), 5, 0.1, Map.of("WR", EFFECTS));

    @Test
    void theLineIsHisTeamsPointsAgainstItsPointsInHisRecentGames() {
        assertThat(WeekSignals.line(EFFECTS, 27, 22)).isEqualTo(1.10, within(1e-12));
        assertThat(WeekSignals.line(EFFECTS, 17, 22)).as("a cut has an effect of its own").isEqualTo(0.80, within(1e-12));
        assertThat(WeekSignals.line(EFFECTS, 22, 22)).isEqualTo(1);
    }

    /** Each edge, then rain as a share of its chance, then two at once. A blank is a value nobody gave. */
    @ParameterizedTest
    @CsvSource({"60, 9, 0, 1", "60, 10, 0, 0.97", "60, 14, 0, 0.97", "60, 15, 0, 0.95", "25, 0, 0, 1", "24, 0, 0, 0.90",
            "60, 0, 100, 0.80", "60, 0, 35, 0.93", "10, 20, 50, 0.75", ", , , 1", ", 15, , 0.95", "24, , , 0.90"})
    void weatherAddsUpToOneMultiplier(Integer temp, Integer wind, Integer rainChance, double multiplier) {
        assertThat(WeekSignals.weather(EFFECTS, temp, wind, rainChance)).isEqualTo(multiplier, within(1e-12));
    }

    /** At 10 usual points 50% of the snaps is typical, and each edge is the furthest one that was ever fitted on. */
    @ParameterizedTest
    @CsvSource({"0.5, 0, 10, 1", "0.6, 0, 10, 1.04", "0.9, 0, 10, 1.08", "0, 0, 10, 0.88", "0.5, 0.2, 10, 1.1",
            "0.5, -0.9, 10, 0.7", "0.5, 0, 12, 1.06", "0.5, 0, 1, 0.76", "0.5, 0, 40, 1.3", "0.6, 0.2, 12, 1.2",
            ", , 12, 1.06", ", 0.2, 10, 1.1"})
    void aRoleIsHisSnapsTheirChangeAndHisChances(Double snapShare, Double snapChange, double chances, double multiplier) {
        assertThat(WeekSignals.role(EFFECTS, new RecentRole(snapShare, snapChange, chances, null), 10))
                .isEqualTo(multiplier, within(1e-12));
    }

    /** Typical at 10 usual points is 0.2 a play. */
    @ParameterizedTest
    @CsvSource({"0.2, 1", "0.7, 1.1", "-0.1, 0.94", "-9, 0.9", "9, 1.3"})
    void hisEpaIsMeasuredAgainstWhatIsTypicalForWhatHeScores(double perPlay, double multiplier) {
        assertThat(WeekSignals.epa(EFFECTS, perPlay, 10)).isEqualTo(multiplier, within(1e-12));
        assertThat(EFFECTS.epa().typical(10)).isEqualTo(0.2, within(1e-12));
    }

    /** The newer two of five outweigh the older three. Nobody looks past eight, or knows who threw in a null. */
    @Test
    void theRegularQuarterbackHasTheMostOfTheNewestGames() {
        assertThat(WeekSignals.regularQuarterback(List.of("new", "new", "old", "old", "old"))).contains("new");
        assertThat(WeekSignals.regularQuarterback(List.of("new", "old", "old", "old", "old"))).contains("old");
        assertThat(WeekSignals.regularQuarterback(Arrays.asList("new", "new", "new", "old", "old", "old", "old", "old",
                "old", "old", "old", "old"))).contains("new");
        assertThat(WeekSignals.regularQuarterback(Arrays.asList(null, "old", null))).contains("old");
        assertThat(WeekSignals.regularQuarterback(Arrays.asList(null, null))).isEmpty();
    }

    /** At 10 points a tenth is 1%. A dropped one is not applied, so the next is judged on what is left. */
    @Test
    void aSignalWorthLessThanATenthOfAPointIsDropped() {
        assertThat(kept(10, 1.0101, 0.989, 0.9905, 1.011)).containsExactly(Map.entry(WeekSignal.LINE, 1.0101),
                Map.entry(WeekSignal.WEATHER, 0.989), Map.entry(WeekSignal.TEAMMATE, 1.011));
        assertThat(kept(9, 1.0101, 0.989, 0.9905, 1.011)).isEmpty();
        assertThat(kept(10, 0.5, 0.985, 1, 1)).as("1.5% of the 5 the line leaves").containsOnlyKeys(WeekSignal.LINE);
        // 2.0 usual points: the line alone is worth 0.08, but on the next man's bigger number it is not asked again.
        assertThat(kept(2, 1.04, 1, 1, 3)).containsExactly(Map.entry(WeekSignal.TEAMMATE, 3.0));
        assertThat(WeekSignals.kept(RATES, 10, Map.of())).isEmpty();
    }

    @Test
    void theFrozenFileCoversEveryPositionAndEveryEffectIsTheRightWayRound() {
        SignalRates frozen = SignalRates.load(SignalRates.CURRENT);
        assertThat(frozen.seasons()).isEqualTo(IntStream.rangeClosed(2015, 2025).boxed().toList());
        assertThat(frozen.positions().keySet()).containsExactlyInAnyOrderElementsOf(ScoringPosition.ALL);
        assertThat(frozen.smallest()).isEqualTo(0.1);
        frozen.positions().forEach((position, e) -> {
            assertThat(e.cut()).as(position).isPositive();
            assertThat(e.raise()).as("only a quarterback is better for a high line").matches(up -> up > 0 == "QB".equals(position));
            assertThat(List.of(e.snaps(), e.snapChange(), e.chances(), e.epa())).as(position)
                    .allSatisfy(measure -> assertThat(measure.effect()).isBetween(0.0, 1.0));
            assertThat(e.snaps().effect() > 0).as("a quarterback plays every snap").isEqualTo(!"QB".equals(position));
            assertThat(List.of(e.wind10(), e.wind15(), e.cold(), e.wet(), e.back(), e.quarterbackOut()))
                    .as(position).allSatisfy(effect -> assertThat(effect).isBetween(-0.5, 0.0));
        });
        assertThat(frozen.of("QB").quarterbackOut()).as("he is the quarterback").isZero();
    }

    /** Whatever his games look like, and whatever he scores. The table refuses a multiplier of 0. */
    @Test
    void noRoleAndNoEpaTakesEverythingAway() {
        SignalRates.load(SignalRates.CURRENT).positions().forEach((position, e) -> {
            for (double usual : new double[] {1, 5, 20, 40}) {
                assertThat(WeekSignals.role(e, new RecentRole(0.0, -1.0, 0, null), usual)).as(position).isPositive();
                assertThat(WeekSignals.epa(e, -100, usual)).as(position).isPositive();
            }
        });
    }

    @Test
    void whatWasNeverFittedIsAnErrorNotAOne() {
        assertThatThrownBy(() -> RATES.of("K")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SignalRates.load("week-signals-v0")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> SignalRates.load("week-signals-v1")).as("it has no raise, no cut and no role")
                .isInstanceOf(DatabindException.class);
    }

    private static Map<WeekSignal, Double> kept(double usual, double line, double weather, double back,
            double teammate) {
        return WeekSignals.kept(RATES, usual, Map.of(WeekSignal.LINE, line, WeekSignal.WEATHER, weather,
                WeekSignal.BACK, back, WeekSignal.TEAMMATE, teammate));
    }
}
