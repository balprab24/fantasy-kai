package com.fantasykai.projection;

import com.fantasykai.injuries.BodyPart;
import com.fantasykai.injuries.Practice;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.scoring.StatLine;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Set;
import java.util.TreeMap;
import java.util.zip.GZIPInputStream;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;

/**
 * Every injury-report case since 2015, built from nflverse files alone: the database starts in 2020
 * and holds one season of reports. {@code scripts/backtest.sh injuries-*} fills the cache.
 *
 * <p>A case is a QB, RB, WR or TE on that regular-season week's report, whose team had a game and
 * whose usual points were {@link #MIN_USUAL} or more. Usual points are a weighted average of his
 * regular-season games before that week, half-life four games, from at least three of them, in Half PPR
 * -- production's own weights. He played if he has a stat line or an offensive snap.
 *
 * <p>The report is each week's last version, so its practice is the last practice of the week. What it
 * said on Wednesday is not in any file before {@code injury_day} began on 2026-12-23.
 */
final class InjuryData {

    static final double MIN_USUAL = 7;
    private static final int MIN_GAMES = 3;
    private static final double HALF_LIFE_GAMES = 4.0;

    /** Source column of each scorable stat: {@code StatIngestor}'s. */
    private static final Map<StatKey, String> COLUMNS = new EnumMap<>(Map.ofEntries(
            Map.entry(StatKey.PASS_YD, "passing_yards"), Map.entry(StatKey.PASS_TD, "passing_tds"),
            Map.entry(StatKey.PASS_INT, "passing_interceptions"),
            Map.entry(StatKey.PASS_2PT, "passing_2pt_conversions"),
            Map.entry(StatKey.RUSH_YD, "rushing_yards"), Map.entry(StatKey.RUSH_TD, "rushing_tds"),
            Map.entry(StatKey.RUSH_2PT, "rushing_2pt_conversions"), Map.entry(StatKey.REC, "receptions"),
            Map.entry(StatKey.REC_YD, "receiving_yards"), Map.entry(StatKey.REC_TD, "receiving_tds"),
            Map.entry(StatKey.REC_2PT, "receiving_2pt_conversions"),
            Map.entry(StatKey.FUM_LOST, "fumbles_lost_total"), Map.entry(StatKey.RET_TD, "special_teams_tds")));

    /** 2015's rosters spell five teams differently from every other file. */
    private static final Map<String, String> TEAM_2015 =
            Map.of("ARZ", "ARI", "BLT", "BAL", "CLV", "CLE", "HST", "HOU", "SL", "STL");

    record When(int season, int week) implements Comparable<When> {
        @Override
        public int compareTo(When other) {
            return Comparator.comparingInt(When::season).thenComparingInt(When::week).compare(this, other);
        }
    }

    record TeamWeek(int season, int week, String team) {}

    record PlayerWeek(String player, int season, int week) {}

    /** @param points Half PPR, null when he did not play */
    record InjuryCase(String player, int season, int week, String team, String position, double usual,
            Practice practice, BodyPart part, AvailabilityStatus status, boolean teamPosted, Double points) {

        boolean played() {
            return points != null;
        }
    }

    /** The healthy player behind a starter who sat. Usual points for both, and what the next man scored. */
    record NextManCase(int season, String position, double usual, double starterUsual, double points) {}

    record Rostered(String team, String status) {

        /** INA is written on game day; on the 53 is all anyone knew before it. */
        boolean active() {
            return "ACT".equals(status) || "INA".equals(status);
        }
    }

    /** A starter, whether or not he then played, and the healthy player behind him. */
    record Behind(InjuryCase starter, String player) {}

    /** A game by a player with {@link #MIN_USUAL} usual points who was on no report that week. */
    record HealthyGame(int season, double usual, double points) {}

    final List<String> files = new ArrayList<>();
    final List<InjuryCase> cases = new ArrayList<>();
    final List<NextManCase> nextMen = new ArrayList<>();
    final List<Behind> behind = new ArrayList<>();
    final List<HealthyGame> healthy = new ArrayList<>();
    /** Cases left out because the report does not say what he did in practice. */
    int noPractice;

