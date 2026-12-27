package com.fantasykai.ingest;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.apache.commons.csv.CSVRecord;

/**
 * Counts what each offense did in each regular-season game, from nflverse's play-by-play in the order it was played.
 * The backtest counts with this class too, so what is stored is what was graded (docs/perf/streamers-factors.md).
 */
public final class PlayCounter {

    /** Every source column it reads. */
    static final Set<String> COLUMNS = Set.of("season_type", "game_id", "posteam", "down", "fixed_drive", "play_type",
            "qb_dropback", "qb_hit", "sack", "game_seconds_remaining", "qtr", "score_differential", "yardline_100", "ydstogo");

    private static final Set<String> SNAPS = Set.of("run", "pass");
    private static final Set<String> CHOICES = Set.of("run", "pass", "field_goal", "punt");

    /** The opponent's 37 or closer: a kick of about 55 yards. */
    public static final int RANGE = 37;

    /** More than this between two snaps is a stoppage, or a clock somebody corrected. */
    private static final int LONGEST_GAP = 60;

    public record Side(String game, String team) {}

    public static final class Counts {
        private int dropbacks;
        private int pressured;
        private int gaps;
        private int seconds;
        private final Map<String, int[]> fourths = new TreeMap<>();

        public int dropbacks() {
            return dropbacks;
        }

        /** Dropbacks where he was hit or sacked. A sack is not always marked as a hit too. */
        public int pressured() {
            return pressured;
        }

        public int gaps() {
            return gaps;
        }

        public int seconds() {
            return seconds;
        }

        /** Fourth downs in range by situation: how many, and how many of them were not kicked. */
        public Map<String, int[]> fourths() {
            return fourths;
        }
    }

    private final Map<Side, Counts> counts = new LinkedHashMap<>();
    private Side side;
    private String drive;
    private int clock;

    public void add(CSVRecord play) {
        String team = CsvValues.text(play, "posteam");
        BigDecimal down = CsvValues.decimal(play, "down");
        if (!"REG".equals(CsvValues.text(play, "season_type")) || team == null || down == null) {
            return;
        }
        Side now = new Side(CsvValues.text(play, "game_id"), team);
        Counts of = counts.computeIfAbsent(now, s -> new Counts());
        // A play a penalty wiped out is a no_play, and a kneel or a spike has a type of its own.
        String type = CsvValues.text(play, "play_type");
        boolean snap = type != null && SNAPS.contains(type);
        if (down.intValue() == 4 && type != null && CHOICES.contains(type)
                && CsvValues.shortValue(play, "yardline_100") <= RANGE) {
            int[] tally = of.fourths.computeIfAbsent(situation(play), s -> new int[2]);
            tally[0]++;
            tally[1] += snap ? 1 : 0;
        }
        if (snap && CsvValues.shortValue(play, "qb_dropback") == 1) {
            of.dropbacks++;
            if (CsvValues.shortValue(play, "qb_hit") == 1 || CsvValues.shortValue(play, "sack") == 1) {
                of.pressured++;
            }
        }
        boolean close = snap && CsvValues.shortValue(play, "qtr") <= 3
                && Math.abs(CsvValues.shortValue(play, "score_differential")) <= 8;
        String driving = CsvValues.text(play, "fixed_drive");
        int left = CsvValues.shortValue(play, "game_seconds_remaining");
        if (close && now.equals(side) && driving != null && driving.equals(drive) && clock - left >= 0
                && clock - left <= LONGEST_GAP) {
            of.gaps++;
            of.seconds += clock - left;
        }
        side = close ? now : null;
        drive = driving;
        clock = left;
    }

    private static String situation(CSVRecord play) {
        int toGo = CsvValues.shortValue(play, "ydstogo");
        int yard = CsvValues.shortValue(play, "yardline_100");
        boolean late = CsvValues.shortValue(play, "qtr") >= 4;
        return (toGo <= 1 ? "1" : toGo <= 2 ? "2" : toGo <= 5 ? "3-5" : "6+") + (yard <= 5 ? " near" : yard <= 20 ? " mid" : " far")
                + (!late ? " early" : CsvValues.shortValue(play, "score_differential") <= -4 ? " chasing" : " late");
    }

    public Map<Side, Counts> counts() {
        return counts;
    }
}
