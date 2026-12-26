package com.fantasykai.injuries;

import com.fantasykai.projections.AvailabilityStatus;
import java.util.OptionalDouble;
import java.util.Set;

/**
 * The odds a hurt player plays, and what his absence does for the man behind him. Pure: the job, the
 * endpoint and the backtest all ask this class.
 *
 * <p>The rates were counted, and tested, on the <em>last</em> practice of the week, which is all the source
 * keeps. Asked on a Wednesday they answer "if that is how his week ends", and nobody has measured how far
 * off that is (docs/perf/injury-odds.md).
 *
 * <p>First match wins: a reserve list, then the team's game status, then his last practice.
 */
public final class InjuryOdds {

    /** What a call rests on. Stored by name in {@code player_week_call.reason}. */
    public enum Reason {
        /** On a reserve or exempt list, or off the roster: nobody there plays. */
        RESERVE,
        OUT,
        DOUBTFUL,
        QUESTIONABLE,
        /**
         * He practiced, and his team has posted its game statuses and gave him none. A player who did
         * not practice and has none is not here: he was resting, or is on his way to injured reserve,
         * and the body part tells those apart.
         */
        CLEARED,
        /** No game status yet: his last practice. */
        PRACTICE,
        /** Hurt, and no report says what he did: his team has not practiced yet, or he was hurt since it did. */
        NO_PRACTICE,
        /**
         * Hurt, and under {@link InjuryRates#minUsual}, so the rates do not speak for him. He is listed
         * because he is widely rostered. {@code InjuryCallJob} says this one, never {@link #call}.
         */
        LOW_USUAL;

        /** This, if his team or a reserve list has said it of him. A practice, or none, is null: no status yet. */
        public Reason status() {
            return switch (this) {
                case RESERVE, OUT, DOUBTFUL, QUESTIONABLE, CLEARED -> this;
                case PRACTICE, NO_PRACTICE, LOW_USUAL -> null;
            };
        }
    }

    /**
     * @param odds  null for {@link Reason#NO_PRACTICE}, too early to say, and {@link Reason#LOW_USUAL}
     * @param cases how many past players that rests on; 0 where it is a rule and not a count
     */
    public record Call(Reason reason, Double odds, int cases) {}

    /**
     * Under a point a game there is no stat line to multiply: it would turn one carry into twenty.
     */
    static final double SMALLEST_USUAL = 1.0;

    /**
     * Where the next man gets a number as well as a name. Receivers and tight ends have a fit too, but their
     * usual points were the closer guess in 2026 (owner decision 2026-12-24, docs/perf/injury-odds.md).
     */
    public static final Set<String> NEXT_MAN_NUMBERED = Set.of("QB", "RB");

    /** The next man's number needs this many games of his own. Usual points were counted from at least this many. */
    public static final int MIN_GAMES = 3;

    private InjuryOdds() {}

    /**
     * On a reserve list, with no practice of his on this week's report. The next man's fit was never tested
     * behind such a man, so his backup gets no number (owner decision 2026-12-24, docs/perf/injury-odds.md,
     * "Not tested: a starter who is only on injured reserve"). One hurt too lately to be on the report is not
     * among them: he will be on it.
     */
    public static boolean onlyOnReserve(Practice last, Reason reason) {
        return last == null && reason == Reason.RESERVE;
    }

    /**
     * @param status     from {@code AvailabilityRules}
     * @param last       his last practice this week; null when there is none
     * @param teamPosted his team has given at least one player a game status this week
     */
    public static Call call(InjuryRates rates, AvailabilityStatus status, Practice last, BodyPart part,
            boolean teamPosted) {
        return switch (status) {
            case RESERVE, NOT_ON_ROSTER -> new Call(Reason.RESERVE, 0.0, 0);
            case OUT -> new Call(Reason.OUT, 0.0, 0);
            case DOUBTFUL -> of(Reason.DOUBTFUL, rates.doubtful());
            case QUESTIONABLE -> of(Reason.QUESTIONABLE,
                    last == null ? rates.questionable().any() : rates.questionable().after(last));
            case AVAILABLE, UNKNOWN -> last == null ? new Call(Reason.NO_PRACTICE, null, 0)
                    : teamPosted && last != Practice.NONE ? of(Reason.CLEARED, rates.cleared())
                    : practiced(rates, last, part);
        };
    }

    /** The odds after a practice, before any game status. */
    public static Call practiced(InjuryRates rates, Practice last, BodyPart part) {
        return of(Reason.PRACTICE, rates.forPart(part).after(last));
    }

    /** What each kind of practice makes of his odds; null once a status or a list has settled them, or without any. */
    public static InjuryRates.Table afterPractice(InjuryRates rates, Reason reason, BodyPart part) {
        return switch (reason) {
            case PRACTICE, NO_PRACTICE -> rates.forPart(part);
            case QUESTIONABLE -> rates.questionable();
            case RESERVE, OUT, DOUBTFUL, CLEARED, LOW_USUAL -> null;
        };
    }

    private static Call of(Reason reason, InjuryRates.Rate rate) {
        return new Call(reason, rate.rate(), rate.cases());
    }

    /** What playing hurt does to his usual stat line. */
    public static double playsMultiplier(InjuryRates rates, AvailabilityStatus status) {
        return status == AvailabilityStatus.QUESTIONABLE ? rates.questionableMultiplier() : 1;
    }

    /**
     * What the next man's own stat line is multiplied by if the starter sits. Never below 1: nobody
     * loses work because the man ahead of him is out.
     *
     * @param hisUsual     his usual points, Half PPR, the scoring the fit was made in. The multiplier
     *                     is on his raw stats, so it then scores under any league's rules
     * @param starterUsual the starter's
     * @return empty when his own line is too small to multiply, or his position was never fitted
     */
    public static OptionalDouble nextManMultiplier(InjuryRates rates, String position, double hisUsual,
            double starterUsual) {
        InjuryRates.NextMan fit = rates.nextMan().get(position);
        if (fit == null || !(hisUsual >= SMALLEST_USUAL)) {
            return OptionalDouble.empty();
        }
        double points = fit.start() + fit.his() * hisUsual + fit.starter() * starterUsual;
        return OptionalDouble.of(Math.max(1, points / hisUsual));
    }
}
