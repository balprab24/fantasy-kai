package com.fantasykai.projection;

import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.streamers.StreamerForm;
import com.fantasykai.streamers.StreamerForm.Kicks;
import com.fantasykai.streamers.StreamerForm.Matchup;
import com.fantasykai.streamers.StreamerForm.TeamGame;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Consumer;
import java.util.function.ToDoubleFunction;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Every regular-season game since 2014 as a defense and a kicker played it, from nflverse files alone, and who
 * was drafted, from Fantasy Football Calculator. {@code scripts/backtest.sh streamers-*} fills the cache.
 *
 * <p>It reads them two ways. {@code streamers-v1} was graded with four mistakes in it (docs/perf/streamers.md, "What the
 * method section got wrong"), so that way is kept, and its published reports can still be made again. With {@code
 * fixed}, a wind nobody recorded is not known and not calm, an offense that returns its own fumble earns its defense
 * nothing, a punter filling in is not a kicker, and names match across accents and nicknames.
 */
final class StreamerData {

    static final int HISTORY = 2014;
    static final int DRAFTED = 12;
    private static final List<String> FORMATS = List.of("standard", "half-ppr", "ppr");
    private static final String[] DISTANCES = {"0_19", "20_29", "30_39", "40_49", "50_59", "60_"};
    /** The stats files carry a team's name today; the schedule and the drafts carry the one it had. */
    private static final Map<String, String> TODAY =
            Map.of("SD", "LAC", "OAK", "LV", "STL", "LA", "LAR", "LA", "JAC", "JAX", "WSH", "WAS");
    private static final Set<String> OFFENSE = Set.of("QB", "RB", "WR", "TE", "OL");

    record Slot(int season, int week, String team) {}

    /** One team's side of a game's schedule row. */
    record Side(String opponent, double opponentPoints, Matchup matchup) {}

    /** @param inputs in the model's order @param line what happened */
    record Row(Slot slot, String name, double[] inputs, double[] line) {}

    final List<String> files = new ArrayList<>();
    final Map<Slot, Side> sides = new HashMap<>();
    final Map<Integer, Integer> weeksPlayed = new TreeMap<>();
    /** Season to the first twelve by draft position, best first. */
    final Map<Integer, List<String>> draftedDefenses = new TreeMap<>();
    final Map<Integer, List<String>> draftedKickers = new TreeMap<>();
    /** The other reading of "drafted": the twelve taken in the most drafts. */
    final Map<Integer, List<String>> mostDrafted = new TreeMap<>();
    final Map<Slot, TeamGame> games = new HashMap<>();
    final Map<Slot, Map<String, Kicks<String>>> kicks = new HashMap<>();
    /** With {@code fixed}: touchdowns a team scored on the other one's fumbles. */
    private final Map<Slot, Double> fumbleTouchdowns = new HashMap<>();
    private final boolean fixed;
    private Map<String, String> notes = Map.of();
    /** What {@code fixed} changed, for the report. */
    int windUnknown;
    int windFilled;
    int ownFumbles;
    int fillIns;

    private StreamerData(boolean fixed) {
        this.fixed = fixed;
    }

    static StreamerData empty() {
        return new StreamerData(true);
    }

    static StreamerData load(Path cache, int to, boolean fixed) throws IOException {
        return load(cache, to, fixed, Map.of());
    }

    /** @param notes play-by-play's weather note by game, which has the wind where {@code games.csv} lost it */
    static StreamerData load(Path cache, int to, boolean fixed, Map<String, String> notes) throws IOException {
        StreamerData data = new StreamerData(fixed);
        data.notes = notes;
        data.schedule(cache.resolve("games.csv"), to);
        for (int season = HISTORY; season <= to; season++) {
            data.players(cache.resolve("stats_player_week_" + season + ".csv"));
            data.teams(cache.resolve("stats_team_week_" + season + ".csv"));
        }
        for (int season = 2018; season <= to; season++) {
            data.draftedDefenses.put(season, data.drafted(cache, "DEF", season, "team", false));
            data.mostDrafted.put(season, data.drafted(cache, "DEF", season, "team", true));
            data.draftedKickers.put(season, data.drafted(cache, "PK", season, "name", false));
        }
        return data;
    }

    static String today(String team) {
        return TODAY.getOrDefault(team, team);
    }

