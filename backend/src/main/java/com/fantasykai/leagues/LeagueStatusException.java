package com.fantasykai.leagues;

/** A platform answered with a status nobody planned for. A provider that knows what one means says so instead. */
public class LeagueStatusException extends LeagueDataException {

    private final int status;

    public LeagueStatusException(int status) {
        super("The league platform answered " + status + ".");
        this.status = status;
    }

    public int status() {
        return status;
    }
}
