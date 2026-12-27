package com.fantasykai.leagues;

/** How many rounds a league's playoffs last. */
final class PlayoffRounds {

    private PlayoffRounds() {}

    /** Knockout: 4 teams play 2 rounds, and 6 play 3 with two of them resting in the first. None for fewer than two. */
    static int of(int teams) {
        return teams < 2 ? 0 : Integer.SIZE - Integer.numberOfLeadingZeros(teams - 1);
    }
}
