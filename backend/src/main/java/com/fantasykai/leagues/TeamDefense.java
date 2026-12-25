package com.fantasykai.leagues;

/** A team defense among players. It has a team id and no player id, and a lineup is solved over one kind of id. */
public final class TeamDefense {

    static final String POSITION = "DST";

    private TeamDefense() {}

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
