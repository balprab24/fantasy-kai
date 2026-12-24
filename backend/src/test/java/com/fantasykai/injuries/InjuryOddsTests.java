package com.fantasykai.injuries;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.injuries.InjuryOdds.Reason;
import com.fantasykai.injuries.InjuryRates.Rate;
import com.fantasykai.injuries.InjuryRates.Table;
import com.fantasykai.projections.AvailabilityStatus;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

/** The rules for the odds and the frozen file behind them. How right they are is docs/perf/injury-odds.md. */
class InjuryOddsTests {

    private final InjuryRates rates = InjuryRates.load(InjuryRates.CURRENT);

    /** findings.md: (played + 40 x the all-injury rate) / (cases + 40). By hand, for one. */
    @Test
    void everyBodyPartIsPulledTowardTheAllInjuryRate() {
        Rate hamstring = rates.parts().get(BodyPart.HAMSTRING).limited();
        double all = (double) rates.all().limited().played() / rates.all().limited().cases();
        assertThat(rates.shrinkage()).isEqualTo(40);
        assertThat(hamstring.rate())
                .isEqualTo((hamstring.played() + 40 * all) / (hamstring.cases() + 40), within(1e-12));

        assertThat(rates.parts()).isNotEmpty().doesNotContainKey(BodyPart.OTHER);
        rates.parts().forEach((part, table) -> {
            // A day off is not an injury, so it is not pulled toward them.
            int weight = part == BodyPart.REST || part == BodyPart.NOT_INJURY ? 0 : 40;
            for (Practice practice : Practice.values()) {
                Rate own = table.after(practice);
                double towards = rates.all().after(practice).rate();
                assertThat(own.rate()).as(part + " " + practice)
                        .isEqualTo((own.played() + weight * towards) / (own.cases() + weight), within(1e-12));
            }
        });
    }

    /** The order that matters: a list, then the team's word, then practice. */
    @Test
    void aPostedGameStatusWinsOverPractice() {
        for (Practice last : Practice.values()) {
            assertThat(call(AvailabilityStatus.RESERVE, last, true)).isEqualTo(new InjuryOdds.Call(Reason.RESERVE, 0.0, 0));
            assertThat(call(AvailabilityStatus.OUT, last, true)).isEqualTo(new InjuryOdds.Call(Reason.OUT, 0.0, 0));
            assertThat(call(AvailabilityStatus.DOUBTFUL, last, true))
                    .isEqualTo(new InjuryOdds.Call(Reason.DOUBTFUL, rates.doubtful().rate(), rates.doubtful().cases()));
            Rate questionable = rates.questionable().after(last);
            assertThat(call(AvailabilityStatus.QUESTIONABLE, last, true))
                    .isEqualTo(new InjuryOdds.Call(Reason.QUESTIONABLE, questionable.rate(), questionable.cases()));
        }
    }

    @Test
    void withoutOneItIsHisLastPracticeForHisInjury() {
        Rate limited = rates.parts().get(BodyPart.HAMSTRING).limited();
        assertThat(call(AvailabilityStatus.AVAILABLE, Practice.LIMITED, false))
                .isEqualTo(new InjuryOdds.Call(Reason.PRACTICE, limited.rate(), limited.cases()));
        assertThat(InjuryOdds.call(rates, AvailabilityStatus.AVAILABLE, Practice.LIMITED, BodyPart.OTHER, false).odds())
                .as("a part with no table of its own").isEqualTo(rates.all().limited().rate());
    }

    /** No status, on a team that has given them out, is good news only for a man who practiced. */
    @Test
    void noStatusOnceTheTeamHasPostedClearsOnlyAPlayerWhoPracticed() {
        assertThat(call(AvailabilityStatus.AVAILABLE, Practice.LIMITED, true).reason()).isEqualTo(Reason.CLEARED);
        assertThat(call(AvailabilityStatus.AVAILABLE, Practice.FULL, true).odds()).isEqualTo(rates.cleared().rate());
        assertThat(call(AvailabilityStatus.AVAILABLE, Practice.NONE, true).reason()).isEqualTo(Reason.PRACTICE);
    }

    @Test
    void tooEarlyToSayIsNotANumber() {
        assertThat(call(AvailabilityStatus.AVAILABLE, null, false))
                .isEqualTo(new InjuryOdds.Call(Reason.NO_PRACTICE, null, 0));
        Table questionable = rates.questionable();
        assertThat(call(AvailabilityStatus.QUESTIONABLE, null, true).cases())
                .as("Questionable with no practice given still has a rate").isEqualTo(questionable.cases());
    }

    @ParameterizedTest
    @EnumSource(Reason.class)
    void anotherPracticeMovesTheOddsOnlyWhileNothingHasSettledThem(Reason reason) {
        Table after = InjuryOdds.afterPractice(rates, reason, BodyPart.HAMSTRING);
        switch (reason) {
            case PRACTICE, NO_PRACTICE -> assertThat(after).isEqualTo(rates.parts().get(BodyPart.HAMSTRING));
            case QUESTIONABLE -> assertThat(after).isEqualTo(rates.questionable());
            default -> assertThat(after).isNull();
        }
    }

    /** The fit, by hand, and its two limits: nobody loses work, and one carry is not a stat line. */
    @Test
    void theNextMansMultiplierIsTheFitOverHisOwnPoints() {
        InjuryRates.NextMan back = rates.nextMan().get("RB");
        assertThat(InjuryOdds.nextManMultiplier(rates, "RB", 5, 15).getAsDouble())
                .isEqualTo((back.start() + 5 * back.his() + 15 * back.starter()) / 5, within(1e-12))
                .isGreaterThan(1);
        assertThat(InjuryOdds.nextManMultiplier(rates, "QB", 30, 7)).hasValue(1);
        assertThat(InjuryOdds.nextManMultiplier(rates, "RB", 0.9, 15)).isEmpty();
        assertThat(InjuryOdds.nextManMultiplier(rates, "RB", Double.NaN, 15)).isEmpty();
        assertThat(InjuryOdds.nextManMultiplier(rates, "K", 8, 9)).isEmpty();
    }

    /** Words as they stand on real reports. */
    @ParameterizedTest
    @CsvSource(nullValues = "-", value = {
            "Hamstring, HAMSTRING", "right Shoulder, SHOULDER", "'Shoulder, Knee', SHOULDER", "Quadricep, QUAD",
            "Not injury related - resting player, REST", "NIR - Rest, REST", "Not Injury Related, NOT_INJURY",
            "Not injury related - personal matter, NOT_INJURY", "Appendix, OTHER", "-, OTHER"})
    void theFirstWordThatNamesAGroupDecides(String words, BodyPart part) {
        assertThat(BodyPart.of(words)).isEqualTo(part);
    }

    @Test
    void aPracticeWordNobodyHasMeasuredIsUnknownNotNone() {
        assertThat(Practice.of("Did Not Participate In Practice")).isEqualTo(Practice.NONE);
        assertThat(Practice.of(" limited participation in practice ")).isEqualTo(Practice.LIMITED);
        assertThat(Practice.of("(-)")).isNull();
        assertThat(Practice.of(null)).isNull();
    }

    @Test
    void aFileThatIsNotThereIsAnErrorNotEmptyRates() {
        assertThatThrownBy(() -> InjuryRates.load("injury-odds-v0")).isInstanceOf(IllegalStateException.class);
    }

    private InjuryOdds.Call call(AvailabilityStatus status, Practice last, boolean posted) {
        return InjuryOdds.call(rates, status, last, BodyPart.HAMSTRING, posted);
    }
}
