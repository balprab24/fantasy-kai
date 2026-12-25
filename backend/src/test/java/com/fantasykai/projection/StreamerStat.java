package com.fantasykai.projection;

/**
 * Every kicking and team-defense stat a league can score, for {@link StreamerBacktest}. Research only: the
 * application scores neither, and {@code StatKey} is still the only place a stat it can score is named.
 */
enum StreamerStat {
    FG_MADE_0_19, FG_MADE_20_29, FG_MADE_30_39, FG_MADE_40_49, FG_MADE_50_59, FG_MADE_60_PLUS,
    // A blocked kick is a miss, as Sleeper counts it.
    FG_MISSED_0_19, FG_MISSED_20_29, FG_MISSED_30_39, FG_MISSED_40_49, FG_MISSED_50_59, FG_MISSED_60_PLUS,
    /** Yards of made field goals, and the part of each past 30. */
    FG_YARDS, FG_YARDS_OVER_30,
    PAT_MADE, PAT_MISSED,

    SACKS, INTERCEPTIONS, FUMBLES_RECOVERED, FUMBLES_FORCED,
    /** Interceptions and fumbles returned for a touchdown. */
    DEFENSE_TD,
    RETURN_TD, SAFETIES, BLOCKED_KICKS,
    /** The opponent's score, less 6 for each touchdown its defense scored and 2 for each safety. */
    POINTS_ALLOWED,
    YARDS_ALLOWED;

    public static final int COUNT = values().length;

    /** Distances share one order: 0-19, 20-29, 30-39, 40-49, 50-59, 60 and up. */
    public static final int DISTANCES = 6;

    public static StreamerStat madeFrom(int distance) {
        return values()[FG_MADE_0_19.ordinal() + distance];
    }

    public static StreamerStat missedFrom(int distance) {
        return values()[FG_MISSED_0_19.ordinal() + distance];
    }
}
