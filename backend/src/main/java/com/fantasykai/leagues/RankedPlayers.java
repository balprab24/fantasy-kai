package com.fantasykai.leagues;

import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.scoring.StatLine;
import java.util.List;

/**
 * What Rankings says of every quarterback, back, receiver and tight end, for a league's pages. Rankings itself answers,
 * so a player cannot have one number there and another here.
 */
public interface RankedPlayers {

    /**
     * One line of this week's board. Points are unrounded.
     *
     * @param ranked          whether the board ranks him: not Out, not on a reserve list, not a backup quarterback
     * @param usual           his usual stat line, before anything about this week
     * @param snapShare       his share of the snaps lately, as the board shows it; null when it has none
     * @param startingInstead who starts instead of him, for a quarterback who does not
     * @param outOnSleeper    only Sleeper has him out so far
     */
    record Line(long playerId, double points, boolean ranked, StatLine usual, Double snapShare,
            String startingInstead, boolean outOnSleeper) {}

    /** One line of a season's ranking, best first. {@code points} is unrounded. */
    record SeasonLine(long playerId, String name, String position, String team, int games, double points,
            int positionRank) {

        double perGame() {
            return games == 0 ? 0 : points / games;
        }
    }

    /** Empty when Rankings has nothing for that week yet. */
    List<Line> week(SeasonWeek week, long profileId, long userId);

    List<SeasonLine> season(int season, long profileId, long userId);
}
