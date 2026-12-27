package com.fantasykai.leagues;

/**
 * The league exists, and the platform shows it only to its members.
 *
 * <p>Shown as a 403 and never as the 401 ESPN sends: to our own site a 401 means the member's session has expired.
 */
public class LeaguePrivateException extends RuntimeException {

    public LeaguePrivateException() {
        super("This league is private.");
    }
}
