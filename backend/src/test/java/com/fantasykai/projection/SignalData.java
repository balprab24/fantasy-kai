package com.fantasykai.projection;

import com.fantasykai.projection.InjuryData.Behind;
import com.fantasykai.projection.InjuryData.PlayerWeek;
import com.fantasykai.projection.InjuryData.Rostered;
import com.fantasykai.projection.InjuryData.TeamWeek;
import com.fantasykai.projection.InjuryData.When;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.query.ScoringPosition;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.NavigableSet;
import java.util.Objects;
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
    private static final int MIN_GAMES = 3;

    /** How many of his team's last games say who its regular quarterback is. */
    private static final int REGULAR_FROM_GAMES = 8;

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

    private SignalData(InjuryData injuries) {
        this.injuries = injuries;
    }

    static SignalData load(Path cache, int history, int from, int to) throws IOException {
        SignalData data = new SignalData(InjuryData.load(cache, history, from, to));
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
            if (out(starter.player(), starter.team(), new When(starter.season(), starter.week()))) {
                starters.merge(new PlayerWeek(behind.player(), starter.season(), starter.week()), starter.usual(),
                        Math::max);
            }
        }
        injuries.played.forEach((player, games) -> {
            String position = injuries.positions.get(player);
            if (ScoringPosition.ALL.contains(position)) {
                games.tailMap(new When(from, 1), true).forEach((when, points) -> {
                    PlayerWeek key = new PlayerWeek(player, when.season(), when.week());
                    String team = injuries.teams.get(key);
                    Day day = days.get(new TeamWeek(when.season(), when.week(), team));
                    NavigableMap<When, Double> before = games.headMap(when, false);
                    if (day == null || before.size() < MIN_GAMES
                            || "QB".equals(position) && !expectedToStart(player, team, when)) {
                        return;
                    }
                    When last = lastGame(team, when);
                    boolean missedLast = last != null && !before.containsKey(last);
                    cases.add(new Case(player, when.season(), when.week(), position, injuries.usual(player, when),
                            points, day.teamPoints(), recentTeamPoints(player, before),
                            day.indoors() ? null : day.weather(), missedLast,
                            missedLast && hurt(player, team, last),
                            !"QB".equals(position) && regularQuarterbackOut(team, when), starters.get(key)));
                });
            }
        });
    }

    private Double recentTeamPoints(String player, NavigableMap<When, Double> before) {
        double sum = 0;
        double total = 0;
        int age = 0;
        for (When when : before.descendingKeySet()) {
            double weight = Math.pow(0.5, age++ / InjuryData.HALF_LIFE_GAMES);
            String team = injuries.teams.get(new PlayerWeek(player, when.season(), when.week()));
            Day day = days.get(new TeamWeek(when.season(), when.week(), team));
            if (day != null && day.teamPoints() != null) {
                sum += weight * day.teamPoints();
                total += weight;
            }
        }
        return total == 0 ? null : sum / total;
    }

    /** His team's last game this season; null in its first. */
    private When lastGame(String team, When when) {
        When last = teamGames.get(team).lower(when);
        return last != null && last.season() == when.season() ? last : null;
    }

    /** With this team that week, and on its injury report or a reserve list. */
    private boolean hurt(String player, String team, When when) {
        AvailabilityStatus status = status(player, team, when);
        return switch (status) {
            case RESERVE, OUT, DOUBTFUL, QUESTIONABLE -> true;
            case AVAILABLE, NOT_ON_ROSTER, UNKNOWN -> false;
        };
    }

    /** With this team, and known before the game not to be playing in it. */
    private boolean out(String player, String team, When when) {
        AvailabilityStatus status = status(player, team, when);
        return status == AvailabilityStatus.RESERVE || status == AvailabilityStatus.OUT
                || status == AvailabilityStatus.DOUBTFUL;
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
     * The healthy quarterback highest on the chart, as {@code StartingQuarterbacks} picks him. When two are
     * level or there is no chart it names nobody, and then the site ranks them all.
     */
    private boolean expectedToStart(String player, String team, When when) {
        Map<String, Integer> chart = new HashMap<>(injuries.charts
                .getOrDefault(new TeamWeek(when.season(), when.week(), team), Map.of()).getOrDefault("QB", Map.of()));
        chart.keySet().removeIf(qb -> !injuries.healthy(new PlayerWeek(qb, when.season(), when.week()), team));
        Integer first = chart.values().stream().min(Integer::compareTo).orElse(null);
        List<String> top = chart.keySet().stream().filter(qb -> Objects.equals(chart.get(qb), first)).toList();
        return top.size() != 1 || top.getFirst().equals(player);
    }

    /** The one who threw most in the most of its last games, the newest counting most. */
    private boolean regularQuarterbackOut(String team, When when) {
        Map<String, Double> starts = new TreeMap<>();
        int age = 0;
        for (When game : teamGames.get(team).headSet(when, false).descendingSet()) {
            if (age == REGULAR_FROM_GAMES) {
                break;
            }
            double weight = Math.pow(0.5, age++ / InjuryData.HALF_LIFE_GAMES);
            injuries.passes.getOrDefault(new TeamWeek(game.season(), game.week(), team), Map.of()).entrySet().stream()
                    .filter(e -> "QB".equals(injuries.positions.get(e.getKey())))
                    .max(Map.Entry.<String, Double>comparingByValue().thenComparing(Map.Entry.comparingByKey()))
                    .ifPresent(e -> starts.merge(e.getKey(), weight, Double::sum));
        }
        return starts.entrySet().stream().max(Map.Entry.comparingByValue())
                .filter(regular -> out(regular.getKey(), team, when)).isPresent();
    }
}