    private final ResolvedRuleset halfPpr = UncertaintyFit.ruleset("Half PPR");
    final Map<TeamWeek, LocalDate> games = new HashMap<>();
    private final Map<Integer, Integer> lastFinishedWeek = new HashMap<>();
    /** By player: Half PPR points in every game he played. */
    final Map<String, NavigableMap<When, Double>> played = new HashMap<>();
    final Map<String, String> positions = new HashMap<>();
    private final Map<String, String> gsisByPfr = new HashMap<>();
    /** Which team he played each of those games for. */
    final Map<PlayerWeek, String> teams = new HashMap<>();
    /** Who threw for each team, and how many times. */
    final Map<TeamWeek, Map<String, Double>> passes = new HashMap<>();
    /** What the week's report said of him. */
    final Map<PlayerWeek, AvailabilityStatus> reports = new HashMap<>();
    final Map<PlayerWeek, Rostered> rosters = new HashMap<>();
    /** team-week -> position -> player -> order, 1 for a starter. */
    final Map<TeamWeek, Map<String, Map<String, Integer>>> charts = new HashMap<>();
    private final Set<TeamWeek> withSnaps = new HashSet<>();

    /** Every case from {@code from} to {@code to}. Usual points count games from {@code history} on. */
    static InjuryData load(Path cache, int history, int from, int to) throws IOException {
        InjuryData data = new InjuryData();
        data.readPlayers(cache.resolve("players.csv"));
        data.readGames(cache.resolve("games.csv"), history, to);
        for (int season = history; season <= to; season++) {
            data.readStats(cache.resolve("stats_player_week_" + season + ".csv"));
            data.readSnaps(cache.resolve("snap_counts_" + season + ".csv"));
        }
        for (int season = from; season <= to; season++) {
            data.build(cache, season);
        }
        return data;
    }

    private void readPlayers(Path file) throws IOException {
        each(file, Set.of("gsis_id", "pfr_id", "position"), r -> {
            positions.put(r.get("gsis_id"), r.get("position"));
            if (!r.get("pfr_id").isBlank()) {
                gsisByPfr.put(r.get("pfr_id"), r.get("gsis_id"));
            }
        });
    }

    /** Only weeks that are over: every game of the week has a score. */
    private void readGames(Path file, int from, int to) throws IOException {
        Map<When, Boolean> finished = new TreeMap<>();
        Map<TeamWeek, LocalDate> all = new HashMap<>();
        each(file, Set.of("season", "week", "game_type", "gameday", "home_team", "away_team", "home_score"), r -> {
            int season = Integer.parseInt(r.get("season"));
            if (season < from || season > to || !"REG".equals(r.get("game_type"))) {
                return;
            }
            int week = Integer.parseInt(r.get("week"));
            finished.merge(new When(season, week), !Double.isNaN(NflverseExtras.number(r.get("home_score"))),
                    Boolean::logicalAnd);
            LocalDate day = LocalDate.parse(r.get("gameday"));
            all.put(new TeamWeek(season, week, r.get("home_team")), day);
            all.put(new TeamWeek(season, week, r.get("away_team")), day);
        });
        all.forEach((game, day) -> {
            if (finished.get(new When(game.season(), game.week()))) {
                games.put(game, day);
                lastFinishedWeek.merge(game.season(), game.week(), Math::max);
            }
        });
    }

