package com.fantasykai.query;

/**
 * SQL about where a game is really played, for anything that reads {@code games.stadium_id}. A
 * constant, so a query may include it: nothing here comes from a request.
 */
public final class VenueSql {

    /**
     * True for a game nflverse files under the wrong stadium. It puts some games abroad under the
     * home team's own, marked Neutral. A team is only at a neutral site in its own stadium in a
     * Super Bowl, so anything else is abroad. Checked on every Neutral game at one of these
     * stadiums since 2010: 8 abroad, 8 moved within the country, and the Super Bowls, all told
     * apart. The game is {@code g}.
     */
    public static final String FILED_AT_HOME_BUT_ABROAD = """
            (g.location = 'Neutral' AND g.season_type IS DISTINCT FROM 'SB'
             AND EXISTS (SELECT 1 FROM games h
                          WHERE h.season = g.season AND h.home_team_id = g.home_team_id
                            AND h.stadium_id = g.stadium_id AND h.location = 'Home'))""";

    private VenueSql() {}
}
