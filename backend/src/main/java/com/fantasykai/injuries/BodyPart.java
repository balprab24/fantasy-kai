package com.fantasykai.injuries;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * The groups the odds are fitted by. A report's own words are free text ("right Shoulder", "Shoulder,
 * Knee"), so the first word that names a group decides.
 *
 * <p>The words are every one with ten or more cases on the 2015-2024 reports, and their near spellings.
 * Anything else is {@link #OTHER}, which has no odds of its own and uses the rates for every injury.
 */
public enum BodyPart {

    CONCUSSION("concussion", "head"),
    NECK("neck", "stinger"),
    SHOULDER("shoulder"),
    CHEST("chest", "pectoral", "collarbone"),
    RIBS("rib", "ribs"),
    ABDOMEN("abdomen", "core", "oblique"),
    BACK("back"),
    ELBOW("elbow", "forearm", "biceps", "triceps"),
    HAND("hand", "finger", "thumb", "wrist"),
    HIP("hip", "hips", "pelvis", "glute"),
    GROIN("groin"),
    HAMSTRING("hamstring", "hamstrings"),
    QUAD("quad", "quadricep", "quadriceps", "thigh"),
    KNEE("knee", "knees"),
    CALF("calf", "shin", "fibula", "tibia"),
    ACHILLES("achilles"),
    ANKLE("ankle", "ankles"),
    FOOT("foot", "feet", "toe", "heel"),
    ILLNESS("illness"),
    /** A day off, not an injury: he is on the report because he skipped practice. */
    REST("rest", "resting"),
    /** Listed as not injury related, for no reason given or a personal one. */
    NOT_INJURY("personal"),
    OTHER;

    private static final Map<String, BodyPart> BY_WORD = byWord();

    private final String[] words;

    BodyPart(String... words) {
        this.words = words;
    }

    private static Map<String, BodyPart> byWord() {
        Map<String, BodyPart> byWord = new HashMap<>();
        for (BodyPart part : values()) {
            for (String word : part.words) {
                byWord.put(word, part);
            }
        }
        return Map.copyOf(byWord);
    }

    public static BodyPart of(String injury) {
        if (injury == null) {
            return OTHER;
        }
        String text = injury.toLowerCase(Locale.ROOT);
        for (String word : text.split("[^a-z]+")) {
            BodyPart part = BY_WORD.get(word);
            if (part != null) {
                return part;
            }
        }
        return text.contains("not injury related") ? NOT_INJURY : OTHER;
    }
}
