package com.fantasykai.query;

import com.fantasykai.injuries.BodyPart;
import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.Practice;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.scoring.StatLine;
import java.time.Instant;

/**
 * One stored call, with the two projected stat lines its multipliers are for.
 *
 * @param status   what his team or a reserve list says of him; null when neither has said
 * @param line     his own projection; null in the playoffs, which have none
 * @param nextMan  null when the depth chart did not say, or he has no odds for want of usual points
 */
public record InjuryCallRow(Player player, String opponent, boolean home, Instant kickoff, String rates,
        String injury, BodyPart part, Practice last, AvailabilityStatus status, InjuryOdds.Reason reason,
        Double odds, int cases, double playsMultiplier, StatLine line, NextMan nextMan, Instant generatedAt,
        Instant lockedAt) {

    public record Player(long id, String name, String position, String team) {}

    /** @param multiplier null when he is named without a number */
    public record NextMan(Player player, boolean hurt, Double multiplier, StatLine line) {}
}
