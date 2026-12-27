package com.fantasykai.api;

import com.fantasykai.projections.Availability;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.StartingQuarterbacks.Quarterback;
import com.fantasykai.scoring.ExplainedScore;
import com.fantasykai.signals.ThisWeek.Reason;
import com.fasterxml.jackson.annotation.JsonIgnore;
import java.time.Instant;
import java.util.List;

/**
 * A projected line, scored. The line is this week's: his usual one, times the week's signals.
 *
 * @param points      the scored total, rounded once, here
 * @param history     {@code LIMITED} under four games, else {@code ESTABLISHED}
 * @param parts       each stat as value x rate = points
 * @param bonuses     the threshold bonuses that bear on this line (it has some of the stat, or
 *                    the bonus was paid), each with whether it was reached. The parts plus the
 *                    points of the bonuses that were reached are the total, which is then
 *                    rounded once, in {@code points}. On a projected line a bonus is
 *                    all-or-nothing at the line's mean, a stated approximation and not an
 *                    expected value
 * @param rank        1-based place in the week's whole ranked set under the member's ruleset, in
 *                    the board's order: before the position filter and the name search, so it does
 *                    not restart under either. Null for a line the board does not rank (Out, on a
 *                    reserve list, off the roster, a Doubtful quarterback, or see {@code starter} and
 *                    {@code outOnSleeper}),
 *                    on the player's own page too: his line is shown and he has no place. The
 *                    unrounded total decides, so two lines whose displayed points are equal can differ
 *                    by a place (10.004 and 10.000 both read 10.0): a screen must not infer a tie from
 *                    equal points
 * @param positionRank likewise among his own position's ranked lines; null when {@code rank} is
 * @param usage       the volume that goes with the line, never scored
 * @param usual       what his usual line scores, before any signal, rounded
 * @param reasons     what each signal of the week adds or takes away, in the order they are applied,
 *                    rounded; one that could not be worked out has no points and says why. A signal
 *                    worth less than a tenth of a point in Half PPR is left out, and so are all of
 *                    them under three {@code gamesUsed}, where they were never tested. Empty is his
 *                    usual week, unless the envelope's {@code signalsAsOf} is null: nobody knows yet
 * @param other       what the rounding left over: {@code usual}, the reasons and this add up to
 *                    {@code points} exactly, to two decimals. A screen that shows fewer has its own
 *                    leftover to show
 * @param starter     who starts instead of him, for a quarterback who is not the healthy one highest on the
 *                    depth chart. He is not ranked then, even if he is Doubtful and listed first. Null when the
 *                    chart names nobody, and for everybody else: for one who is Out or on a reserve list, which
 *                    is why he is not ranked, for a team's regular quarterback who is healthy again with no
 *                    game status, who is ranked beside the one the chart has first, and for one who keeps his
 *                    place with {@code outOnSleeper}
 * @param outOnSleeper Sleeper has him out, and the official report and the roster do not. Its Out can be left over
 *                    from last week, so it counts from the day of his game, or from any day for a quarterback it
 *                    lists first. It costs him his place once this week's report covers his team. Until then a
 *                    screen that ranks him says it beside his name. A backup quarterback had no place anyway
 * @param benched     whether the depth chart, or Sleeper alone, keeps him off the board; never serialized
 * @param rawPoints   the unrounded total the board sorts on; never serialized
 * @param dataThrough the newest game this line was built from; never serialized on a row, only
 *                    summarised on the board's envelope
 * @param stats       this week's raw line, indexed by {@code StatKey}: what the preset strip scores,
 *                    so it is exactly the line the member was shown. Never serialized, never
 *                    modified
 * @param usualStats  his usual line, before any signal, the same way. Never serialized
 */
public record ProjectionRow(long playerId, String name, String position, String team, String opponent,
        boolean home, Instant kickoff, boolean locked, double points, int gamesUsed,
        String history, Availability availability, String espnId, Instant generatedAt,
        List<ExplainedScore.Part> parts, List<ExplainedScore.BonusLine> bonuses, int season, int week,
        Integer rank, Integer positionRank, Usage usage, double usual, List<Reason> reasons, double other,
        Quarterback starter, boolean outOnSleeper, @JsonIgnore boolean benched, @JsonIgnore double rawPoints,
        @JsonIgnore SeasonWeek dataThrough, @JsonIgnore double[] stats, @JsonIgnore double[] usualStats) {

    /**
     * Projected volume, display only: the stored {@code pass_att}, {@code rush_att} and
     * {@code targets}, times the same signals as the line, unrounded like {@code parts}. No rate
     * applies to them and no ruleset reads them. The field names are the frontend's {@code Usage}
     * type's, minus {@code passCmp}, which a projection does not carry. That type requires
     * {@code passCmp} and its values are whole counts, so a screen reading this must have its own
     * type and must not reuse it: these are fractional expectations (12.5 carries).
     */
    public record Usage(double passAtt, double rushAtt, double targets) {}

    /** Whether the board ranks him: his status, the depth chart and Sleeper all allow it. */
    boolean ranked() {
        return AvailabilityRules.ranked(position, availability.status()) && !benched;
    }

    /** The same line with its place in the ranked week; the line itself is untouched. */
    ProjectionRow withRanks(int rank, int positionRank) {
        return new ProjectionRow(playerId, name, position, team, opponent, home, kickoff, locked, points,
                gamesUsed, history, availability, espnId, generatedAt, parts, bonuses, season, week,
                rank, positionRank, usage, usual, reasons, other, starter, outOnSleeper, benched, rawPoints,
                dataThrough, stats, usualStats);
    }

    /** A copy: the row's line is read, never modified, by whoever asks. */
    @Override
    @JsonIgnore
    public double[] stats() {
        return stats == null ? null : stats.clone();
    }

    @Override
    @JsonIgnore
    public double[] usualStats() {
        return usualStats == null ? null : usualStats.clone();
    }
}
