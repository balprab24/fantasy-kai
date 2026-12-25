package com.fantasykai.projection;

import com.fantasykai.projection.InjuryData.PlayerWeek;
import com.fantasykai.projection.InjuryData.TeamWeek;
import com.fantasykai.projection.InjuryData.When;
import com.fantasykai.projection.SignalData.Case;
import com.fantasykai.projection.SignalV2Backtest.Input;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.signals.WeekSignals;
import java.io.IOException;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.ToDoubleFunction;
import org.apache.commons.csv.CSVRecord;

/**
 * What {@code week-signals-v2}'s inputs are made from: each player's snaps, targets, air yards, EPA, first reads and what his
 * chances were worth, and what each defense allowed. From nflverse's files and ffopportunity's, on top of {@link SignalData}.
 * docs/perf/week-signals-v2.md defines every term.
 */
final class RoleData {

    /** The first season FTN charted reads. */
    static final int FIRST_READS_FROM = 2022;

    /** A defense's recent games are weighed as {@code streamers-v2} weighs a team's. */
    private static final int DEFENSE_GAMES = 34;
    private static final double DEFENSE_HALF_LIFE = 16;

    /** A team that moved keeps its games. */
    private static final Map<String, String> MOVED = Map.of("STL", "LA", "SD", "LAC", "OAK", "LV");

    /** ffopportunity's expected stat line. It has no lost fumbles and no return touchdowns. */
    private static final Map<StatKey, String> EXPECTED = new EnumMap<>(Map.ofEntries(
            Map.entry(StatKey.PASS_YD, "pass_yards_gained_exp"), Map.entry(StatKey.PASS_TD, "pass_touchdown_exp"),
            Map.entry(StatKey.PASS_INT, "pass_interception_exp"), Map.entry(StatKey.PASS_2PT, "pass_two_point_conv_exp"),
            Map.entry(StatKey.RUSH_YD, "rush_yards_gained_exp"), Map.entry(StatKey.RUSH_TD, "rush_touchdown_exp"),
            Map.entry(StatKey.RUSH_2PT, "rush_two_point_conv_exp"), Map.entry(StatKey.REC, "receptions_exp"),
            Map.entry(StatKey.REC_YD, "rec_yards_gained_exp"), Map.entry(StatKey.REC_TD, "rec_touchdown_exp"),
            Map.entry(StatKey.REC_2PT, "rec_two_point_conv_exp")));

    /** One player's game, or one team's: its players' together. */
    private static final class Usage {
        private double targets;
        private double airYards;
        private double epa;
        private double plays;
        private double firstReads;
    }

    /** What one defense allowed in a game. */
    private static final class Allowed {
        private double points;
        private double passEpa;
        private double passPlays;
        private double rushEpa;
        private double carries;
        /** Half PPR points, by position. */
        private final Map<String, Double> to = new HashMap<>();
    }

    private final InjuryData injuries;
    private final Map<PlayerWeek, Usage> usage = new HashMap<>();
    private final Map<TeamWeek, Usage> teams = new HashMap<>();
    private final Map<PlayerWeek, Double> snapShares = new HashMap<>();
    private final Map<PlayerWeek, Double> chances = new HashMap<>();
    /** Games with expected points for anybody. In one of them, a player without a row had no chances. */
    private final Set<TeamWeek> priced = new HashSet<>();
    private final Map<String, NavigableMap<When, Allowed>> allowed = new HashMap<>();
    private final Map<TeamWeek, String> opponents = new HashMap<>();
    private final Map<When, Map<String, Map<Input, Double>>> defenses = new HashMap<>();

    private RoleData(InjuryData injuries) {
        this.injuries = injuries;
    }

    /**
     * @param tried also what was only tried: air yards and target shares, the opponent's numbers and first reads
     */
    static RoleData load(Path cache, SignalData data, int history, int to, boolean tried) throws IOException {
        RoleData role = new RoleData(data.injuries);
        for (int season = history; season <= to; season++) {
            role.readStats(cache.resolve("stats_player_week_" + season + ".csv"));
            role.readSnaps(cache.resolve("snap_counts_" + season + ".csv"));
            role.readChances(cache.resolve("ep_weekly_" + season + ".csv"));
            if (tried && season >= FIRST_READS_FROM) {
                role.readFirstReads(cache, season);
            }
        }
        if (tried) {
            role.readScores(cache.resolve("games.csv"));
        }
        return role;
    }

