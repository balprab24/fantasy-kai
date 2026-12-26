package com.fantasykai.signals;

/**
 * What can move a player's usual stat line for one week, in the order it is applied. The one place a
 * week signal is named: the constant is also {@code player_week_signal.signal} and the API's name for it.
 *
 * <p>Not {@code SignalKey}'s (north-star 3.3). Those are blended by a recipe's weights into a score. These
 * are multipliers on a stat line, applied one after another in this order, and no recipe weights them.
 *
 * <p>The order is part of the numbers. What a signal is worth is the score after it less the score
 * before it, so another order would share the same total out differently.
 */
public enum WeekSignal {
    /** What the betting line says his team should score, against what it was due to in his recent games. */
    LINE,
    /** Wind, cold, and rain or snow, where they can reach the field. */
    WEATHER,
    /** His first game since missing his team's last one hurt. */
    BACK,
    /** His quarterback is out, or the man whose work he gets is. */
    TEAMMATE,
    /** How much he is on the field, whether that has just changed, and what his chances were worth. */
    ROLE,
    /** Expected points added on his own plays, against what is typical for what he scores. */
    EPA;

    /** Why a signal could not be worked out. Stored by name in {@code player_week_signal.skipped}. */
    public enum Skipped {
        /** No betting line is out for the game. */
        NO_LINE,
        /** weather.gov has no forecast for it: too far off, or not in the United States. */
        NO_FORECAST,
        /** The roof moves, and nobody has said it will be open. */
        ROOF_UNKNOWN,
        /** His team's last game is not all stored, so nobody can say whether he missed it hurt. */
        LAST_GAME_UNKNOWN,
        /** No injury calls have been made for the week, so nobody can say who is out. */
        INJURIES_UNKNOWN,
        /** The snaps, plays or expected stats of a game he played are not stored. */
        GAMES_UNKNOWN
    }
}