    private void readStats(Path file) throws IOException {
        Set<String> required = new HashSet<>(COLUMNS.values());
        required.addAll(Set.of("player_id", "season", "week", "season_type", "team", "attempts"));
        each(file, required, r -> {
            if (!"REG".equals(r.get("season_type")) || r.get("player_id").isBlank()) {
                return;
            }
            double[] stats = new double[StatKey.COUNT];
            COLUMNS.forEach((stat, column) -> {
                double value = NflverseExtras.number(r.get(column));
                stats[stat.index()] = Double.isNaN(value) ? 0 : value;
            });
            // Half PPR has no position override, so which position it is scored under changes nothing.
            double points = ScoringEngine.score(new StatLine("RB", stats), halfPpr);
            String player = r.get("player_id");
            int season = Integer.parseInt(r.get("season"));
            int week = Integer.parseInt(r.get("week"));
            played.computeIfAbsent(player, p -> new TreeMap<>()).put(new When(season, week), points);
            teams.put(new PlayerWeek(player, season, week), r.get("team"));
            if (NflverseExtras.number(r.get("attempts")) > 0) {
                passes.computeIfAbsent(new TeamWeek(season, week, r.get("team")), t -> new HashMap<>())
                        .put(player, NflverseExtras.number(r.get("attempts")));
            }
        });
    }

    /** A player who was on the field and recorded nothing scored 0. Read after the stats, so it never replaces one. */
    private void readSnaps(Path file) throws IOException {
        each(file, Set.of("game_type", "season", "week", "pfr_player_id", "team", "position", "offense_snaps"), r -> {
            if (!"REG".equals(r.get("game_type"))) {
                return;
            }
            int season = Integer.parseInt(r.get("season"));
            int week = Integer.parseInt(r.get("week"));
            withSnaps.add(new TeamWeek(season, week, r.get("team")));
            String player = gsisByPfr.get(r.get("pfr_player_id"));
            if (player != null && NflverseExtras.SKILL.contains(r.get("position"))
                    && NflverseExtras.number(r.get("offense_snaps")) > 0) {
                played.computeIfAbsent(player, p -> new TreeMap<>()).putIfAbsent(new When(season, week), 0.0);
                teams.putIfAbsent(new PlayerWeek(player, season, week), r.get("team"));
            }
        });
    }

    /** Null with fewer than three games before {@code when}. */
    Double usual(String player, When when) {
        NavigableMap<When, Double> before = played.getOrDefault(player, new TreeMap<>()).headMap(when, false);
        if (before.size() < MIN_GAMES) {
            return null;
        }
        double sum = 0;
        double total = 0;
        int age = 0;
        for (double points : before.descendingMap().values()) {
            double weight = Math.pow(0.5, age++ / HALF_LIFE_GAMES);
            sum += weight * points;
            total += weight;
        }
        return sum / total;
    }

    private Double points(String player, When when) {
        return played.getOrDefault(player, new TreeMap<>()).get(when);
    }

    private void build(Path cache, int season) throws IOException {
        record Report(String player, int week, String team, String practice, String injury, String status) {}
        List<Report> listed = new ArrayList<>();
        Set<TeamWeek> posted = new HashSet<>();
        each(cache.resolve("injuries_" + season + ".csv"), Set.of("game_type", "team", "week", "gsis_id",
                "report_status", "report_primary_injury", "practice_primary_injury", "practice_status"), r -> {
            if (!"REG".equals(r.get("game_type"))) {
                return;
            }
            int week = Integer.parseInt(r.get("week"));
            String injury = r.get("practice_primary_injury").isBlank() ? r.get("report_primary_injury")
                    : r.get("practice_primary_injury");
            listed.add(new Report(r.get("gsis_id"), week, r.get("team"), r.get("practice_status"), injury,
                    r.get("report_status")));
            if (AvailabilityRules.knownReportStatus(r.get("report_status"))) {
                posted.add(new TeamWeek(season, week, r.get("team")));
            }
        });

        for (Report r : listed) {
            PlayerWeek key = new PlayerWeek(r.player(), season, r.week());
            // Listed twice in a week (2024 had two): the more restrictive, as the ingest keeps.
            AvailabilityStatus status = AvailabilityRules.classify("ACT", r.status());
            AvailabilityStatus earlier = reports.get(key);
            if (earlier != null && earlier.compareTo(status) >= 0) {
                continue;
            }
            reports.put(key, status);
            TeamWeek game = new TeamWeek(season, r.week(), r.team());
            String position = positions.get(r.player());
            When when = new When(season, r.week());
            Double usual = usual(r.player(), when);
            if (!games.containsKey(game) || !ScoringPosition.ALL.contains(position) || usual == null
                    || usual < MIN_USUAL) {
                continue;
            }
            if (!withSnaps.contains(game)) {
                throw new IllegalStateException("no snap counts for " + game + ": who played is not known yet");
            }
            Practice practice = Practice.of(r.practice());
            if (practice == null) {
                noPractice++;
                continue;
            }
            if (earlier != null) {
                cases.removeIf(c -> c.player().equals(r.player()) && c.season() == season && c.week() == r.week());
            }
            cases.add(new InjuryCase(r.player(), season, r.week(), r.team(), position, usual, practice,
                    BodyPart.of(r.injury()), status, posted.contains(game), points(r.player(), when)));
        }
        nextMen(cache, season);
        healthyGames(season);
    }

