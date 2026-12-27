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

    /**
     * From his past games, the newest counting most. A null is one that does not count at his position, or that nobody
     * knows.
     *
     * @param snapShare        his share of the offense's snaps, 0 to 1
     * @param typicalSnapShare what a player at his position with his usual points has; null when {@code snapShare} is
     * @param snapChange       his share in his last two games, less the games before them
     * @param chancesRatio     what his chances were worth over what he usually makes: 1.1 is 10% more
     */
    record Role(Double snapShare, Double typicalSnapShare, Double snapChange, Double chancesRatio)
            implements SignalInputs {}

    /**
     * @param perPlay expected points added on each pass, sack, carry and target of his
     * @param typical what a player at his position with his usual points has
     */
    record Epa(double perPlay, double typical) implements SignalInputs {}
}
