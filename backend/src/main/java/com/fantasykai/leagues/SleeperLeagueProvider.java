package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueSnapshot.LeagueType;
import com.fantasykai.leagues.LeagueSnapshot.RosterEntry;
import com.fantasykai.leagues.LeagueSnapshot.Team;
import com.fantasykai.leagues.LeagueSnapshot.Totals;
import java.net.URI;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * Sleeper, read through its public, read-only API (plan A1). No secret exists
 * to hold: a member types a username, and the stable {@code user_id} it
 * resolves to is what gets stored.
 *
 * <p>An import or sync is four calls -- league, users, rosters, the NFL state
 * -- plus one per regular-season week still missing, and two for the brackets once
 * the league's playoffs are on. Each call spends one unit of the shared budget in
 * {@link LeagueLimits}.
 *
 * <p>Sleeper is free for non-commercial use only, which this project is.
 */
@Component
public class SleeperLeagueProvider implements LeagueProvider.WithAccounts {

    public static final String PLATFORM = "sleeper";

    /** Plan S1: the only shapes a user-supplied part of a Sleeper URL may take. */
    static final Pattern USERNAME = Pattern.compile("[A-Za-z0-9_]{1,40}");
    static final Pattern LEAGUE_ID = Pattern.compile("\\d{1,20}");

    /** The regular season's last week when a league has no playoffs. */
    private static final int LAST_REGULAR_WEEK = 18;

    /** How Sleeper writes a run of wins or losses: "3W", "2L". Not in its docs; the community's clients read it. */
    private static final Pattern STREAK = Pattern.compile("(\\d{1,3})([WL])");

    private final LeagueHttp http;
    private final LeagueLimits limits;
    private final SleeperScoringMapper scoring;
    private final String baseUrl;

    public SleeperLeagueProvider(LeagueHttp http, LeagueLimits limits, SleeperScoringMapper scoring,
            LeagueProperties props) {
        this.http = http;
        this.limits = limits;
        this.scoring = scoring;
        this.baseUrl = props.sleeperBaseUrl();
    }

    @Override
    public String platform() {
        return PLATFORM;
    }

    @Override
    public String label() {
        return "Sleeper";
    }

    /** The season is the league's own: a Sleeper league id belongs to one season. */
    @Override
    public Reading read(String leagueId, int season) {
        Fetched fetched = read(leagueId);
        LeagueSnapshot snapshot = fetched.snapshot();
        Set<Integer> playoffs = fetched.rounds() == null ? Set.of() : fetched.rounds().weeks();
        return new Reading(snapshot, stored -> {
            Map<Integer, List<Pairing>> regular = schedule(leagueId, snapshot.remainingWeeks().stream()
                    .filter(week -> !stored.contains(week)).toList());
            return fetched.rounds() == null ? new Schedule(regular, Map.of())
                    : playoffs(leagueId, fetched.rounds(), regular);
        }, playoffs);
    }

    /** @param rounds null until the league's playoffs have begun: before that Sleeper's bracket is a forecast */
    private record Fetched(LeagueSnapshot snapshot, Rounds rounds) {}

    @Override
    public Account account(String username) {
        require(USERNAME, username, "username");
        JsonNode user = get("/v1/user/" + username);
        String id = text(user, "user_id");
        if (id == null) {
            throw new LeagueNotFoundException("No Sleeper user is named " + username + ".");
        }
        return new Account(id, firstNonBlank(text(user, "display_name"), username));
    }

    @Override
    public List<LeagueSummary> leagues(Account account, int season) {
        JsonNode leagues = get("/v1/user/%s/leagues/nfl/%d"
                .formatted(require(LEAGUE_ID, account.externalUserId(), "user id"), season));
        List<LeagueSummary> result = new ArrayList<>();
        for (JsonNode league : array(leagues, "leagues")) {
            String id = text(league, "league_id");
            if (id != null && LEAGUE_ID.matcher(id).matches()) {
                result.add(new LeagueSummary(id, firstNonBlank(text(league, "name"), "Sleeper league"),
                        season, numTeams(league)));
            }
        }
        return result;
    }

