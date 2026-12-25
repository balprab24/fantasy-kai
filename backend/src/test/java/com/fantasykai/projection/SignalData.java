package com.fantasykai.projection;

import com.fantasykai.projection.InjuryData.Behind;
import com.fantasykai.projection.InjuryData.PlayerWeek;
import com.fantasykai.projection.InjuryData.Rostered;
import com.fantasykai.projection.InjuryData.TeamWeek;
import com.fantasykai.projection.InjuryData.When;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.RegularQuarterbacks;
import com.fantasykai.projections.RegularQuarterbacks.PastGame;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.signals.WeekSignals;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.NavigableSet;
import java.util.Objects;
import java.util.OptionalDouble;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Every game the week signals are fitted and tested on: a player's usual points, what he scored, and what
 * each signal had to go on before kickoff. From nflverse files alone, on top of {@link InjuryData}, which
 * works out the usual points and the next man. docs/perf/week-signals.md defines every term.
 */
final class SignalData {

    /** The effects are fitted on, and graded on, players with this many usual points. */
    static final double MIN_USUAL = 5;

    /** A chance of rain is not rain, and neither is a dome's "zero". */
    private static final Pattern WET = Pattern.compile(
            "rain|shower|drizz|snow|sleet|wintry|storm|mist|flurr|flake", Pattern.CASE_INSENSITIVE);
    private static final Pattern MAYBE = Pattern.compile(
            "chance|change of|possible|threat|expected|likely|forecast|zero|no ", Pattern.CASE_INSENSITIVE);
    private static final Pattern TEMP = Pattern.compile("Temp:\\s*(-?\\d+)");
    private static final Pattern WIND = Pattern.compile("Wind:\\D*(\\d+)");

    /** What {@code games.csv} says of the lists that every file since 2021 calls RES. */
    private static final Set<String> RESERVE_BEFORE_2021 = Set.of("PUP", "NFI", "NON", "RSN", "RSR", "SUS");

    /** Each null is a value nobody wrote down. {@code rainChance} is 0 or 100: it did or it did not. */
    record Weather(Integer temp, Integer wind, Integer rainChance) {}

    /**
     * @param teamPoints       what the line said his team should score; null without one
     * @param recentTeamPoints the same over his recent games, by his usual points' weights; null without any
     * @param weather          null indoors
     * @param missedLast       his team's last game this season went on without him
     * @param back             and he was hurt for it
     * @param quarterbackOut   never set for a quarterback
     * @param starterUsual     the usual points of the man ahead of him who was known to be out; null for nobody
     */
    record Case(String player, int season, int week, String position, double usual, double points,
            Double teamPoints, Double recentTeamPoints, Weather weather, boolean missedLast, boolean back,
            boolean quarterbackOut, Double starterUsual) {}

    private record Day(Double teamPoints, boolean indoors, Weather weather) {}

    final InjuryData injuries;
    final List<Case> cases = new ArrayList<>();
    /** Outdoor games with no weather note at all, so nobody can say whether it rained. */
    int noNote;

    private final Map<TeamWeek, Day> days = new HashMap<>();
    private final Map<String, NavigableSet<When>> teamGames = new HashMap<>();
    /** Quarterbacks who were hurt and did not play. */
    private final Map<TeamWeek, Set<String>> missedHurt = new HashMap<>();
    private final boolean healthyAgain;

    private SignalData(InjuryData injuries, boolean healthyAgain) {
        this.injuries = injuries;
        this.healthyAgain = healthyAgain;
    }

    /**
     * @param healthyAgain whether a regular quarterback counts as soon as he is healthy again, as he does on the
     *                     site. {@code week-signals-v1} was fitted without him, so a fit that has to come out the
     *                     same leaves him out
     */
    static SignalData load(Path cache, int history, int from, int to, boolean healthyAgain) throws IOException {
        SignalData data = new SignalData(InjuryData.load(cache, history, from, to), healthyAgain);
        data.injuries.games.keySet().forEach(game -> data.teamGames
                .computeIfAbsent(game.team(), team -> new TreeSet<>()).add(new When(game.season(), game.week())));
        Map<String, String> notes = new HashMap<>();
        for (int season = from; season <= to; season++) {
            data.injuries.each(cache.resolve("play_by_play_" + season + ".csv.gz"), Set.of("game_id", "weather"),
                    r -> notes.putIfAbsent(r.get("game_id"), r.get("weather")));
        }
        data.readDays(cache.resolve("games.csv"), from, notes);
        data.build(from);
        return data;
    }