    /** A name as both sources can agree on it. */
    static String plain(String name) {
        return name.toLowerCase(Locale.ROOT).replaceAll("\\b(jr|sr|ii|iii|iv)\\b", "").replaceAll("[^a-z]", "");
    }

    private String name(String name) {
        if (!fixed) {
            return plain(name);
        }
        String same = plain(Normalizer.normalize(name, Normalizer.Form.NFD));
        return "mikebadgley".equals(same) ? "michaelbadgley" : same;
    }

    static double n(CSVRecord r, String column) {
        double value = NflverseExtras.number(r.get(column));
        return Double.isNaN(value) ? 0 : value;
    }

    // ---- reading ---------------------------------------------------------------------

    private void schedule(Path file, int to) throws IOException {
        Map<Integer, Map<Integer, Boolean>> finished = new TreeMap<>();
        each(file, r -> {
            int season = Integer.parseInt(r.get("season"));
            if (season < HISTORY || season > to || !"REG".equals(r.get("game_type"))) {
                return;
            }
            int week = Integer.parseInt(r.get("week"));
            boolean played = !Double.isNaN(NflverseExtras.number(r.get("home_score")));
            finished.computeIfAbsent(season, s -> new TreeMap<>()).merge(week, played, Boolean::logicalAnd);
            if (!played) {
                return;
            }
            double spread = Double.parseDouble(r.get("spread_line"));
            double total = Double.parseDouble(r.get("total_line"));
            boolean indoors = "dome".equals(r.get("roof")) || "closed".equals(r.get("roof"));
            boolean neutral = "Neutral".equals(r.get("location"));
            String home = today(r.get("home_team"));
            String away = today(r.get("away_team"));
            double wind = n(r, "wind");
            if (fixed && !indoors && Double.isNaN(NflverseExtras.number(r.get("wind")))) {
                Integer noted = notes.isEmpty() ? null
                        : SignalData.weather("", "", notes.getOrDefault(r.get("game_id"), "")).wind();
                wind = noted == null ? Double.NaN : noted;
                if (noted == null) {
                    windUnknown++;
                } else {
                    windFilled++;
                }
            }
            sides.put(new Slot(season, week, home), new Side(away, n(r, "away_score"),
                    new Matchup(!neutral, spread, total, indoors, wind)));
            sides.put(new Slot(season, week, away), new Side(home, n(r, "home_score"),
                    new Matchup(false, -spread, total, indoors, wind)));
        });
        finished.forEach((season, weeks) -> {
            int last = 0;
            while (weeks.getOrDefault(last + 1, false)) {
                last++;
            }
            weeksPlayed.put(season, last);
        });
    }

    private void teams(Path file) throws IOException {
        Map<Slot, CSVRecord> rows = new HashMap<>();
        each(file, r -> {
            if ("REG".equals(r.get("season_type"))) {
                rows.put(slot(r), r);
            }
        });
        rows.forEach((slot, r) -> {
            Side side = sides.get(slot);
            if (side == null) {
                return; // a week that is not over
            }
            Slot opponent = new Slot(slot.season(), slot.week(), side.opponent());
            CSVRecord them = rows.get(opponent);
            if (them == null) {
                throw new IllegalStateException("no opponent row for " + slot);
            }
            double[] line = new double[StreamerStat.COUNT];
            line[SACKS.ordinal()] = n(r, "def_sacks");
            line[INTERCEPTIONS.ordinal()] = n(r, "def_interceptions");
            line[FUMBLES_RECOVERED.ordinal()] = n(r, "fumble_recovery_opp");
            line[FUMBLES_FORCED.ordinal()] = n(r, "def_fumbles_forced");
            line[DEFENSE_TD.ordinal()] = defenseTouchdowns(slot, r);
            line[RETURN_TD.ordinal()] = n(r, "special_teams_tds");
            line[SAFETIES.ordinal()] = n(r, "def_safeties");
            line[BLOCKED_KICKS.ordinal()] = n(r, "def_punt_blocks") + n(r, "def_pat_blocks") + n(r, "def_fg_blocks");
            line[POINTS_ALLOWED.ordinal()] =
                    side.opponentPoints() - 6 * defenseTouchdowns(opponent, them) - 2 * n(them, "def_safeties");
            line[YARDS_ALLOWED.ordinal()] =
                    n(them, "passing_yards") - Math.abs(n(them, "sack_yards_lost")) + n(them, "rushing_yards");
            games.put(slot, TeamGame.of(line, n(r, "sacks_suffered"), n(r, "passing_interceptions"),
                    n(r, "passing_yards") - Math.abs(n(r, "sack_yards_lost")), n(r, "passing_tds"), n(r, "attempts")));
        });
    }