    LeagueSnapshot fetch(String leagueId) {
        return read(leagueId).snapshot();
    }

    private Fetched read(String leagueId) {
        require(LEAGUE_ID, leagueId, "league id");
        JsonNode league = get("/v1/league/" + leagueId);
        if (league.isNull() || !"nfl".equals(text(league, "sport"))) {
            throw new LeagueNotFoundException("No Sleeper NFL league has id " + leagueId + ".");
        }
        JsonNode users = get("/v1/league/" + leagueId + "/users");
        JsonNode rosters = get("/v1/league/" + leagueId + "/rosters");
        JsonNode state = get("/v1/state/nfl");

        JsonNode settings = league.path("settings");
        int season = integer(text(league, "season"), "season");

        Map<RosterSlot, Integer> slots = new EnumMap<>(RosterSlot.class);
        Map<String, Integer> unmodeledSlots = new TreeMap<>();
        List<String> starting = new ArrayList<>();
        for (JsonNode position : array(league.path("roster_positions"), "roster_positions")) {
            String name = position.asString("");
            RosterSlot slot = RosterSlot.fromSleeper(name).orElse(null);
            if (slot == null) {
                unmodeledSlots.merge(name, 1, Integer::sum);
            } else {
                slots.merge(slot, 1, Integer::sum);
            }
            if (slot != RosterSlot.BENCH) {
                // Sleeper's starters[] follows roster_positions with the bench left out.
                starting.add(slot == null ? "UNMODELED" : slot.name());
            }
        }
        int reserve = settings.path("reserve_slots").asInt(0);
        if (reserve > 0) {
            slots.put(RosterSlot.IR, reserve);
        }

        Map<String, JsonNode> usersById = new HashMap<>();
        for (JsonNode user : array(users, "users")) {
            String id = text(user, "user_id");
            if (id != null) {
                usersById.put(id, user);
            }
        }

        List<Team> teams = new ArrayList<>();
        Map<String, RosterEntry> roster = new LinkedHashMap<>();
        for (JsonNode team : array(rosters, "rosters")) {
            String teamId = text(team, "roster_id");
            if (teamId == null) {
                throw new LeagueDataException("A Sleeper roster has no roster_id.");
            }
            Set<String> owners = new HashSet<>();
            String owner = text(team, "owner_id");
            if (owner != null) {
                owners.add(owner);
            }
            for (JsonNode coOwner : team.path("co_owners")) {
                owners.add(coOwner.asString(""));
            }
            JsonNode user = owner == null ? null : usersById.get(owner);
            String manager = user == null ? null : text(user, "display_name");
            String name = firstNonBlank(user == null ? null : text(user.path("metadata"), "team_name"),
                    manager, "Team " + teamId);
            JsonNode record = team.path("settings");
            teams.add(new Team(teamId, truncate(name, 128), manager == null ? null : truncate(manager, 128),
                    owners, record.path("wins").asInt(0), record.path("losses").asInt(0),
                    record.path("ties").asInt(0), Totals.of(points(record, "fpts"), points(record, "fpts_against"),
                            streak(text(team.path("metadata"), "streak")))));

            // Precedence: a starter is a starter even though players[] lists him too.
            JsonNode starters = team.path("starters");
            for (int i = 0; i < starters.size(); i++) {
                String player = starters.get(i).asString("");
                if (!"0".equals(player) && !player.isBlank()) {
                    String slot = i < starting.size() ? starting.get(i) : "UNMODELED";
                    roster.putIfAbsent(player, new RosterEntry(teamId, player, slot));
                }
            }
            addAll(roster, teamId, team.path("reserve"), "IR");
            addAll(roster, teamId, team.path("taxi"), "TAXI");
            addAll(roster, teamId, team.path("players"), "BENCH");
        }

        Rounds rounds = Rounds.of(settings);
        LeagueSnapshot snapshot = new LeagueSnapshot(leagueId,
                truncate(firstNonBlank(text(league, "name"), "Sleeper league"), 128),
                season, numTeams(league), type(settings.path("type").asInt(-1)),
                scoring.map(league.path("scoring_settings")), slots, unmodeledSlots,
                optional(settings, "playoff_teams"), optional(settings, "playoff_week_start"),
                rounds == null ? Integer.valueOf(lastRegularWeek(settings)) : rounds.lastWeek(),
                optional(settings, "trade_deadline"), remainingWeeks(season, settings, state),
                teams, new ArrayList<>(roster.values()));
        return new Fetched(snapshot, rounds != null && week(season, state) >= rounds.start() ? rounds : null);
    }

