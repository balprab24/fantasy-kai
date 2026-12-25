package com.fantasykai.projection;

import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.scoring.StreamerRules;
import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.streamers.StreamerModel;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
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
 */
final class StreamerData {

    static final int HISTORY = 2014;
    static final int DRAFTED = 12;
    private static final List<String> FORMATS = List.of("standard", "half-ppr", "ppr");
    private static final String[] DISTANCES = {"0_19", "20_29", "30_39", "40_49", "50_59", "60_"};
    /** The stats files carry a team's name today; the schedule and the drafts carry the one it had. */
    private static final Map<String, String> TODAY =
            Map.of("SD", "LAC", "OAK", "LV", "STL", "LA", "LAR", "LA", "JAC", "JAX", "WSH", "WAS");
    private static final StreamerRules DEFAULT = StreamerRules.SLEEPER_DEFAULT;

    record Slot(int season, int week, String team) {}

    /** One team's side of a game's schedule row. */
    record Side(String opponent, boolean home, double points, double opponentPoints, double spread, double total,
            boolean indoors, double wind) {

        /** What the line says this team should score. */
        double expected() {
            return total / 2 + spread / 2;
        }

        double opponentExpected() {
            return total / 2 - spread / 2;
        }
    }

    /** What one team did in one game. {@code defense} and the offense's own giveaways. */
    record TeamGame(double[] defense, double sacksTaken, double interceptionsThrown, double passNet, double passPlays) {}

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
    private final Map<Slot, TeamGame> games = new HashMap<>();
    private final Map<Slot, Map<String, double[]>> kicks = new HashMap<>();

    static StreamerData load(Path cache, int to) throws IOException {
        StreamerData data = new StreamerData();
        data.schedule(cache.resolve("games.csv"), to);
        for (int season = HISTORY; season <= to; season++) {
            data.teams(cache.resolve("stats_team_week_" + season + ".csv"));
            data.kickers(cache.resolve("stats_player_week_" + season + ".csv"));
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

    private static double n(CSVRecord r, String column) {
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
            sides.put(new Slot(season, week, home), new Side(away, !neutral, n(r, "home_score"), n(r, "away_score"),
                    spread, total, indoors, n(r, "wind")));
            sides.put(new Slot(season, week, away), new Side(home, false, n(r, "away_score"), n(r, "home_score"),
                    -spread, total, indoors, n(r, "wind")));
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
            CSVRecord them = rows.get(new Slot(slot.season(), slot.week(), side.opponent()));
            if (them == null) {
                throw new IllegalStateException("no opponent row for " + slot);
            }
            double[] line = new double[StreamerStat.COUNT];
            line[SACKS.ordinal()] = n(r, "def_sacks");
            line[INTERCEPTIONS.ordinal()] = n(r, "def_interceptions");
            line[FUMBLES_RECOVERED.ordinal()] = n(r, "fumble_recovery_opp");
            line[FUMBLES_FORCED.ordinal()] = n(r, "def_fumbles_forced");
            line[DEFENSE_TD.ordinal()] = defenseTouchdowns(r);
            line[RETURN_TD.ordinal()] = n(r, "special_teams_tds");
            line[SAFETIES.ordinal()] = n(r, "def_safeties");
            line[BLOCKED_KICKS.ordinal()] = n(r, "def_punt_blocks") + n(r, "def_pat_blocks") + n(r, "def_fg_blocks");
            line[POINTS_ALLOWED.ordinal()] =
                    side.opponentPoints() - 6 * defenseTouchdowns(them) - 2 * n(them, "def_safeties");
            line[YARDS_ALLOWED.ordinal()] =
                    n(them, "passing_yards") - Math.abs(n(them, "sack_yards_lost")) + n(them, "rushing_yards");
            games.put(slot, new TeamGame(line, n(r, "sacks_suffered"), n(r, "passing_interceptions"),
                    n(r, "passing_yards") - Math.abs(n(r, "sack_yards_lost")) + 20 * n(r, "passing_tds")
                            - 45 * n(r, "passing_interceptions"),
                    n(r, "attempts") + n(r, "sacks_suffered")));
        });
    }

    private static double defenseTouchdowns(CSVRecord r) {
        return n(r, "def_tds") + n(r, "fumble_recovery_tds");
    }

    private static Slot slot(CSVRecord r) {
        return new Slot(Integer.parseInt(r.get("season")), Integer.parseInt(r.get("week")), today(r.get("team")));
    }

