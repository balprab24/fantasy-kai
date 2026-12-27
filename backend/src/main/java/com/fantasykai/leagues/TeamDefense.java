package com.fantasykai.leagues;

import java.util.regex.Pattern;

/** A team defense among players. It has a team id and no player id, and a lineup is solved over one kind of id. */
public final class TeamDefense {

    static final String POSITION = "DST";

    /** How a stored roster names a defense: by its team, {@code "CLE"}. A player's id on any platform is a number. */
    private static final Pattern TEAM = Pattern.compile("[A-Z]{2,3}");

    private TeamDefense() {}

    static boolean isOne(String externalPlayerId) {
        return TEAM.matcher(externalPlayerId).matches();
    }

    /** Below zero, where no player is. */
    static long candidate(int teamId) {
        return -(long) teamId;
    }

    /** Null for a defense: it has no page to link to. */
    static Long playerId(long candidate) {
        return candidate < 0 ? null : candidate;
    }

    /** What a member's roster calls it. */
    static String name(String externalPlayerId) {
        return externalPlayerId + " D/ST";
    }
}
