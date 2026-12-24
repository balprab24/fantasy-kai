package com.fantasykai.injuries;

/** How much a player did in the last practice his team reported. */
public enum Practice {

    FULL("Full Participation in Practice"),
    LIMITED("Limited Participation in Practice"),
    NONE("Did Not Participate In Practice");

    private final String source;

    Practice(String source) {
        this.source = source;
    }

    /**
     * @param source nflverse's {@code practice_status}
     * @return null when it says none of the three: blank, or a word nobody has measured. Never a guess
     */
    public static Practice of(String source) {
        for (Practice practice : values()) {
            if (source != null && practice.source.equalsIgnoreCase(source.strip())) {
                return practice;
            }
        }
        return null;
    }
}
