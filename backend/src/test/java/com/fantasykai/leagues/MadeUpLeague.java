package com.fantasykai.leagues;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.IntStream;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** A league nobody plays in, in the shape our site sends one from ESPN. ESPN's own default scoring, 1 a catch. */
final class MadeUpLeague {

    /** ESPN's numbers for its lineup slots. */
    static final int QB = 0;
    static final int RB = 2;
    static final int WR = 4;
    static final int TE = 6;
    static final int SUPERFLEX = 7;
    static final int DST = 16;
    static final int K = 17;
    static final int BENCH = 20;
    static final int IR = 21;
    static final int FLEX = 23;

    static final String TITLE = "WINNERS_BRACKET";
    static final String CONSOLATION = "LOSERS_CONSOLATION_LADDER";

    static final Map<Integer, Integer> USUAL = Map.of(QB, 1, RB, 2, WR, 2, TE, 1, FLEX, 1, K, 1, DST, 1, BENCH, 3, IR, 1);

    private static final JsonNode SCORING = EspnFixtures.file("leaguedefaults.json").path("settings").path("scoringSettings");

    private final int id;
    private int week = 16;
    private Map<Integer, Integer> slots = USUAL;
    private int regular = 17;
    private int playoffTeams = 2;
    private final Map<Integer, List<Integer>> twoWeeks = new HashMap<>();
    private final Map<Integer, Map<Integer, Integer>> rosters = new TreeMap<>();
    private final List<Map<String, Object>> games = new ArrayList<>();

    MadeUpLeague(int id) {
        this.id = id;
    }

    MadeUpLeague slots(Map<Integer, Integer> slots) {
        this.slots = slots;
        return this;
    }

    MadeUpLeague week(int week) {
        this.week = week;
        return this;
    }

    /** @param regular matchups before the playoffs, a week each */
    MadeUpLeague season(int regular, int playoffTeams) {
        this.regular = regular;
        this.playoffTeams = playoffTeams;
        return this;
    }

    /** The matchup that lasts the week it would and the one after. Every later one is a week later. */
    MadeUpLeague twoWeeks(int matchup) {
        twoWeeks.put(matchup, List.of());
        return this;
    }

    /** @param players ESPN's id for each, and the slot he is in */
    MadeUpLeague team(int team, Map<Integer, Integer> players) {
        rosters.put(team, new LinkedHashMap<>(players));
        return this;
    }

    Map<Integer, Integer> team(int team) {
        return rosters.get(team);
    }

    Map<Integer, Map<Integer, Integer>> team() {
        return rosters;
    }

    /** @param away null for a week off */
    MadeUpLeague game(int matchup, int home, Integer away, String tier) {
        Map<String, Object> game = new HashMap<>(Map.of("matchupPeriodId", matchup, "playoffTierType", tier,
                "home", Map.of("teamId", home)));
        if (away != null) {
            game.put("away", Map.of("teamId", away));
        }
        games.add(game);
        return this;
    }

    JsonNode file(String mine) {
        Map<String, List<Integer>> periods = new LinkedHashMap<>();
        int next = 1;
        for (int matchup = 1; next <= 18; matchup++) {
            boolean two = twoWeeks.containsKey(matchup) && next < 18;
            periods.put(String.valueOf(matchup), two ? List.of(next, next + 1) : List.of(next));
            next += two ? 2 : 1;
        }
        List<Map<String, Object>> schedule = new ArrayList<>(games);
        List<Integer> ids = List.copyOf(rosters.keySet());
        for (int matchup = 1; matchup <= regular; matchup++) {
            // The first of them plays each of the others in turn.
            int rival = 1 + (matchup - 1) % (ids.size() - 1);
            List<Integer> rest = new ArrayList<>(ids);
            schedule.add(Map.of("matchupPeriodId", matchup, "playoffTierType", "NONE", "home",
                    Map.of("teamId", rest.removeFirst()), "away", Map.of("teamId", rest.remove(rival - 1))));
            for (int i = 0; i + 1 < rest.size(); i += 2) {
                schedule.add(Map.of("matchupPeriodId", matchup, "playoffTierType", "NONE",
                        "home", Map.of("teamId", rest.get(i)), "away", Map.of("teamId", rest.get(i + 1))));
            }
        }
        Map<String, Integer> counts = new HashMap<>();
        slots.forEach((slot, count) -> counts.put(String.valueOf(slot), count));
        Map<String, Object> league = new LinkedHashMap<>();
        league.put("gameId", 1);
        league.put("id", id);
        league.put("seasonId", LeaguePagesTests.SEASON);
        league.put("scoringPeriodId", week);
        league.put("settings", Map.of("name", "Made-Up League " + id, "size", ids.size(),
                "rosterSettings", Map.of("lineupSlotCounts", counts),
                "scheduleSettings", Map.of("matchupPeriodCount", regular, "playoffTeamCount", playoffTeams,
                        "matchupPeriods", periods),
                "scoringSettings", SCORING));
        league.put("teams", IntStream.range(0, ids.size()).mapToObj(i -> Map.of("id", ids.get(i),
                "name", "Made-Up Team " + ids.get(i),
                "record", Map.of("overall", Map.of("wins", 10 - i, "losses", 4 + i, "ties", 0,
                        "pointsFor", 1500.25 - 40 * i, "pointsAgainst", 1400.5 + i, "streakLength", i + 1, "streakType",
                        i % 2 == 0 ? "WIN" : "LOSS")),
                "roster", Map.of("entries", rosters.get(ids.get(i)).entrySet().stream().map(spot ->
                        Map.of("playerId", spot.getKey(), "lineupSlotId", spot.getValue())).toList()))).toList());
        league.put("schedule", schedule);
        return JsonMapper.shared().valueToTree(Map.of("myTeamExternalId", mine, "league", league));
    }
}