    private double defenseTouchdowns(Slot slot, CSVRecord r) {
        return n(r, "def_tds") + (fixed ? fumbleTouchdowns.getOrDefault(slot, 0.0) : n(r, "fumble_recovery_tds"));
    }

    private static Slot slot(CSVRecord r) {
        return new Slot(Integer.parseInt(r.get("season")), Integer.parseInt(r.get("week")), today(r.get("team")));
    }

    /** Kicks, and with {@code fixed} who returned whose fumble, by {@code KickingDefenseIngestor}'s rule. */
    private void players(Path file) throws IOException {
        each(file, r -> {
            if (!"REG".equals(r.get("season_type"))) {
                return;
            }
            if (fixed && n(r, "fumble_recovery_tds") > 0) {
                if (n(r, "fumble_recovery_opp") > 0 || !OFFENSE.contains(r.get("position_group"))) {
                    fumbleTouchdowns.merge(slot(r), n(r, "fumble_recovery_tds"), Double::sum);
                } else {
                    ownFumbles++;
                }
            }
            if (n(r, "fg_att") + n(r, "pat_att") == 0) {
                return;
            }
            boolean kicker = !fixed || "K".equals(r.get("position"));
            if (!kicker) {
                fillIns++;
            }
            double[] line = new double[StreamerStat.COUNT];
            for (int d = 0; d < DISTANCES.length; d++) {
                line[madeFrom(d).ordinal()] = n(r, "fg_made_" + DISTANCES[d]);
                line[missedFrom(d).ordinal()] = n(r, "fg_missed_" + DISTANCES[d]);
            }
            for (String yards : r.get("fg_blocked_list").split(";")) {
                if (!yards.isBlank() && !"NA".equals(yards)) {
                    line[missedFrom(StreamerStat.distance(Double.parseDouble(yards))).ordinal()]++;
                }
            }
            for (String yards : r.get("fg_made_list").split(";")) {
                if (!yards.isBlank() && !"NA".equals(yards)) {
                    line[FG_YARDS.ordinal()] += Double.parseDouble(yards);
                    line[FG_YARDS_OVER_30.ordinal()] += Math.max(0, Double.parseDouble(yards) - 30);
                }
            }
            line[PAT_MADE.ordinal()] = n(r, "pat_made");
            line[PAT_MISSED.ordinal()] = n(r, "pat_att") - n(r, "pat_made");
            kicks.computeIfAbsent(slot(r), s -> new TreeMap<>()).put(name(r.get("player_display_name")),
                    new Kicks<>(name(r.get("player_display_name")), kicker, line));
        });
    }

    private List<String> drafted(Path cache, String position, int season, String key, boolean byCount)
            throws IOException {
        Map<String, double[]> picks = new TreeMap<>();
        for (String format : FORMATS) {
            Path file = cache.resolve("adp_%s_%s_%d.json".formatted(format, position, season));
            byte[] bytes = Files.readAllBytes(file);
            JsonNode root = JsonMapper.shared().readTree(bytes);
            if (!"Success".equals(root.path("status").asString(""))) {
                throw new IOException(file + " is not a draft list");
            }
            for (JsonNode player : root.path("players")) {
                String who = "team".equals(key) ? today(player.path("team").asString(""))
                        : name(player.path("name").asString(""));
                double times = player.path("times_drafted").asDouble(0);
                double[] sum = picks.computeIfAbsent(who, w -> new double[2]);
                sum[0] += times * player.path("adp").asDouble(0);
                sum[1] += times;
            }
            files.add(file.getFileName() + ": sha256 " + sha256(bytes));
        }
        ToDoubleFunction<double[]> order = byCount ? p -> -p[1] : p -> p[0] / p[1];
        List<String> first = picks.entrySet().stream()
                .sorted(java.util.Comparator.comparingDouble(e -> order.applyAsDouble(e.getValue())))
                .limit(DRAFTED).map(Map.Entry::getKey).toList();
        if (first.size() < DRAFTED) {
            throw new IOException("only " + first.size() + " drafted " + position + " in " + season);
        }
        return first;
    }

