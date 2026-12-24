package com.fantasykai.query;

import com.fantasykai.injuries.BodyPart;
import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.Practice;
import com.fantasykai.scoring.StatLine;
import java.time.Instant;

/**
 * One stored call, with the two projected stat lines its multipliers are for.
 *
 * @param line     his own projection; null in the playoffs, which have none
 * @param nextMan  null when the depth chart did not say
 */
public record InjuryCallRow(Player player, String opponent, boolean home, Instant kickoff, String rates,
        String injury, BodyPart part, Practice last, InjuryOdds.Reason reason, Double odds, int cases,
        double playsMultiplier, StatLine line, NextMan nextMan, Instant generatedAt, Instant lockedAt) {

    public record Player(long id, String name, String position, String team) {}

    /** @param multiplier null when his own line was too thin to multiply */
    public record NextMan(Player player, boolean hurt, Double multiplier, StatLine line) {}
}