    /** Whole points and hundredths, in two fields: 1617 and 78 is 1617.78. */
    private static Double points(JsonNode record, String field) {
        Integer whole = optional(record, field);
        return whole == null ? null : whole + record.path(field + "_decimal").asInt(0) / 100.0;
    }

    private static Integer streak(String said) {
        Matcher streak = STREAK.matcher(said == null ? "" : said);
        return !streak.matches() ? null
                : "W".equals(streak.group(2)) ? Integer.parseInt(streak.group(1)) : -Integer.parseInt(streak.group(1));
    }

    /**
     * When a league's playoff rounds are played.
     *
     * @param start the first week of the first one
     * @param total how many there are
     * @param type  {@code playoff_round_type}: 1 is a final of two weeks, 2 is two weeks for every round, and anything
     *              else is one week each. Not in Sleeper's docs; three community clients read it this way
     */
    private record Rounds(int start, int total, int type) {

        /** Null for a league without playoffs. */
        static Rounds of(JsonNode settings) {
            int start = settings.path("playoff_week_start").asInt(0);
            int total = PlayoffRounds.of(settings.path("playoff_teams").asInt(0));
            return start < 2 || start > LAST_REGULAR_WEEK || total == 0 ? null
                    : new Rounds(start, total, settings.path("playoff_round_type").asInt(0));
        }

        /** None past the NFL's own season. */
        List<Integer> weeks(int round) {
            int first = type == 2 ? start + 2 * (round - 1) : start + round - 1;
            int last = type == 2 || type == 1 && round == total ? first + 1 : first;
            return IntStream.rangeClosed(first, Math.min(last, LAST_REGULAR_WEEK)).boxed().toList();
        }

        Set<Integer> weeks() {
            return IntStream.rangeClosed(1, total).boxed().flatMap(round -> weeks(round).stream())
                    .collect(Collectors.toCollection(TreeSet::new));
        }

        int lastWeek() {
            return weeks().stream().max(Integer::compare).orElseThrow();
        }
    }

    /**
     * The regular season's games and the playoffs' so far, off Sleeper's two brackets. A round's teams are filled in as
     * the one before it ends, so a game with a side still open is left out.
     */
    private Schedule playoffs(String leagueId, Rounds rounds, Map<Integer, List<Pairing>> regular) {
        Map<Integer, List<Pairing>> games = new TreeMap<>(regular);
        List<BracketGame> winners = bracket(leagueId, "winners_bracket");
        Set<Integer> forTheTitle = forTheTitle(winners);
        winners.forEach(game -> game.addTo(games, rounds,
                forTheTitle.contains(game.id()) ? Bracket.TITLE : Bracket.CONSOLATION));
        bracket(leagueId, "losers_bracket").forEach(game -> game.addTo(games, rounds, Bracket.CONSOLATION));

        Map<Integer, Set<String>> byes = new TreeMap<>();
        for (BracketGame game : winners) {
            for (String team : game.teams()) {
                // In a later round without having played one: it rested until then.
                boolean first = winners.stream().noneMatch(other -> other.round() < game.round() && other.teams().contains(team));
                for (int round = 1; first && round < game.round(); round++) {
                    rounds.weeks(round).forEach(week -> byes.computeIfAbsent(week, w -> new TreeSet<>()).add(team));
                }
            }
        }
        return new Schedule(games, byes);
    }