    /**
     * For every case: the man production would name. The lowest order below his at his position, healthy
     * by the week's report and on the active roster, and the most usual points when two share an order.
     * Counted when the starter sat and that man played.
     */
    private void nextMen(Path cache, int season) throws IOException {
        readCharts(cache, season);
        each(cache.resolve("roster_weekly_" + season + ".csv"),
                Set.of("game_type", "gsis_id", "week", "team", "status"), r -> {
            if ("REG".equals(r.get("game_type"))) {
                // Two teams in a week: the one whose 53 he is on.
                rosters.merge(new PlayerWeek(r.get("gsis_id"), season, Integer.parseInt(r.get("week"))),
                        new Rostered(TEAM_2015.getOrDefault(r.get("team"), r.get("team")), r.get("status")),
                        (first, second) -> first.active() && !second.active() ? first : second);
            }
        });
        record Healthy(String player, int order, double usual) {}
        for (InjuryCase c : cases) {
            if (c.season() != season) {
                continue;
            }
            When when = new When(season, c.week());
            Map<String, Integer> chart = charts.getOrDefault(new TeamWeek(season, c.week(), c.team()), Map.of())
                    .getOrDefault(c.position(), Map.of());
            Integer his = chart.get(c.player());
            if (his == null) {
                continue;
            }
            List<Healthy> below = new ArrayList<>();
            chart.forEach((player, order) -> {
                PlayerWeek key = new PlayerWeek(player, season, c.week());
                if (order > his && healthy(key, c.team())) {
                    Double usual = usual(player, when);
                    below.add(new Healthy(player, order, usual == null ? Double.NEGATIVE_INFINITY : usual));
                }
            });
            below.stream().min(Comparator.comparingInt(Healthy::order)
                    .thenComparing(Comparator.comparingDouble(Healthy::usual).reversed())
                    .thenComparing(Healthy::player)).ifPresent(next -> {
                behind.add(new Behind(c, next.player()));
                Double points = points(next.player(), when);
                if (!c.played() && points != null && next.usual() > Double.NEGATIVE_INFINITY) {
                    nextMen.add(new NextManCase(season, c.position(), next.usual(), c.usual(), points));
                }
            });
        }
    }

    /** On the team's 53 and expected to play, by the week's report. */
    boolean healthy(PlayerWeek player, String team) {
        Rostered rostered = rosters.get(player);
        return rostered != null && rostered.active() && rostered.team().equals(team)
                && AvailabilityRules.expectedToPlay(reports.getOrDefault(player, AvailabilityStatus.AVAILABLE), null);
    }

