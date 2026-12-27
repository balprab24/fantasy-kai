package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueProvider.Pairing;
import com.fantasykai.leagues.LeagueProvider.Reading;
import com.fantasykai.leagues.LeagueSnapshot.LeagueType;
import com.fantasykai.leagues.LeagueSnapshot.RosterEntry;
import com.fantasykai.leagues.LeagueSnapshot.Team;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * An ESPN league as {@link EspnJson} keeps it, in our terms. The same for an answer from ESPN and for a file a member
 * saved, and it reads nothing else: no network, no database, no clock.
 *
 * <p>Every number is checked before it goes further, because the database's own refusal prints the row, and a log is
 * no place for somebody's league. For the same reason a message here says what is wrong and never what it was.
 *
 * <p>No manager is read, by name or by id, so {@link Team#managerName} is null and the member says which team is theirs.
 */
@Component
public class EspnLeagueParser {

    /** ESPN's league ids are 32-bit: it answers a larger one with a 400. */
    static final int MAX_ID = Integer.MAX_VALUE;
    private static final int FOOTBALL = 1;
    private static final int LAST_NFL_WEEK = 18;
    /** Past any price ESPN takes, and small enough that no sum of them stops being a number. */
    private static final double MAX_POINTS = 10_000;
    private static final int NAME_MAX = 128;

    /** Not text: controls, halves of a character, and the marks that turn the rest of a line around. */
    private static final Pattern NOT_TEXT = Pattern.compile("[\\p{Cntrl}\\p{Cs}\\u202A-\\u202E\\u2066-\\u2069]");

    /** A defense's player id is this less its team's number. All 32 matched on ESPN's own list, 2026-12-27. */
    private static final int DEFENSE_IDS = -16_000;
    /** ESPN's team numbers, read from its own schedule on 2026-12-27, in {@code teams.abbr}: LA and WAS are ours. */
    private static final Map<Integer, String> TEAMS = Map.ofEntries(
            Map.entry(1, "ATL"), Map.entry(2, "BUF"), Map.entry(3, "CHI"), Map.entry(4, "CIN"), Map.entry(5, "CLE"),
            Map.entry(6, "DAL"), Map.entry(7, "DEN"), Map.entry(8, "DET"), Map.entry(9, "GB"), Map.entry(10, "TEN"),
            Map.entry(11, "IND"), Map.entry(12, "KC"), Map.entry(13, "LV"), Map.entry(14, "LA"), Map.entry(15, "MIA"),
            Map.entry(16, "MIN"), Map.entry(17, "NE"), Map.entry(18, "NO"), Map.entry(19, "NYG"), Map.entry(20, "NYJ"),
            Map.entry(21, "PHI"), Map.entry(22, "ARI"), Map.entry(23, "PIT"), Map.entry(24, "LAC"), Map.entry(25, "SF"),
            Map.entry(26, "SEA"), Map.entry(27, "TB"), Map.entry(28, "WAS"), Map.entry(29, "CAR"), Map.entry(30, "JAX"),
            Map.entry(33, "BAL"), Map.entry(34, "HOU"));

    /** The scoring types whose numbers are points. The others count who won each stat. */
    private static final Set<String> BY_POINTS = Set.of("H2H_POINTS", "TOTAL_SEASON_POINTS");

    private final EspnScoringMapper scoring;

    public EspnLeagueParser(EspnScoringMapper scoring) {
        this.scoring = scoring;
    }

    /** @throws LeagueDataException when it is not a football league, or not all of one */
    public Reading parse(JsonNode league) {
        JsonNode settings = league.path("settings");
        if (!settings.isObject() || !league.path("teams").isArray()) {
            throw new LeagueDataException("It has no league settings or no teams.");
        }
        if (league.has("gameId") && whole(league, "gameId", 0, MAX_ID) != FOOTBALL) {
            throw new LeagueDataException("It is a league for another sport.");
        }
        int id = whole(league, "id", 1, MAX_ID);
        int season = whole(league, "seasonId", 2020, 2100);
        int week = whole(league, "scoringPeriodId", 0, 100);

        List<Team> teams = new ArrayList<>();
        Map<String, RosterEntry> roster = new LinkedHashMap<>();
        for (JsonNode team : league.path("teams")) {
            Team read = team(team);
            if (teams.stream().anyMatch(other -> other.externalTeamId().equals(read.externalTeamId()))) {
                throw new LeagueDataException("Two of its teams have the same id.");
            }
            teams.add(read);
            for (JsonNode entry : team.path("roster").path("entries")) {
                RosterEntry spot = spot(read.externalTeamId(), entry);
                if (roster.putIfAbsent(spot.externalPlayerId(), spot) != null) {
                    throw new LeagueDataException("The same player is on two of its rosters.");
                }
            }
        }
        if (teams.isEmpty()) {
            throw new LeagueDataException("It has no teams.");
        }
        // Not the same as rosters with nobody on them: it is a page saved from another address.
        if (league.path("teams").valueStream().noneMatch(team -> team.path("roster").isObject())) {
            throw new LeagueDataException("It has no rosters.");
        }

        Map<RosterSlot, Integer> slots = new EnumMap<>(RosterSlot.class);
        Map<String, Integer> unmodeledSlots = new TreeMap<>();
        JsonNode counts = settings.path("rosterSettings").path("lineupSlotCounts");
        if (!counts.isObject()) {
            throw new LeagueDataException("It doesn't say which lineup slots it has.");
        }
        for (String name : counts.propertyNames()) {
            int slot = number(name);
            int count = whole(counts, name, 0, 100);
            if (count > 0) {
                RosterSlot.fromEspn(slot).ifPresentOrElse(ours -> slots.merge(ours, count, Integer::sum),
                        () -> unmodeledSlots.merge(RosterSlot.espnName(slot), count, Integer::sum));
            }
        }

        Map<Integer, List<Integer>> regularSeason = regularSeason(settings.path("scheduleSettings"));
        List<Integer> remaining = regularSeason.values().stream().flatMap(List::stream).distinct().sorted()
                .filter(w -> w >= week).toList();
        // The week after the last one that counts, with or without playoffs: it is where the rest of the season ends.
        Integer over = regularSeason.values().stream().flatMap(List::stream).max(Integer::compare)
                .map(last -> last + 1).orElse(null);

        LeagueSnapshot snapshot = new LeagueSnapshot(String.valueOf(id), name("ESPN league", settings, "name"), season,
                numTeams(settings, teams), optional(settings.path("draftSettings"), "keeperCount", 0, 100) > 0
                        ? LeagueType.KEEPER : LeagueType.REDRAFT,
                scoring(settings.path("scoringSettings")), slots, unmodeledSlots,
                settings.path("scheduleSettings").hasNonNull("playoffTeamCount")
                        ? whole(settings.path("scheduleSettings"), "playoffTeamCount", 0, 100) : null, over,
                null, remaining, teams, new ArrayList<>(roster.values()));
        Map<Integer, List<Pairing>> pairings = pairings(league.path("schedule"), regularSeason, remaining, teams);
        return new Reading(snapshot, stored -> pairings, true);
    }

    private static Team team(JsonNode team) {
        int id = whole(team, "id", 0, MAX_ID);
        JsonNode record = team.path("record").path("overall");
        return new Team(String.valueOf(id), name("Team " + id, team, "name", "location", "nickname"), null, Set.of(),
                optional(record, "wins", 0, 1_000), optional(record, "losses", 0, 1_000),
                optional(record, "ties", 0, 1_000));
    }

    /** A defense by its team, as Sleeper has it. An id we don't know stays a number, and shows as not matched. */
    private static RosterEntry spot(String teamId, JsonNode entry) {
        int player = whole(entry, "playerId", -MAX_ID, MAX_ID);
        String defense = TEAMS.get(DEFENSE_IDS - player);
        int slot = whole(entry, "lineupSlotId", 0, 1_000);
        return new RosterEntry(teamId, defense != null ? defense : String.valueOf(player),
                RosterSlot.fromEspn(slot).map(RosterSlot::name).orElse("UNMODELED"));
    }

    private LeagueScoring scoring(JsonNode settings) {
        Map<Integer, EspnScoringMapper.Item> items = new TreeMap<>();
        if (!settings.path("scoringItems").isArray()) {
            throw new LeagueDataException("It has no scoring settings.");
        }
        for (JsonNode item : settings.path("scoringItems")) {
            int stat = whole(item, "statId", 0, 100_000);
            Map<Integer, Double> overrides = new HashMap<>();
            for (String position : item.path("pointsOverrides").propertyNames()) {
                overrides.put(number(position), points(item.path("pointsOverrides"), position));
            }
            if (items.put(stat, new EspnScoringMapper.Item(stat, points(item, "points"), overrides)) != null) {
                throw new LeagueDataException("It scores the same stat twice.");
            }
        }
        String type = settings.path("scoringType").asString("H2H_POINTS");
        return scoring.map(!BY_POINTS.contains(type), items.values());
    }

    /** Each regular-season matchup's NFL weeks. A matchup can last two. */
    private static Map<Integer, List<Integer>> regularSeason(JsonNode settings) {
        Map<Integer, List<Integer>> weeks = new TreeMap<>();
        int matchups = optional(settings, "matchupPeriodCount", 0, 100);
        JsonNode periods = settings.path("matchupPeriods");
        for (String name : periods.propertyNames()) {
            int matchup = number(name);
            if (matchup > matchups) {
                continue; // the playoffs
            }
            Set<Integer> its = new TreeSet<>();
            for (int i = 0; i < periods.path(name).size(); i++) {
                JsonNode week = periods.path(name).get(i);
                if (!week.isIntegralNumber() || week.asLong(0) < 1 || week.asLong(0) > LAST_NFL_WEEK) {
                    throw new LeagueDataException("One of its matchups is in a week the NFL doesn't have.");
                }
                its.add(week.asInt(0));
            }
            weeks.put(matchup, List.copyOf(its));
        }
        return weeks;
    }

    /** Both sides of every game still to play. A team with a week off has no other side, and so no game. */
    private static Map<Integer, List<Pairing>> pairings(JsonNode schedule, Map<Integer, List<Integer>> regularSeason,
            List<Integer> remaining, List<Team> teams) {
        Set<String> known = new HashSet<>();
        teams.forEach(team -> known.add(team.externalTeamId()));
        Map<Integer, List<Pairing>> pairings = new TreeMap<>();
        for (JsonNode game : schedule) {
            String home = side(game.path("home"));
            String away = side(game.path("away"));
            if (home == null || away == null || home.equals(away) || !known.contains(home) || !known.contains(away)) {
                continue;
            }
            for (int week : regularSeason.getOrDefault(optional(game, "matchupPeriodId", 0, 1_000), List.of())) {
                if (remaining.contains(week)) {
                    List<Pairing> games = pairings.computeIfAbsent(week, ignored -> new ArrayList<>());
                    games.add(new Pairing(home, away));
                    games.add(new Pairing(away, home));
                }
            }
        }
        return pairings;
    }

    private static String side(JsonNode side) {
        JsonNode team = side.path("teamId");
        return team.isIntegralNumber() ? String.valueOf(team.asLong(0)) : null;
    }

    /** Its size, or the teams it has: a league can be waiting for its last ones to join. */
    private static int numTeams(JsonNode settings, List<Team> teams) {
        int size = Math.max(optional(settings, "size", 0, 1_000), teams.size());
        if (size < 2 || size > 32) {
            throw new LeagueDataException("It has too few or too many teams.");
        }
        return size;
    }

    /** The first field's text, or the others' put together: ESPN had a location and a nickname before it had a name. */
    private static String name(String otherwise, JsonNode node, String first, String... parts) {
        String name = text(node, first);
        if (name.isEmpty()) {
            StringBuilder whole = new StringBuilder();
            for (String part : parts) {
                whole.append(text(node, part)).append(' ');
            }
            name = whole.toString().strip();
        }
        if (name.isEmpty()) {
            return otherwise;
        }
        return name.codePointCount(0, name.length()) <= NAME_MAX
                ? name : name.substring(0, name.offsetByCodePoints(0, NAME_MAX)).strip();
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isString() ? NOT_TEXT.matcher(value.asString("")).replaceAll("").strip() : "";
    }

    private static double points(JsonNode node, String field) {
        JsonNode value = node.path(field);
        double points = value.isNumber() ? value.asDouble(Double.NaN) : Double.NaN;
        if (!(Math.abs(points) <= MAX_POINTS)) {
            throw new LeagueDataException("One of its scoring settings has no number we can use.");
        }
        return points;
    }

    /** A field that has to be there. */
    private static int whole(JsonNode node, String field, int from, int to) {
        JsonNode value = node.path(field);
        if (!value.isIntegralNumber() || value.asLong(0) < from || value.asLong(0) > to) {
            throw new LeagueDataException("Its " + field + " is missing or is not a number we can use.");
        }
        return (int) value.asLong(0);
    }

    /** One that may be absent, which is 0. Present, it is held to the same. */
    private static int optional(JsonNode node, String field, int from, int to) {
        JsonNode value = node.path(field);
        return value.isMissingNode() || value.isNull() ? 0 : whole(node, field, from, to);
    }

    /** A field whose name is an id. */
    private static int number(String name) {
        if (!name.matches("\\d{1,5}")) {
            throw new LeagueDataException("One of its ids is not a number we can use.");
        }
        return Integer.parseInt(name);
    }
}