    /**
     * One game of a bracket, as {@code docs.sleeper.com} describes it.
     *
     * @param id      {@code m}
     * @param teams   the ones known so far
     * @param from    the games its teams came out of as winners
     * @param fromLosing whether either side comes out of a game it lost
     * @param loser   {@code l}, once it has been played
     * @param place   {@code p}, the place it is for: 1 is the title. Null for a game that leads to another
     */
    private record BracketGame(int id, int round, List<String> teams, Set<Integer> from, boolean fromLosing,
            String loser, Integer place) {

        void addTo(Map<Integer, List<Pairing>> games, Rounds rounds, Bracket bracket) {
            if (teams.size() == 2 && !teams.get(0).equals(teams.get(1)) && round <= rounds.total()) {
                rounds.weeks(round).forEach(week -> {
                    List<Pairing> its = games.computeIfAbsent(week, w -> new ArrayList<>());
                    its.add(new Pairing(teams.get(0), teams.get(1), bracket));
                    its.add(new Pairing(teams.get(1), teams.get(0), bracket));
                });
            }
        }
    }

    private List<BracketGame> bracket(String leagueId, String which) {
        List<BracketGame> games = new ArrayList<>();
        for (JsonNode game : array(get("/v1/league/" + leagueId + "/" + which), which)) {
            Integer id = optional(game, "m");
            Integer round = optional(game, "r");
            if (id == null || round == null || round < 1) {
                continue;
            }
            List<String> teams = new ArrayList<>();
            Set<Integer> from = new TreeSet<>();
            boolean fromLosing = false;
            for (String side : List.of("t1", "t2")) {
                if (optional(game, side) != null) {
                    teams.add(String.valueOf(optional(game, side)));
                }
                JsonNode cameFrom = game.path(side + "_from");
                fromLosing |= cameFrom.hasNonNull("l");
                if (optional(cameFrom, "w") != null) {
                    from.add(optional(cameFrom, "w"));
                }
            }
            games.add(new BracketGame(id, round, teams, from, fromLosing,
                    optional(game, "l") == null ? null : String.valueOf(optional(game, "l")), optional(game, "p")));
        }
        return games;
    }

    /** The winners' bracket also has the games for third place, fifth place and so on: anybody who has lost is in those. */
    private static Set<Integer> forTheTitle(List<BracketGame> winners) {
        Set<Integer> title = new TreeSet<>();
        Set<String> lost = new HashSet<>();
        winners.stream().sorted(Comparator.comparingInt(BracketGame::round)).forEach(game -> {
            if (!game.fromLosing() && (game.place() == null || game.place() == 1)
                    && game.teams().stream().noneMatch(lost::contains) && title.containsAll(game.from())) {
                title.add(game.id());
                if (game.loser() != null) {
                    lost.add(game.loser());
                }
            }
        });
        return title;
    }

    /** The given weeks. One that Sleeper has not paired yet is absent from the result. */
    Map<Integer, List<Pairing>> schedule(String leagueId, Collection<Integer> weeks) {
        require(LEAGUE_ID, leagueId, "league id");
        Map<Integer, List<Pairing>> schedule = new TreeMap<>();
        for (int week : weeks) {
            Map<String, List<String>> byMatchup = new HashMap<>();
            for (JsonNode side : array(get("/v1/league/%s/matchups/%d".formatted(leagueId, week)), "matchups")) {
                String matchup = text(side, "matchup_id");
                String team = text(side, "roster_id");
                if (matchup != null && team != null) {
                    byMatchup.computeIfAbsent(matchup, ignored -> new ArrayList<>()).add(team);
                }
            }
            List<Pairing> pairings = new ArrayList<>();
            for (List<String> pair : byMatchup.values()) {
                // Two sides make a game. Anything else (a median or guillotine
                // format) is not a head-to-head pairing and is not invented into one.
                if (pair.size() == 2) {
                    pairings.add(new Pairing(pair.get(0), pair.get(1)));
                    pairings.add(new Pairing(pair.get(1), pair.get(0)));
                }
            }
            if (!pairings.isEmpty()) {
                schedule.put(week, pairings);
            }
        }
        return schedule;
    }

