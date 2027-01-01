package com.fantasykai.leagues;

/** A sync of a league that came from a file: there is nowhere to read it again from. */
public class LeagueFromFileException extends RuntimeException {

    public LeagueFromFileException() {
        super("This league came from a file, so it can't sync by itself. Upload a new file to refresh it.");
    }
}
