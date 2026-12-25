package com.fantasykai.api;

import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.injuries.Practice;
import com.fantasykai.query.InjuryCallRow;
import com.fantasykai.query.InjuryCallRow.Player;
import com.fantasykai.query.InjuryQueryRepository.PracticeDay;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StatLine;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * One week of hurt players.
 *
 * @param week      null when the season has no week left to show, and then there are no players
 * @param updatedAt when the newest of these calls was made. Null is that none have been: the week is from
 *                  before there were any, or the job has not run. It is never that nobody is hurt, since a
 *                  real week has dozens
 */
public record InjuryWeek(int season, Integer week, Instant updatedAt, List<Hurt> players) {

    /**
     * One hurt player, as the last pull saw him, or as he stood at kickoff once {@code lockedAt} is set.
     *
     * @param rosteredPct   percent of Sleeper's leagues that roster him, on the newest day we have up to his
     *                      game. Null is that Sleeper did not list him, never 0: the least it lists is 1
     * @param injury        the report's own words; null when no source says
     * @param status        RESERVE, OUT, DOUBTFUL, QUESTIONABLE or CLEARED; null when he has none yet
     * @param odds          from 0 to 1. Null is too early to say, or that we give him none; never 0
     * @param reason        what the odds rest on, or why there are none
     * @param note          the reason in words, where it is that he scores too little for odds. Null otherwise
     * @param cases         how many past players that is; 0 where it is a rule, such as Out. For a practice,
     *                      players for whom it was the last of the week, so early in one the odds are rougher
     * @param afterPractice null once a game status or a reserve list has settled it, and when
     *                      he scores too little for odds
     * @param practice      by the day we read the report, oldest first. nflverse puts a practice out a
     *                      while after it, so a day can still show the one before
     * @param ifHePlays     null in the playoffs, which have no projections
     * @param nextMan       null when his team's depth chart does not say, or he scores too little for odds
     * @param reportUrl     the league's own report for the week
     */
    public record Hurt(Player player, BigDecimal rosteredPct, String opponent, boolean home, Instant kickoff,
            String injury, InjuryOdds.Reason status, Double odds, InjuryOdds.Reason reason, String note, int cases,
            AfterPractice afterPractice, List<PracticeDay> practice, Plays ifHePlays, NextMan nextMan,
            String reportUrl, Instant updatedAt, Instant lockedAt) {}

    public record AfterPractice(Odds full, Odds limited, Odds none) {}

    public record Odds(double odds, int cases) {}

    /**
     * Under the caller's scoring.
     *
     * @param usual  his projection
     * @param points that after playing hurt; null when he scores too little for odds, since playing hurt was
     *               counted on the same players
     */
    public record Plays(double usual, Double points) {}

    /**
     * @param rosteredPct as the hurt player's
     * @param usual       his own projection; null when he has none
     * @param ifHeSits    what it becomes without the starter, the same on every row that names him. Null when
     *                    his own line is too thin to say, when the starter is on reserve and on no report, which
     *                    was never tested, and always for a receiver or a tight end: there his usual points are
     *                    the better guess
     * @param hurt        he is on the report himself
     */
    public record NextMan(Player player, BigDecimal rosteredPct, Double usual, Double ifHeSits, boolean hurt) {}

    static Hurt hurt(InjuryCallRow row, List<PracticeDay> practice, Map<Long, BigDecimal> rostered,
            ResolvedRuleset rules, String reportUrl) {
        InjuryRates rates = InjuryRates.load(row.rates());
        InjuryRates.Table table = InjuryOdds.afterPractice(rates, row.reason(), row.part());
        boolean lowUsual = row.reason() == InjuryOdds.Reason.LOW_USUAL;
        InjuryCallRow.NextMan next = row.nextMan();
        return new Hurt(row.player(), rostered.get(row.player().id()), row.opponent(), row.home(), row.kickoff(),
                row.injury(), row.status(), row.odds(), row.reason(), lowUsual ? note(rates) : null, row.cases(),
                table == null ? null : new AfterPractice(odds(table, Practice.FULL), odds(table, Practice.LIMITED),
                        odds(table, Practice.NONE)),
                practice,
                row.line() == null ? null
                        : new Plays(points(row.line(), 1.0, rules),
                                points(row.line(), lowUsual ? null : row.playsMultiplier(), rules)),
                next == null ? null : new NextMan(next.player(), rostered.get(next.player().id()),
                        points(next.line(), 1.0, rules), points(next.line(), next.multiplier(), rules), next.hurt()),
                reportUrl, row.generatedAt(), row.lockedAt());
    }

    /** Half PPR is said because the usual points beside it can be under other scoring, and over the line there. */
    private static String note(InjuryRates rates) {
        return "We only give odds for players who usually score "
                + BigDecimal.valueOf(rates.minUsual()).stripTrailingZeros().toPlainString()
                + " or more points in Half PPR.";
    }

    private static Odds odds(InjuryRates.Table table, Practice practice) {
        InjuryRates.Rate rate = table.after(practice);
        return new Odds(rate.rate(), rate.cases());
    }

    /** The multiplier is on every stat, before scoring, so a yardage bonus is earned or missed on the new line. */
    private static Double points(StatLine line, Double multiplier, ResolvedRuleset rules) {
        if (line == null || multiplier == null) {
            return null;
        }
        double[] stats = Arrays.stream(line.values()).map(value -> value * multiplier).toArray();
        return ScoringEngine.roundForDisplay(ScoringEngine.score(new StatLine(line.position(), stats), rules));
    }
}