    /**
     * Regular-season weeks still to play: from the current week during the
     * season, all of them before it, none after it. Sleeper's
     * {@code playoff_week_start} ends the regular season; 0 means no playoffs.
     */
    static List<Integer> remainingWeeks(int season, JsonNode settings, JsonNode state) {
        int from = Math.max(Math.max(1, settings.path("start_week").asInt(1)), week(season, state));
        return IntStream.rangeClosed(from, lastRegularWeek(settings)).boxed().toList();
    }

    private static int lastRegularWeek(JsonNode settings) {
        int playoffs = settings.path("playoff_week_start").asInt(0);
        return playoffs > 1 ? Math.min(playoffs - 1, LAST_REGULAR_WEEK) : LAST_REGULAR_WEEK;
    }

    /** The week it is in that season: 0 before it, and one past the last after it. */
    private static int week(int season, JsonNode state) {
        int now = state.path("season").asInt(0);
        String phase = state.path("season_type").asString("");
        if (season < now || season == now && "post".equals(phase)) {
            return LAST_REGULAR_WEEK + 1;
        }
        return season == now && "regular".equals(phase) ? state.path("week").asInt(0) : 0;
    }

    /** {@code settings.type}: 0 is redraft (measured); 1 keeper and 2 dynasty are unverified. */
    private static LeagueType type(int code) {
        return switch (code) {
            case 0 -> LeagueType.REDRAFT;
            case 1 -> LeagueType.KEEPER;
            case 2 -> LeagueType.DYNASTY;
            default -> LeagueType.UNKNOWN;
        };
    }

    private JsonNode get(String path) {
        limits.sleeperCall();
        return http.get(URI.create(baseUrl + path));
    }

    private static void addAll(Map<String, RosterEntry> roster, String teamId, JsonNode players, String slot) {
        for (JsonNode player : players) {
            String id = player.asString("");
            if (!id.isBlank() && !"0".equals(id)) {
                roster.putIfAbsent(id, new RosterEntry(teamId, id, slot));
            }
        }
    }

    private static int numTeams(JsonNode league) {
        int teams = league.path("settings").path("num_teams").asInt(0);
        return teams > 0 ? teams : league.path("total_rosters").asInt(0);
    }

    private static Integer optional(JsonNode settings, String key) {
        JsonNode value = settings.get(key);
        return value == null || !value.canConvertToInt() ? null : value.asInt();
    }

    private static Iterable<JsonNode> array(JsonNode node, String what) {
        if (node.isNull() || node.isMissingNode()) {
            return List.of();
        }
        if (!node.isArray()) {
            throw new LeagueDataException("Sleeper " + what + " is not a list.");
        }
        return node;
    }

    private static String text(JsonNode node, String key) {
        JsonNode value = node == null ? null : node.get(key);
        return value == null || value.asString("").isBlank() ? null : value.asString("").trim();
    }

    private static int integer(String value, String what) {
        try {
            return Integer.parseInt(value);
        } catch (NumberFormatException e) {
            throw new LeagueDataException("Sleeper " + what + " is not a number: " + value);
        }
    }

    private static String require(Pattern pattern, String value, String what) {
        if (value == null || !pattern.matcher(value).matches()) {
            throw new IllegalArgumentException("not a valid Sleeper " + what);
        }
        return value;
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value;
            }
        }
        return null;
    }

    private static String truncate(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
    }
}
