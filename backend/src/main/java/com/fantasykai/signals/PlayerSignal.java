package com.fantasykai.signals;

import com.fantasykai.signals.WeekSignal.Skipped;

/**
 * One signal of one player's week: a multiplier on his usual stat line and what it was made from, or why there
 * is none.
 *
 * @param gameId     the game it is for. A projection for another game is not this one's to multiply
 * @param multiplier null when it was skipped
 * @param skipped    null when it was not
 * @param inputs     null when it was skipped
 */
public record PlayerSignal(long playerId, long gameId, WeekSignal signal, Double multiplier, Skipped skipped,
        SignalInputs inputs) {}
