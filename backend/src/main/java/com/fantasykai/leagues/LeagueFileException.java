package com.fantasykai.leagues;

/** A file a member uploaded that is not a league we can read. The message says what is wrong, never what is in it. */
public class LeagueFileException extends RuntimeException {

    private final boolean tooLarge;

    private LeagueFileException(String message, boolean tooLarge) {
        super(message);
        this.tooLarge = tooLarge;
    }

    static LeagueFileException unreadable(String message) {
        return new LeagueFileException(message, false);
    }

    static LeagueFileException tooLarge(int maxBytes) {
        return new LeagueFileException("That file is larger than " + maxBytes / 1_048_576 + " MB.", true);
    }

    public boolean isTooLarge() {
        return tooLarge;
    }
}