    private void readDays(Path file, int from, Map<String, String> notes) throws IOException {
        injuries.each(file, Set.of("game_id", "season", "week", "game_type", "home_team", "away_team", "spread_line",
                "total_line", "roof", "temp", "wind"), r -> {
            int season = Integer.parseInt(r.get("season"));
            int week = Integer.parseInt(r.get("week"));
            TeamWeek home = new TeamWeek(season, week, r.get("home_team"));
            if (!"REG".equals(r.get("game_type")) || !injuries.games.containsKey(home)) {
                return;
            }
            boolean indoors = Set.of("dome", "closed").contains(r.get("roof"));
            String note = notes.getOrDefault(r.get("game_id"), "");
            if (!indoors && season >= from && note.isBlank()) {
                noNote++;
            }
            Weather weather = weather(r.get("temp"), r.get("wind"), note);
            double spread = NflverseExtras.number(r.get("spread_line"));
            double total = NflverseExtras.number(r.get("total_line"));
            boolean line = !Double.isNaN(spread) && !Double.isNaN(total);
            days.put(home, new Day(line ? total / 2 + spread / 2 : null, indoors, weather));
            days.put(new TeamWeek(season, week, r.get("away_team")),
                    new Day(line ? total / 2 - spread / 2 : null, indoors, weather));
        });
    }

    static Weather weather(String temp, String wind, String note) {
        int numbers = note.indexOf("Temp:");
        String sky = numbers < 0 ? note : note.substring(0, numbers);
        return new Weather(temp.isBlank() ? first(TEMP, note) : Integer.valueOf(temp),
                wind.isBlank() ? first(WIND, note) : Integer.valueOf(wind),
                sky.isBlank() ? null : WET.matcher(sky).find() && !MAYBE.matcher(sky).find() ? 100 : 0);
    }

    private static Integer first(Pattern pattern, String note) {
        Matcher matcher = pattern.matcher(note);
        return matcher.find() ? Integer.valueOf(matcher.group(1)) : null;
    }

    private void build(int from) {
        Map<PlayerWeek, Double> starters = new HashMap<>();
        for (Behind behind : injuries.behind) {
            var starter = behind.starter();
            if (WeekSignals.out(status(starter.player(), starter.team(), new When(starter.season(), starter.week())))) {
                starters.merge(new PlayerWeek(behind.player(), starter.season(), starter.week()), starter.usual(),
                        Math::max);
            }
        }
        injuries.rosters.forEach((at, rostered) -> {
            When when = new When(at.season(), at.week());
            if ("QB".equals(injuries.positions.get(at.player()))
                    && !injuries.played.getOrDefault(at.player(), new TreeMap<>()).containsKey(when)
                    && WeekSignals.hurt(status(at.player(), rostered.team(), when))) {
                missedHurt.computeIfAbsent(new TeamWeek(at.season(), at.week(), rostered.team()), t -> new HashSet<>())
                        .add(at.player());
            }
        });
        injuries.played.forEach((player, games) -> {
            String position = injuries.positions.get(player);
            if (ScoringPosition.ALL.contains(position)) {
                games.tailMap(new When(from, 1), true).forEach((when, points) -> {
                    PlayerWeek key = new PlayerWeek(player, when.season(), when.week());
                    String team = injuries.teams.get(key);
                    Day day = days.get(new TeamWeek(when.season(), when.week(), team));
                    NavigableMap<When, Double> before = games.headMap(when, false);
                    if (day == null || before.size() < WeekSignals.MIN_GAMES
                            || "QB".equals(position) && !expectedToStart(player, team, when)) {
                        return;
                    }
                    When last = lastGame(team, when);
                    boolean missedLast = last != null && !before.containsKey(last);
                    cases.add(new Case(player, when.season(), when.week(), position, injuries.usual(player, when),
                            points, day.teamPoints(), recentTeamPoints(player, before),
                            day.indoors() ? null : day.weather(), missedLast,
                            missedLast && WeekSignals.hurt(status(player, team, last)),
                            !"QB".equals(position) && regularQuarterbackOut(team, when), starters.get(key)));
                });
            }
        });
    }

