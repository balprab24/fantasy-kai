package com.fantasykai.projection;

import java.util.List;

/**
 * What a player's past games say about his role and how well he plays it, each game weighted as his usual points weigh it.
 * docs/perf/week-signals-v2.md defines every term. Pure.
 *
 * @param snapShare  his share of the offense's plays, 0 to 1; null when no game has one
 * @param snapChange the same in his last two games, less the games before them; null with fewer than {@link #CHANGE_GAMES}
 * @param chances    what his chances were worth a game, in Half PPR
 * @param epaPerPlay expected points added on each play of his; null when he had none
 */
record RecentRole(Double snapShare, Double snapChange, double chances, Double epaPerPlay) {

    /** The effects were fitted with it, so it changes only with them. */
    private static final double HALF_LIFE_GAMES = 4;

    private static final int LAST_GAMES = 2;

    /** Two games to compare, and at least one to compare them with. */
    static final int CHANGE_GAMES = LAST_GAMES + 1;

    /**
     * One game he played.
     *
     * @param snapShare 0 to 1; null when nobody recorded it. A game with only special teams snaps is a 0
     * @param chances   what his chances were worth, in Half PPR; 0 when he had none
     * @param epa       over all his plays
     * @param plays     passes, sacks, carries and targets
     */
    record Game(Double snapShare, double chances, double epa, double plays) {}

    static double weight(int age) {
        return Math.pow(0.5, age / HALF_LIFE_GAMES);
    }

    /** @param newestFirst every game he has played, at least one */
    static RecentRole of(List<Game> newestFirst) {
        double weights = 0;
        double chances = 0;
        double epa = 0;
        double plays = 0;
        double snaps = 0;
        double snapWeights = 0;
        double before = 0;
        double beforeWeights = 0;
        double last = 0;
        int known = 0;
        for (int age = 0; age < newestFirst.size(); age++) {
            Game game = newestFirst.get(age);
            double weight = weight(age);
            weights += weight;
            chances += weight * game.chances();
            epa += weight * game.epa();
            plays += weight * game.plays();
            if (game.snapShare() != null) {
                snaps += weight * game.snapShare();
                snapWeights += weight;
                if (known++ < LAST_GAMES) {
                    last += game.snapShare() / LAST_GAMES;
                } else {
                    before += weight * game.snapShare();
                    beforeWeights += weight;
                }
            }
        }
        return new RecentRole(known == 0 ? null : snaps / snapWeights,
                known < CHANGE_GAMES ? null : last - before / beforeWeights, chances / weights,
                plays == 0 ? null : epa / plays);
    }
}