    private void kickers(Path file) throws IOException {
        each(file, r -> {
            if (!"REG".equals(r.get("season_type")) || n(r, "fg_att") + n(r, "pat_att") == 0) {
                return;
            }
            double[] line = new double[StreamerStat.COUNT];
            for (int d = 0; d < DISTANCES.length; d++) {
                line[madeFrom(d).ordinal()] = n(r, "fg_made_" + DISTANCES[d]);
                line[missedFrom(d).ordinal()] = n(r, "fg_missed_" + DISTANCES[d]);
            }
            for (String yards : r.get("fg_blocked_list").split(";")) {
                if (!yards.isBlank() && !"NA".equals(yards)) {
                    line[missedFrom(distance(Double.parseDouble(yards))).ordinal()]++;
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
            kicks.computeIfAbsent(slot(r), s -> new TreeMap<>()).put(plain(r.get("player_display_name")), line);
        });
    }

    static int distance(double yards) {
        return yards < 20 ? 0 : Math.min(5, (int) yards / 10 - 1);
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
                        : plain(player.path("name").asString(""));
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

    /** Every defense's game, with form from the games before it and nothing later. */
    List<Row> defenses(double halfLife) {
        Map<String, List<TeamGame>> past = new HashMap<>();
        List<Row> rows = new ArrayList<>();
        inOrder(week -> {
            for (Slot slot : week) {
                Side side = sides.get(slot);
                List<TeamGame> own = past.get(slot.team());
                List<TeamGame> them = past.get(side.opponent());
                if (own != null && them != null) {
                    rows.add(new Row(slot, slot.team(), new double[] {side.opponentExpected(), side.spread(),
                            side.home() ? 1 : 0, form(them, halfLife, TeamGame::sacksTaken),
                            form(them, halfLife, TeamGame::interceptionsThrown),
                            form(them, halfLife, TeamGame::passNet) / form(them, halfLife, TeamGame::passPlays),
                            form(own, halfLife, g -> g.defense()[SACKS.ordinal()]),
                            form(own, halfLife, g -> g.defense()[INTERCEPTIONS.ordinal()]),
                            form(own, halfLife, g -> DEFAULT.defense(g.defense()))}, games.get(slot).defense()));
                }
            }
            for (Slot slot : week) {
                past.computeIfAbsent(slot.team(), t -> new ArrayList<>()).addFirst(games.get(slot));
            }
        });
        return rows;
    }

    /**
     * Every team's kicker: the one who kicked that week, or, when nobody did, the one from the game before, who
     * scored nothing. His form is his own from three games on, and his team's until then.
     */
    List<Row> kickers(double halfLife) {
        Map<String, List<double[]>> byTeam = new HashMap<>();
        Map<String, List<double[]>> byKicker = new HashMap<>();
        Map<String, String> lastKicker = new HashMap<>();
        List<Row> rows = new ArrayList<>();
        inOrder(week -> {
            for (Slot slot : week) {
                Side side = sides.get(slot);
                String name = kicks.getOrDefault(slot, Map.of()).entrySet().stream()
                        .max(java.util.Comparator.comparingDouble(e -> tries(e.getValue()) + extra(e.getValue())))
                        .map(Map.Entry::getKey).orElse(lastKicker.get(slot.team()));
                if (name == null) {
                    continue;
                }
                double[] line = kicks.getOrDefault(slot, Map.of()).getOrDefault(name, new double[StreamerStat.COUNT]);
                List<double[]> his = byKicker.getOrDefault(name, List.of());
                List<double[]> form = his.size() >= 3 ? his : byTeam.getOrDefault(slot.team(), List.of());
                if (!form.isEmpty()) {
                    rows.add(new Row(slot, name, new double[] {side.expected(), side.total(), side.indoors() ? 1 : 0,
                            side.indoors() ? 0 : side.wind(), side.home() ? 1 : 0,
                            form(form, halfLife, StreamerData::tries), form(form, halfLife, DEFAULT::kicker)}, line));
                }
                lastKicker.put(slot.team(), name);
                byTeam.computeIfAbsent(slot.team(), t -> new ArrayList<>()).addFirst(line);
                byKicker.computeIfAbsent(name, t -> new ArrayList<>()).addFirst(line);
            }
        });
        return rows;
    }

    static double tries(double[] line) {
        double tries = 0;
        for (int d = 0; d < DISTANCES.length; d++) {
            tries += line[madeFrom(d).ordinal()] + line[missedFrom(d).ordinal()];
        }
        return tries;
    }

    static double extra(double[] line) {
        return line[PAT_MADE.ordinal()] + line[PAT_MISSED.ordinal()];
    }

    private static <T> double form(List<T> games, double halfLife, ToDoubleFunction<T> stat) {
        return StreamerModel.form(games.stream().limit(StreamerModel.FORM_GAMES).map(stat::applyAsDouble).toList(),
                halfLife);
    }

    private void inOrder(Consumer<List<Slot>> week) {
        weeksPlayed.forEach((season, last) -> {
            for (int w = 1; w <= last; w++) {
                int of = w;
                week.accept(games.keySet().stream().filter(s -> s.season() == season && s.week() == of)
                        .sorted(java.util.Comparator.comparing(Slot::team)).toList());
            }
        });
    }

    // ---- files -----------------------------------------------------------------------

    private void each(Path file, Consumer<CSVRecord> row) throws IOException {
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