    private Double recentTeamPoints(String player, NavigableMap<When, Double> before) {
        List<Double> newestFirst = new ArrayList<>();
        for (When when : before.descendingKeySet()) {
            String team = injuries.teams.get(new PlayerWeek(player, when.season(), when.week()));
            Day day = days.get(new TeamWeek(when.season(), when.week(), team));
            newestFirst.add(day == null ? null : day.teamPoints());
        }
        OptionalDouble points = WeekSignals.recentTeamPoints(newestFirst);
        return points.isPresent() ? points.getAsDouble() : null;
    }

    /** His team's last game this season; null in its first. */
    private When lastGame(String team, When when) {
        When last = teamGames.get(team).lower(when);
        return last != null && last.season() == when.season() ? last : null;
    }

    /** UNKNOWN for a player who was not on this team's roster. */
    private AvailabilityStatus status(String player, String team, When when) {
        PlayerWeek key = new PlayerWeek(player, when.season(), when.week());
        Rostered rostered = injuries.rosters.get(key);
        if (rostered == null || !rostered.team().equals(team)) {
            return AvailabilityStatus.UNKNOWN;
        }
        String roster = RESERVE_BEFORE_2021.contains(rostered.status()) ? "RES" : rostered.status();
        AvailabilityStatus listed = AvailabilityRules.classify(roster, null);
        return listed == AvailabilityStatus.AVAILABLE ? injuries.reports.getOrDefault(key, listed) : listed;
    }

    /**
     * The healthy quarterback highest on the chart, or the regular one who is healthy again with no game status,
     * as {@code StartingQuarterbacks} picks them. When two are level or there is no chart it names nobody, and
     * then the site ranks them all but a Doubtful one. From 2015 to 2026 nobody was Doubtful when that happened.
     */
    private boolean expectedToStart(String player, String team, When when) {
        Map<String, Integer> chart = new HashMap<>(injuries.charts
                .getOrDefault(new TeamWeek(when.season(), when.week(), team), Map.of()).getOrDefault("QB", Map.of()));
        chart.keySet().removeIf(qb -> !healthy(qb, team, when));
        Integer first = chart.values().stream().min(Integer::compareTo).orElse(null);
        List<String> top = chart.keySet().stream().filter(qb -> Objects.equals(chart.get(qb), first)).toList();
        return top.size() != 1 || top.getFirst().equals(player)
                || healthyAgain && RegularQuarterbacks.healthyAgain(
                        qb -> !qb.equals(top.getFirst()) && healthy(qb, team, when)
                                && AvailabilityRules.noGameStatus(status(qb, team, when), null),
                        top.getFirst(), lastGames(team, when)).filter(player::equals).isPresent();
    }

    private boolean healthy(String player, String team, When when) {
        return injuries.healthy(new PlayerWeek(player, when.season(), when.week()), team);
    }

    private boolean regularQuarterbackOut(String team, When when) {
        return WeekSignals.regularQuarterback(lastGames(team, when).stream().map(PastGame::threwMost).toList())
                .filter(regular -> WeekSignals.out(status(regular, team, when))).isPresent();
    }

    /** Newest first. */
    private List<PastGame<String>> lastGames(String team, When when) {
        return teamGames.get(team).headSet(when, false).descendingSet().stream()
                .limit(WeekSignals.REGULAR_FROM_GAMES)
                .map(game -> new TeamWeek(game.season(), game.week(), team))
                .map(game -> new PastGame<>(threwMost(game), game.season() == when.season()
                        ? missedHurt.getOrDefault(game, Set.of()) : Set.<String>of())).toList();
    }

    private String threwMost(TeamWeek game) {
        return injuries.passes.getOrDefault(game, Map.of()).entrySet().stream()
                .filter(e -> "QB".equals(injuries.positions.get(e.getKey())))
                .max(Map.Entry.<String, Double>comparingByValue().thenComparing(Map.Entry.comparingByKey()))
                .map(Map.Entry::getKey).orElse(null);
    }
}