    private void readStats(Path file) throws IOException {
        injuries.each(file, Set.of("player_id", "season", "week", "season_type", "team", "opponent_team", "attempts",
                "sacks_suffered", "carries", "targets", "receiving_air_yards", "passing_epa", "rushing_epa",
                "receiving_epa"), r -> {
            if (!"REG".equals(r.get("season_type")) || r.get("player_id").isBlank()) {
                return;
            }
            When when = when(r);
            double passPlays = number(r, "attempts") + number(r, "sacks_suffered");
            double carries = number(r, "carries");
            PlayerWeek player = new PlayerWeek(r.get("player_id"), when.season(), when.week());
            for (Usage of : List.of(usage.computeIfAbsent(player, k -> new Usage()), teams.computeIfAbsent(
                    new TeamWeek(when.season(), when.week(), r.get("team")), k -> new Usage()))) {
                of.targets += number(r, "targets");
                of.airYards += number(r, "receiving_air_yards");
                of.epa += number(r, "passing_epa") + number(r, "rushing_epa") + number(r, "receiving_epa");
                of.plays += passPlays + carries + number(r, "targets");
            }
            Allowed by = allowed.computeIfAbsent(today(r.get("opponent_team")), k -> new TreeMap<>())
                    .computeIfAbsent(when, k -> new Allowed());
            by.passEpa += number(r, "passing_epa");
            by.passPlays += passPlays;
            by.rushEpa += number(r, "rushing_epa");
            by.carries += carries;
            by.to.merge(injuries.positions.getOrDefault(player.player(), ""),
                    injuries.played.get(player.player()).get(when), Double::sum);
        });
    }

    private void readSnaps(Path file) throws IOException {
        injuries.each(file, Set.of("game_type", "season", "week", "pfr_player_id", "offense_pct"), r -> {
            String player = injuries.gsisByPfr.get(r.get("pfr_player_id"));
            if ("REG".equals(r.get("game_type")) && player != null && !r.get("offense_pct").isBlank()) {
                snapShares.put(new PlayerWeek(player, when(r).season(), when(r).week()),
                        Double.valueOf(r.get("offense_pct")));
            }
        });
    }

    private void readChances(Path file) throws IOException {
        Set<String> required = new HashSet<>(EXPECTED.values());
        required.addAll(Set.of("player_id", "season", "week", "posteam"));
        ResolvedRuleset halfPpr = UncertaintyFit.ruleset("Half PPR");
        injuries.each(file, required, r -> {
            priced.add(new TeamWeek(when(r).season(), when(r).week(), today(r.get("posteam"))));
            // Its word for nobody, where nflverse's files are blank.
            if ("NA".equals(r.get("player_id"))) {
                return;
            }
            double[] stats = new double[StatKey.COUNT];
            EXPECTED.forEach((stat, column) -> stats[stat.index()] = Double.parseDouble(r.get(column)));
            Double doubled = chances.put(new PlayerWeek(r.get("player_id"), when(r).season(), when(r).week()),
                    ScoringEngine.score(new StatLine("RB", stats), halfPpr));
            if (doubled != null) {
                throw new IllegalStateException(r.get("player_id") + " is in " + file + " twice for one week");
            }
        });
    }

    /** Every target on a play where the quarterback threw to his first read. */
    private void readFirstReads(Path cache, int season) throws IOException {
        record Play(String game, int play) {}
        Set<Play> first = new HashSet<>();
        injuries.each(cache.resolve("ftn_charting_" + season + ".csv"),
                Set.of("nflverse_game_id", "nflverse_play_id", "read_thrown"), r -> {
            if ("1".equals(r.get("read_thrown"))) {
                first.add(new Play(r.get("nflverse_game_id"), Integer.parseInt(r.get("nflverse_play_id"))));
            }
        });
        injuries.each(cache.resolve("play_by_play_" + season + ".csv.gz"),
                Set.of("game_id", "play_id", "season_type", "week", "posteam", "receiver_player_id"), r -> {
            if ("REG".equals(r.get("season_type")) && !r.get("receiver_player_id").isBlank()
                    && first.contains(new Play(r.get("game_id"), (int) Double.parseDouble(r.get("play_id"))))) {
                int week = Integer.parseInt(r.get("week"));
                usage.computeIfAbsent(new PlayerWeek(r.get("receiver_player_id"), season, week), k -> new Usage())
                        .firstReads++;
                teams.computeIfAbsent(new TeamWeek(season, week, r.get("posteam")), k -> new Usage()).firstReads++;
            }
        });
    }

    private void readScores(Path file) throws IOException {
        injuries.each(file, Set.of("season", "week", "game_type", "home_team", "away_team", "home_score", "away_score"),
                r -> {
            TeamWeek home = new TeamWeek(when(r).season(), when(r).week(), r.get("home_team"));
            TeamWeek away = new TeamWeek(when(r).season(), when(r).week(), r.get("away_team"));
            if ("REG".equals(r.get("game_type")) && injuries.games.containsKey(home)) {
                opponents.put(home, today(away.team()));
                opponents.put(away, today(home.team()));
                allowed.get(today(home.team())).get(when(r)).points = Double.parseDouble(r.get("away_score"));
                allowed.get(today(away.team())).get(when(r)).points = Double.parseDouble(r.get("home_score"));
            }
        });
    }