    // ---- the rows a model is fitted on and graded on ---------------------------------

    /** What {@code streamers-v3} added: the plays and the weather. */
    void learn(StreamerPlays plays, Map<Slot, StreamerFactors.Day> days) {
        plays.offenses.forEach((slot, o) -> games.computeIfPresent(slot, (s, game) -> game.with(new StreamerForm.Plays(
                o.counts.dropbacks(), o.counts.pressured(), o.counts.gaps(), o.counts.seconds()))));
        days.forEach((slot, day) -> sides.computeIfPresent(slot, (s, side) -> new Side(side.opponent(), side.opponentPoints(),
                new Matchup(side.matchup().home(), side.matchup().spread(), side.matchup().total(), side.matchup().indoors(),
                        side.matchup().wind(), day.temp(), day.rain()))));
    }

    /** Every defense's game, with form from the games before it and nothing later. */
    List<Row> defenses(double halfLife) {
        return defenses(halfLife, null);
    }

    /** @param absences null for the first nine inputs alone */
    List<Row> defenses(double halfLife, StreamerAbsences absences) {
        Map<String, List<Slot>> before = new HashMap<>();
        StreamerForm<String> form = new StreamerForm<>(halfLife);
        List<Row> rows = new ArrayList<>();
        inOrder(week -> {
            for (Slot slot : week) {
                Side side = sides.get(slot);
                double[] inputs = absences == null ? form.defense(slot.team(), side.opponent(), side.matchup())
                        : form.defense(slot.team(), side.opponent(), side.matchup(),
                                absences.startersOut(slot, before.getOrDefault(slot.team(), List.of())));
                if (inputs != null) {
                    rows.add(new Row(slot, slot.team(), inputs, games.get(slot).defense()));
                }
            }
            week.forEach(slot -> {
                form.played(slot.team(), games.get(slot));
                before.computeIfAbsent(slot.team(), t -> new ArrayList<>()).addFirst(slot);
            });
        });
        return rows;
    }

    /** Every team's kicker, by {@link StreamerForm#kickerOf}, with his form before the game. */
    List<Row> kickers(double halfLife) {
        StreamerForm<String> form = new StreamerForm<>(halfLife);
        List<Row> rows = new ArrayList<>();
        inOrder(week -> {
            for (Slot slot : week) {
                Kicks<String> kicked = form.kickerOf(slot.team(),
                        List.copyOf(kicks.getOrDefault(slot, Map.of()).values()));
                if (kicked == null) {
                    continue;
                }
                double[] inputs = form.kicker(slot.team(), kicked.who(), sides.get(slot).matchup());
                if (inputs != null) {
                    rows.add(new Row(slot, kicked.who(), inputs, kicked.line()));
                }
                form.kicked(slot.team(), kicked);
            }
        });
        return rows;
    }

    void inOrder(Consumer<List<Slot>> week) {
        weeksPlayed.forEach((season, last) -> {
            for (int w = 1; w <= last; w++) {
                int of = w;
                week.accept(games.keySet().stream().filter(s -> s.season() == season && s.week() == of)
                        .sorted(java.util.Comparator.comparing(Slot::team)).toList());
            }
        });
    }

    // ---- files -----------------------------------------------------------------------

    void each(Path file, Consumer<CSVRecord> row) throws IOException {
        if (!Files.isRegularFile(file)) {
            throw new IOException(file + " is not in the cache; run scripts/backtest.sh, which fills it");
        }
        byte[] bytes = Files.readAllBytes(file);
        // get() on a column the file lacks throws, so a renamed one cannot read as zero.
        try (CSVParser parser = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get().parse(
                new InputStreamReader(new ByteArrayInputStream(bytes), StandardCharsets.UTF_8))) {
            parser.forEach(row);
        }
        files.add(file.getFileName() + ": sha256 " + sha256(bytes));
    }

    void fingerprint(Path file) throws IOException {
        files.add(file.getFileName() + ": sha256 " + sha256(Files.readAllBytes(file)));
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    Set<String> unmatchedKickers(int season) {
        Set<String> kicked = new LinkedHashSet<>();
        kicks.forEach((slot, who) -> {
            if (slot.season() == season) {
                kicked.addAll(who.keySet());
            }
        });
        Set<String> missing = new LinkedHashSet<>(draftedKickers.get(season));
        missing.removeAll(kicked);
        return missing;
    }
}
