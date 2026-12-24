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
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

/**
 * One week of hurt players.
 *
 * @param week      null when the season has no week left to show, and then there are no players
 * @param updatedAt when the newest of these calls was made. Null is that none have been: the week is from
 *                  before there were any, or the job has not run. It is never that nobody is hurt, since a
 *                  real week has dozens (70 on 2026-12-24)
 */
public record InjuryWeek(int season, Integer week, Instant updatedAt, List<Hurt> players) {

    /**
     * One hurt player, as the last pull saw him, or as he stood at kickoff once {@code lockedAt} is set.
     *
     * @param injury        the report's own words; null when no source says
     * @param odds          from 0 to 1. Null is too early to say, never 0
     * @param reason        what the odds rest on
     * @param cases         how many past players that is; 0 where it is a rule, such as Out. For a practice,
     *                      players for whom it was the last of the week, so early in one the odds are rougher
     * @param afterPractice null once a game status or a reserve list has settled it
     * @param practice      by the day we read the report, oldest first. nflverse puts a practice out a
     *                      while after it, so a day can still show the one before
     * @param ifHePlays     null in the playoffs, which have no projections
     * @param nextMan       null when his team's depth chart does not say
     * @param reportUrl     the league's own report for the week
     */
    public record Hurt(Player player, String opponent, boolean home, Instant kickoff, String injury, Double odds,
            InjuryOdds.Reason reason, int cases, AfterPractice afterPractice, List<PracticeDay> practice,
            Plays ifHePlays, NextMan nextMan, String reportUrl, Instant updatedAt, Instant lockedAt) {}

    public record AfterPractice(Odds full, Odds limited, Odds none) {}

    public record Odds(double odds, int cases) {}

    /** {@code usual} is his projection; {@code points} is that after playing hurt. Under the caller's scoring. */
    public record Plays(double usual, double points) {}

    /**
     * @param usual    his own projection; null when he has none
     * @param ifHeSits what it becomes without the starter; null when his own line is too thin to say
     * @param hurt     he is on the report himself
     */
    public record NextMan(Player player, Double usual, Double ifHeSits, boolean hurt) {}

    static Hurt hurt(InjuryCallRow row, List<PracticeDay> practice, ResolvedRuleset rules, String reportUrl) {
        InjuryRates.Table table = InjuryOdds.afterPractice(InjuryRates.load(row.rates()), row.reason(), row.part());
        InjuryCallRow.NextMan next = row.nextMan();
        return new Hurt(row.player(), row.opponent(), row.home(), row.kickoff(), row.injury(), row.odds(),
                row.reason(), row.cases(),
                table == null ? null : new AfterPractice(odds(table, Practice.FULL), odds(table, Practice.LIMITED),
                        odds(table, Practice.NONE)),
                practice,
                row.line() == null ? null
                        : new Plays(points(row.line(), 1.0, rules), points(row.line(), row.playsMultiplier(), rules)),
                next == null ? null : new NextMan(next.player(), points(next.line(), 1.0, rules),
                        points(next.line(), next.multiplier(), rules), next.hurt()),
                reportUrl, row.generatedAt(), row.lockedAt());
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
