package com.fantasykai.signals;

import com.fantasykai.projections.AvailabilityStatus;
import java.time.Instant;

/** What a signal's multiplier was made from. One kind for each {@link WeekSignal}. */
public sealed interface SignalInputs {

    /**
     * @param teamPoints       what the betting line says his team should score
     * @param recentTeamPoints the same over his recent games, the newest counting most
     */
    record Line(double teamPoints, double recentTeamPoints) implements SignalInputs {}

    /** A null is a value weather.gov did not give, never 0. */
    record Weather(Integer temp, Integer wind, Integer rainChance, Instant issuedAt) implements SignalInputs {}

    /**
     * @param missedWeek the week his team last played, without him
     * @param status     how he was listed for that game
     */
    record Back(int missedWeek, AvailabilityStatus status) implements SignalInputs {}

    /**
     * Who is out: a quarterback for anybody else, or a man of his own position whose work he gets.
     *
     * @param status how the teammate is listed for this game
     */
    record Teammate(long playerId, String name, String position, AvailabilityStatus status)
            implements SignalInputs {}
}
