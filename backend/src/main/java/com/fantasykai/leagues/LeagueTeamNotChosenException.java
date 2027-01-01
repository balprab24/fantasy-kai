package com.fantasykai.leagues;

/** The member has not said which team is theirs, and the page is about that team. A 409: they can say, and ask again. */
public class LeagueTeamNotChosenException extends RuntimeException {

    LeagueTeamNotChosenException() {
        super("Choose which team is yours first.");
    }
}