    private static When when(CSVRecord r) {
        return new When(Integer.parseInt(r.get("season")), Integer.parseInt(r.get("week")));
    }

    /** nflverse leaves a count blank when there was nothing to count. */
    private static double number(CSVRecord r, String column) {
        double value = NflverseExtras.number(r.get(column));
        return Double.isNaN(value) ? 0 : value;
    }

    private static String today(String team) {
        return MOVED.getOrDefault(team, team);
    }

    // ---- one player's week -----------------------------------------------------------

    /** What his games before this one say. */
    RecentRole recent(Case c) {
        return RecentRole.of(before(c).stream().map(game -> {
            PlayerWeek key = new PlayerWeek(c.player(), game.season(), game.week());
            TeamWeek team = new TeamWeek(game.season(), game.week(), today(injuries.teams.get(key)));
            if (!priced.contains(team)) {
                throw new IllegalStateException("no expected points for " + team);
            }
            Usage of = usage.getOrDefault(key, new Usage());
            return new RecentRole.Game(snapShares.get(key), chances.getOrDefault(key, 0.0), of.epa, of.plays);
        }).toList());
    }

    private List<When> before(Case c) {
        return List.copyOf(injuries.played.get(c.player()).headMap(new When(c.season(), c.week()), false)
                .descendingKeySet());
    }

    /** The inputs that were only tried. NaN is one nobody knows. */
    Map<Input, Double> tried(Case c) {
        List<When> before = before(c);
        String opponent = opponents.get(new TeamWeek(c.season(), c.week(),
                injuries.teams.get(new PlayerWeek(c.player(), c.season(), c.week()))));
        Map<Input, Double> theirs = defenses.computeIfAbsent(new When(c.season(), c.week()), this::defenses)
                .get(opponent + " " + c.position());
        Map<Input, Double> tried = new EnumMap<>(theirs);
        tried.put(Input.TARGETS, share(c, before, 1, u -> u.targets));
        tried.put(Input.AIR_YARDS, share(c, before, 1, u -> u.airYards));
        tried.put(Input.FIRST_READS, share(c, before.stream().filter(g -> g.season() >= FIRST_READS_FROM).toList(),
                WeekSignals.MIN_GAMES, u -> u.firstReads));
        return tried;
    }

    /** His part of his teams' total over his games. A game where the team has none says nothing. */
    private double share(Case c, List<When> newestFirst, int fewest, ToDoubleFunction<Usage> of) {
        double his = 0;
        double all = 0;
        int known = 0;
        for (int age = 0; age < newestFirst.size(); age++) {
            When game = newestFirst.get(age);
            PlayerWeek key = new PlayerWeek(c.player(), game.season(), game.week());
            Usage team = teams.get(new TeamWeek(game.season(), game.week(), injuries.teams.get(key)));
            if (team != null && of.applyAsDouble(team) != 0) {
                his += RecentRole.weight(age) * of.applyAsDouble(usage.getOrDefault(key, new Usage()));
                all += RecentRole.weight(age) * of.applyAsDouble(team);
                known++;
            }
        }
        return known < fewest ? Double.NaN : his / all;
    }

    /** By team and position: what each defense had allowed by then, less the average team's. */
    private Map<String, Map<Input, Double>> defenses(When when) {
        Map<String, Map<Input, Double>> all = new HashMap<>();
        for (String position : ScoringPosition.ALL) {
            Map<String, double[]> numbers = new TreeMap<>();
            allowed.forEach((team, games) -> {
                NavigableMap<When, Allowed> before = games.headMap(when, false);
                if (!before.isEmpty()) {
                    numbers.put(team, defense(before, position));
                }
            });
            double[] average = new double[3];
            numbers.values().forEach(of -> Arrays.setAll(average, i -> average[i] + of[i] / numbers.size()));
            numbers.forEach((team, of) -> all.put(team + " " + position, Map.of(
                    Input.OPPONENT_EPA, of[0] - average[0], Input.OPPONENT_POINTS, of[1] - average[1],
                    Input.OPPONENT_TO_POSITION, of[2] - average[2])));
        }
        return all;
    }

    private static double[] defense(NavigableMap<When, Allowed> before, String position) {
        boolean run = "RB".equals(position);
        double epa = 0;
        double plays = 0;
        double points = 0;
        double to = 0;
        double weights = 0;
        int age = 0;
        for (Allowed game : before.descendingMap().values().stream().limit(DEFENSE_GAMES).toList()) {
            double weight = Math.pow(0.5, age++ / DEFENSE_HALF_LIFE);
            epa += weight * (run ? game.rushEpa : game.passEpa);
            plays += weight * (run ? game.carries : game.passPlays);
            points += weight * game.points;
            to += weight * game.to.getOrDefault(position, 0.0);
            weights += weight;
        }
        return new double[] {epa / plays, points / weights, to / weights};
    }
}
