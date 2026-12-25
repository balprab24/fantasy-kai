package com.fantasykai.projection;

import static com.fantasykai.projection.StreamerData.n;
import static com.fantasykai.projection.StreamerData.today;

import com.fantasykai.projection.StreamerData.Slot;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;
import java.util.zip.GZIPInputStream;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;

/** What each offense did in each game, counted from nflverse's play-by-play. docs/perf/streamers-factors.md defines it. */
final class StreamerPlays {

    /** The opponent's 37 or closer: a kick of about 55 yards. */
    static final double RANGE = 37;
    private static final Set<String> SNAPS = Set.of("run", "pass");
    private static final Set<String> CHOICES = Set.of("run", "pass", "field_goal", "punt");
    private static final Set<String> STALLED = Set.of("Field goal", "Missed field goal", "Punt", "Turnover on downs");

    /** Fourth downs in range by situation, and how many of them were not kicked. */
    static final class Offense {
        final Map<String, int[]> fourths = new HashMap<>();
        int reached;
        int stalled;
        int dropbacks;
        int pressured;
        int gaps;
        double seconds;
    }

    private record Drive(String game, String number, String team) {}

    final Map<Slot, Offense> offenses = new HashMap<>();
    /** The gamebook's weather note, by game. */
    final Map<String, String> notes = new HashMap<>();

    static StreamerPlays load(Path cache, int from, int to) {
        List<StreamerPlays> seasons = IntStream.rangeClosed(from, to).parallel().mapToObj(season -> {
            Path file = cache.resolve("play_by_play_" + season + ".csv.gz");
            try (CSVParser plays = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get().parse(
                    new InputStreamReader(new GZIPInputStream(Files.newInputStream(file), 1 << 16),
                            StandardCharsets.UTF_8))) {
                return read(plays);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }).toList();
        StreamerPlays all = new StreamerPlays();
        seasons.forEach(s -> {
            all.offenses.putAll(s.offenses);
            all.notes.putAll(s.notes);
        });
        return all;
    }

    /** In the order they were played, as the file has them. */
    static StreamerPlays read(Iterable<CSVRecord> plays) {
        StreamerPlays all = new StreamerPlays();
        Map<Drive, String> reached = new HashMap<>();
        Map<Drive, Slot> whose = new HashMap<>();
        Drive before = null;
        double clock = 0;
        for (CSVRecord r : plays) {
            if (!"REG".equals(r.get("season_type"))) {
                continue;
            }
            all.notes.putIfAbsent(r.get("game_id"), r.get("weather"));
            if (r.get("posteam").isBlank() || r.get("down").isBlank() || "NA".equals(r.get("down"))) {
                continue;
            }
            Slot slot = new Slot((int) n(r, "season"), (int) n(r, "week"), today(r.get("posteam")));
            Offense offense = all.offenses.computeIfAbsent(slot, s -> new Offense());
            Drive drive = new Drive(r.get("game_id"), r.get("fixed_drive"), r.get("posteam"));
            String type = r.get("play_type");
            boolean inRange = n(r, "yardline_100") <= RANGE;
            if (inRange) {
                reached.put(drive, r.get("fixed_drive_result"));
                whose.put(drive, slot);
            }
            if (inRange && n(r, "down") == 4 && CHOICES.contains(type)) {
                int[] tally = offense.fourths.computeIfAbsent(situation(r), s -> new int[2]);
                tally[0]++;
                tally[1] += SNAPS.contains(type) ? 1 : 0;
            }
            if (n(r, "qb_dropback") == 1 && SNAPS.contains(type)) {
                offense.dropbacks++;
                offense.pressured += n(r, "qb_hit") == 1 || n(r, "sack") == 1 ? 1 : 0;
            }
            double now = n(r, "game_seconds_remaining");
            boolean counts = SNAPS.contains(type) && n(r, "qtr") <= 3 && Math.abs(n(r, "score_differential")) <= 8;
            if (counts && drive.equals(before) && clock - now >= 0 && clock - now <= 60) {
                offense.gaps++;
                offense.seconds += clock - now;
            }
            before = counts ? drive : null;
            clock = now;
        }
        reached.forEach((drive, result) -> {
            Offense offense = all.offenses.get(whose.get(drive));
            offense.reached++;
            offense.stalled += STALLED.contains(result) ? 1 : 0;
        });
        return all;
    }

    private static String situation(CSVRecord r) {
        double toGo = n(r, "ydstogo");
        double yard = n(r, "yardline_100");
        boolean late = n(r, "qtr") >= 4;
        return (toGo <= 1 ? "1" : toGo <= 2 ? "2" : toGo <= 5 ? "3-5" : "6+") + (yard <= 5 ? " near" : yard <= 20 ? " mid" : " far")
                + (!late ? " early" : n(r, "score_differential") <= -4 ? " chasing" : " late");
    }

    /** The league's rate in each situation over the weeks it is given, the newest last season's worth. */
    static final class League {
        private final List<Map<String, int[]>> weeks = new ArrayList<>();
        private final List<Integer> seasons = new ArrayList<>();
        private Map<String, double[]> tally = Map.of();

        void add(int season, List<Offense> week) {
            Map<String, int[]> sum = new HashMap<>();
            week.forEach(o -> o.fourths.forEach((s, t) -> {
                int[] at = sum.computeIfAbsent(s, k -> new int[2]);
                at[0] += t[0];
                at[1] += t[1];
            }));
            weeks.add(sum);
            seasons.add(season);
            Map<String, double[]> now = new HashMap<>();
            for (int i = 0; i < weeks.size(); i++) {
                if (seasons.get(i) >= season - 1) {
                    weeks.get(i).forEach((s, t) -> {
                        double[] at = now.computeIfAbsent(s, k -> new double[2]);
                        at[0] += t[0];
                        at[1] += t[1];
                    });
                }
            }
            tally = now;
        }

        /** How many more times this offense went for it than the league would have. */
        double above(Offense offense) {
            return offense.fourths.entrySet().stream().sorted(Map.Entry.comparingByKey()).mapToDouble(e -> {
                double[] league = tally.get(e.getKey());
                return e.getValue()[1] - e.getValue()[0] * league[1] / league[0];
            }).sum();
        }
    }
}