    private void readCharts(Path cache, int season) throws IOException {
        Path file = cache.resolve("depth_charts_" + season + ".csv");
        if (season <= 2024) {
            each(file, Set.of("club_code", "week", "game_type", "formation", "depth_position", "depth_team",
                    "gsis_id"), r -> {
                String position = switch (r.get("depth_position").strip()) {
                    case "HB" -> "RB";
                    case "LWR", "RWR", "SWR" -> "WR";
                    case String other -> other;
                };
                if ("REG".equals(r.get("game_type")) && "Offense".equals(r.get("formation"))
                        && ScoringPosition.ALL.contains(position) && !r.get("gsis_id").isBlank()) {
                    charts.computeIfAbsent(new TeamWeek(season, (int) Double.parseDouble(r.get("week")),
                                    r.get("club_code")), k -> new HashMap<>())
                            .computeIfAbsent(position, k -> new HashMap<>())
                            .merge(r.get("gsis_id"), Integer.parseInt(r.get("depth_team")), Math::min);
                }
            });
            return;
        }
        // Since 2025 the file is one chart a day, by its date in UTC: the newest up to game day.
        Map<String, NavigableMap<LocalDate, Map<String, Map<String, Integer>>>> days = new HashMap<>();
        each(file, Set.of("dt", "team", "gsis_id", "pos_abb", "pos_rank"), r -> {
            String position = r.get("pos_abb");
            if (!ScoringPosition.ALL.contains(position) || r.get("gsis_id").isBlank()) {
                return;
            }
            int rank = Integer.parseInt(r.get("pos_rank"));
            // Receivers are numbered 1 to 3 across, then 4 to 6 behind them.
            int order = "WR".equals(position) ? (rank + 2) / 3 : rank;
            days.computeIfAbsent(r.get("team"), k -> new TreeMap<>())
                    .computeIfAbsent(LocalDate.parse(r.get("dt").substring(0, 10)), k -> new HashMap<>())
                    .computeIfAbsent(position, k -> new HashMap<>())
                    .merge(r.get("gsis_id"), order, Math::min);
        });
        games.forEach((game, day) -> {
            var newest = game.season() == season
                    ? days.getOrDefault(game.team(), new TreeMap<>()).floorEntry(day) : null;
            if (newest != null) {
                charts.put(game, newest.getValue());
            }
        });
    }

    private void healthyGames(int season) {
        played.forEach((player, weeks) -> {
            if (!ScoringPosition.ALL.contains(positions.get(player))) {
                return;
            }
            weeks.subMap(new When(season, 1), true, new When(season, lastFinishedWeek.get(season)), true)
                    .forEach((when, points) -> {
                        Double usual = usual(player, when);
                        if (usual != null && usual >= MIN_USUAL
                                && !reports.containsKey(new PlayerWeek(player, season, when.week()))) {
                            healthy.add(new HealthyGame(season, usual, points));
                        }
                    });
        });
    }

    int lastWeek(int season) {
        return lastFinishedWeek.get(season);
    }

    interface Row {
        void read(CSVRecord record);
    }

    /** Streams a file (one is 91 MB), refusing one that is missing or lacks a column, and fingerprints it. */
    void each(Path file, Set<String> required, Row row) throws IOException {
        if (!Files.isRegularFile(file)) {
            throw new IOException(file + " is not in the cache; run scripts/backtest.sh, which fills it");
        }
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
        long rows = 0;
        try (InputStream raw = new DigestInputStream(Files.newInputStream(file), digest);
                InputStream in = file.toString().endsWith(".gz") ? new GZIPInputStream(raw) : raw;
                Reader reader = new java.io.InputStreamReader(in, java.nio.charset.StandardCharsets.UTF_8);
                CSVParser parser = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get()
                        .parse(reader)) {
            for (String column : required) {
                if (!parser.getHeaderMap().containsKey(column)) {
                    throw new IOException(file + " has no column " + column);
                }
            }
            for (CSVRecord record : parser) {
                row.read(record);
                rows++;
            }
            raw.transferTo(OutputStream.nullOutputStream());
        }
        files.add(String.format(Locale.ROOT, "%s: %,d rows, sha256 %s", file.getFileName(), rows,
                HexFormat.of().formatHex(Arrays.copyOf(digest.digest(), 8))));
    }
}
