package com.fantasykai.leagues;

import static com.fantasykai.leagues.MadeUpLeague.BENCH;
import static com.fantasykai.leagues.MadeUpLeague.CONSOLATION;
import static com.fantasykai.leagues.MadeUpLeague.DST;
import static com.fantasykai.leagues.MadeUpLeague.FLEX;
import static com.fantasykai.leagues.MadeUpLeague.IR;
import static com.fantasykai.leagues.MadeUpLeague.K;
import static com.fantasykai.leagues.MadeUpLeague.QB;
import static com.fantasykai.leagues.MadeUpLeague.RB;
import static com.fantasykai.leagues.MadeUpLeague.SUPERFLEX;
import static com.fantasykai.leagues.MadeUpLeague.TE;
import static com.fantasykai.leagues.MadeUpLeague.TITLE;
import static com.fantasykai.leagues.MadeUpLeague.WR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.auth.JwtService;
import com.fantasykai.injuries.InjuryCallJob;
import com.fantasykai.projections.ProjectionJob;
import com.fantasykai.streamers.StreamerRows;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * The four pages of a league, end to end, at every stage of its season: everything here goes in as a member's file does
 * and comes out as a page does. Week 16 of 2030, with eight teams in the NFL and four in the league.
 */
@Testcontainers
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "fantasykai.projections.target-cache-seconds=0")
class LeaguePagesTests {

    static final int SEASON = 2030;
    private static final int WEEK = 16;
    private static final Instant SUNDAY = Instant.parse("2030-09-08T18:00:00Z").plus(Duration.ofDays(7 * (WEEK - 1)));
    /** Nothing has kicked off this week. */
    private static final Instant WEDNESDAY = SUNDAY.minus(Duration.ofDays(4));
    /** One game is over, two are on, and one starts later. */
    private static final Instant DURING = SUNDAY.plus(Duration.ofHours(2));

    /** Set back to {@link #WEDNESDAY} before every test. */
    private static Instant now = WEDNESDAY;

    @TestConfiguration
    static class MovingClock {
        @Bean
        @Primary
        Clock movingClock() {
            return new Clock() {
                @Override
                public ZoneId getZone() {
                    return ZoneOffset.UTC;
                }

                @Override
                public Clock withZone(ZoneId zone) {
                    return Clock.fixed(now, zone);
                }

                @Override
                public Instant instant() {
                    return now;
                }
            };
        }
    }

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

    private static final AtomicInteger LEAGUES = new AtomicInteger(7000);
    private static final AtomicInteger MEMBERS = new AtomicInteger();

    /** Ours by abbreviation, in schedule order: the first four pairs play each other in week 16. */
    private static final Map<String, Integer> TEAMS = new LinkedHashMap<>();
    /** ESPN's number for each, which its defense's id is made of. */
    private static final Map<String, Integer> ESPN = Map.of("BUF", 2, "BAL", 33, "MIA", 15, "NYJ", 20, "DET", 8, "GB", 9,
            "KC", 12, "DEN", 7);

    /** @param espn ESPN's id for him; for a defense, below zero */
    private record Man(long id, int espn, String name, String position, String team, double usual) {}

    /** Best first at each position. */
    private static final Map<String, List<Man>> MEN = new LinkedHashMap<>();

    @Autowired private TestRestTemplate rest;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private JwtService jwt;
    /** Null for nobody. */
    private Long member;

    // ---------------------------------------------------------------- the NFL

    /**
     * Everybody does the same every week, so his usual line is that line and every expected number here can be worked out
     * by hand. KC and DEN are off in week 17.
     */
    @BeforeAll
    static void theLeagueTheyPlayIn(@Autowired JdbcTemplate jdbc, @Autowired ProjectionJob projections,
            @Autowired InjuryCallJob injuries) {
        now = WEDNESDAY;
        List.of("BUF", "MIA", "DET", "KC", "DEN", "GB", "NYJ", "BAL").forEach(abbr -> TEAMS.put(abbr, jdbc.queryForObject(
                "INSERT INTO teams (abbr, name) VALUES (?, ?) RETURNING id", Integer.class, abbr, abbr)));
        List<String> teams = List.copyOf(TEAMS.keySet());

        Map<String, long[]> games = new HashMap<>();
        teams.forEach(team -> games.put(team, new long[19]));
        for (int week = 1; week <= 18; week++) {
            List<String> order = new ArrayList<>(teams.subList(1, 8));
            java.util.Collections.rotate(order, week - WEEK);
            order.addFirst(teams.getFirst());
            Instant sunday = SUNDAY.plus(Duration.ofDays(7L * (week - WEEK)));
            Instant[] kickoffs = {sunday.minus(Duration.ofHours(65)), sunday, sunday, sunday.plus(Duration.ofMinutes(205))};
            for (int i = 0; i < 4; i++) {
                String home = order.get(i);
                String away = order.get(7 - i);
                if (week == 17 && (Set.of("KC", "DEN").contains(home) || Set.of("KC", "DEN").contains(away))) {
                    // Both are off, so whoever they would have met play each other.
                    if ("KC".equals(home) || "KC".equals(away)) {
                        String one = "KC".equals(home) ? away : home;
                        String other = opponentOf("DEN", order);
                        if (!"DEN".equals(one)) {
                            game(jdbc, games, week, one, other, kickoffs[i]);
                        }
                    }
                    continue;
                }
                game(jdbc, games, week, home, away, kickoffs[i]);
            }
        }

        // Position, how many on each team, yards a game of the best, and how much fewer each one after him has.
        people(jdbc, "QB", 1, "pass_yd", 402, 13, 0.04);
        people(jdbc, "RB", 3, "rush_yd", 187, 6, 0.1);
        people(jdbc, "WR", 4, "rec_yd", 183, 5, 0.1);
        people(jdbc, "TE", 2, "rec_yd", 141, 7, 0.1);
        people(jdbc, "K", 1, null, 0, 0, 0);
        MEN.put("DST", teams.stream().map(team -> new Man(-TEAMS.get(team), -16_000 - ESPN.get(team), team + " D/ST", "DST",
                team, 0)).toList());
        List<Object[]> stats = new ArrayList<>();
        for (int week = 1; week < WEEK; week++) {
            for (Man man : skill()) {
                stats.add(line(man, games.get(man.team())[week], week, 1));
            }
        }
        jdbc.batchUpdate(STATS, stats);
        for (Man man : everybody()) {
            jdbc.update("INSERT INTO roster_week (season, week, player_id, team_id, status, ingested_at)"
                    + " VALUES (?, ?, ?, ?, 'ACT', now())", SEASON, WEEK, man.id(), TEAMS.get(man.team()));
        }
        // The second-best back and receiver nobody drafts below, and two more: out this week, and on injured reserve.
        jdbc.update("UPDATE roster_week SET status = 'RES' WHERE player_id = ?", man("WR", 9).id());
        jdbc.update("INSERT INTO injury_report (season, week, player_id, team_id, report_status, practice_status, ingested_at)"
                + " VALUES (?, ?, ?, ?, 'Out', 'Did Not Participate In Practice', now())", SEASON, WEEK, man("RB", 5).id(),
                TEAMS.get(man("RB", 5).team()));
        jdbc.update("INSERT INTO injury_report (season, week, player_id, team_id, report_status, practice_status, ingested_at)"
                + " VALUES (?, ?, ?, ?, 'Questionable', 'Limited Participation in Practice', now())", SEASON, WEEK,
                man("WR", 2).id(), TEAMS.get(man("WR", 2).team()));

        projections.run(SEASON);
        injuries.run(SEASON);
        StreamerRows streamers = new StreamerRows(SEASON);
        for (int week = WEEK; week <= 18; week++) {
            for (int i = 0; i < 8; i++) {
                String team = teams.get(i);
                if (games.get(team)[week] != 0) {
                    streamers.defense(week, TEAMS.get(team), games.get(team)[week], 14.0 + 2 * i);
                    streamers.kicker(week, man("K", i).id(), TEAMS.get(team), games.get(team)[week], 30.0 - 2 * i);
                }
            }
        }
        streamers.save(jdbc, WEDNESDAY);
        // Something about this week, so that no two of a player's three numbers are the same.
        for (Man man : List.of(man("WR", 0), man("RB", 2), man("WR", 18), man("TE", 6))) {
            jdbc.update("""
                    INSERT INTO player_week_signal (season, week, provider, player_id, signal, game_id, rates, multiplier,
                                                    team_points, recent_team_points, generated_at)
                    VALUES (?, ?, 'weighted-average-v1', ?, 'LINE', ?, 'week-signals-v2', 1.137, 27, 22, now())
                    """, SEASON, WEEK, man.id(), games.get(man.team())[WEEK]);
        }
        GAMES.putAll(games);
    }

    private static final Map<String, long[]> GAMES = new HashMap<>();

    private static String opponentOf(String team, List<String> order) {
        return order.get(7 - order.indexOf(team));
    }

    private static void game(JdbcTemplate jdbc, Map<String, long[]> games, int week, String home, String away, Instant at) {
        boolean played = week < WEEK;
        long id = jdbc.queryForObject("""
                INSERT INTO games (nflverse_game_id, season, week, season_type, home_team_id, away_team_id, kickoff_at,
                                   home_score, away_score)
                VALUES (?, ?, ?, 'REG', ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, "%d_%02d_%s_%s".formatted(SEASON, week, away, home), SEASON, week, TEAMS.get(home),
                TEAMS.get(away), at.atOffset(ZoneOffset.UTC), played ? 21 : null, played ? 17 : null);
        games.get(home)[week] = id;
        games.get(away)[week] = id;
    }

    private static void people(JdbcTemplate jdbc, String position, int aTeam, String stat, int most, int less, double each) {
        List<String> teams = List.copyOf(TEAMS.keySet());
        List<Man> men = new ArrayList<>();
        for (int i = 0; i < 8 * aTeam; i++) {
            int espn = 1000 * (1 + List.of("QB", "RB", "WR", "TE", "K").indexOf(position)) + i;
            String name = "Made-Up " + position + " " + (i + 1);
            long id = jdbc.queryForObject("""
                    INSERT INTO players (gsis_id, full_name, position, team_id, external_ids)
                    VALUES (?, ?, ?, ?, jsonb_build_object('espn', ?::text)) RETURNING id
                    """, Long.class, "00-" + espn, name, position, TEAMS.get(teams.get(i % 8)), String.valueOf(espn));
            men.add(new Man(id, espn, name, position, teams.get(i % 8), stat == null ? 0 : (most - less * i) * each));
        }
        MEN.put(position, men);
    }

    private static Man man(String position, int place) {
        return MEN.get(position).get(place);
    }

    private static List<Man> skill() {
        return List.of("QB", "RB", "WR", "TE").stream().flatMap(position -> MEN.get(position).stream()).toList();
    }

    private static List<Man> everybody() {
        return MEN.values().stream().flatMap(List::stream).filter(man -> man.espn() > 0).toList();
    }

    private static final String STATS = """
            INSERT INTO player_game_stats (player_id, game_id, season, week, team_id, pass_yd, rush_yd, rec_yd)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """;

    /** @param times his usual yards */
    private static Object[] line(Man man, long game, int week, double times) {
        long yards = Math.round(times * man.usual() / ("QB".equals(man.position()) ? 0.04 : 0.1));
        return new Object[] {man.id(), game, SEASON, week, TEAMS.get(man.team()), "QB".equals(man.position()) ? yards : 0,
            "RB".equals(man.position()) ? yards : 0, Set.of("WR", "TE").contains(man.position()) ? yards : 0};
    }

    // ---------------------------------------------------------------- the league

    /**
     * Four teams, drafted best first and set as well as they can be, but for team 1: it starts its fourth receiver and
     * not its second. The best tight end is on injured reserve there for no reason we know of. Nobody took the fourth back.
     */
    private static MadeUpLeague league(Map<Integer, Integer> slots) {
        MadeUpLeague league = new MadeUpLeague(LEAGUES.incrementAndGet()).slots(slots);
        Map<Integer, List<Man>> squads = new TreeMap<>();
        IntStream.rangeClosed(1, 4).forEach(team -> squads.put(team, new ArrayList<>()));
        boolean superflex = slots.containsKey(SUPERFLEX);
        draft(squads, "QB", superflex ? 2 : 1, 0);
        draft(squads, "RB", 4, 0);
        draft(squads, "WR", 4, 0);
        draft(squads, "TE", 1, 0);
        if (slots.containsKey(K)) {
            draft(squads, "K", 1, 2);
        }
        if (slots.containsKey(DST)) {
            draft(squads, "DST", 1, 2);
        }
        squads.forEach((team, squad) -> league.team(team, set(squad, slots)));
        Map<Integer, Integer> mine = league.team(1);
        List<Man> receivers = squads.get(1).stream().filter(man -> "WR".equals(man.position())).toList();
        int in = mine.get(receivers.get(1).espn());
        mine.put(receivers.get(1).espn(), mine.get(receivers.get(3).espn()));
        mine.put(receivers.get(3).espn(), in);
        return league;
    }

    private static MadeUpLeague league() {
        return league(MadeUpLeague.USUAL);
    }

    /** One each in turn, the first pick going round. The {@code skip} best are left for nobody. */
    private static void draft(Map<Integer, List<Man>> squads, String position, int each, int skip) {
        List<Man> pool = MEN.get(position).stream().filter(man -> !man.equals(FREE_BACK.get())).skip(skip).toList();
        for (int pick = 0; pick < 4 * each; pick++) {
            squads.get(1 + (pick + pick / 4) % 4).add(pool.get(pick));
        }
    }

    /** A back good enough to start for anybody, on no team in any league here. */
    private static final java.util.function.Supplier<Man> FREE_BACK = () -> man("RB", 3);

    private static Map<Integer, Integer> set(List<Man> squad, Map<Integer, Integer> slots) {
        Map<Integer, Integer> set = new LinkedHashMap<>();
        Map<Integer, Set<String>> takes = new LinkedHashMap<>();
        takes.put(QB, Set.of("QB"));
        takes.put(RB, Set.of("RB"));
        takes.put(WR, Set.of("WR"));
        takes.put(TE, Set.of("TE"));
        takes.put(K, Set.of("K"));
        takes.put(DST, Set.of("DST"));
        takes.put(FLEX, Set.of("RB", "WR", "TE"));
        takes.put(SUPERFLEX, Set.of("QB", "RB", "WR", "TE"));
        List<Man> left = new ArrayList<>(squad.stream().sorted(java.util.Comparator.comparingDouble(Man::usual).reversed()).toList());
        takes.forEach((slot, positions) -> {
            for (int i = 0; i < slots.getOrDefault(slot, 0); i++) {
                left.stream().filter(man -> positions.contains(man.position())).findFirst().ifPresent(man -> {
                    left.remove(man);
                    set.put(man.espn(), slot);
                });
            }
        });
        left.forEach(man -> set.put(man.espn(), BENCH));
        return set;
    }

    @BeforeEach
    void aMember() {
        now = WEDNESDAY;
        member = newMember();
    }

    @AfterEach
    void nothingOfThisWeekIsLeft() {
        jdbc.update("DELETE FROM kicker_game_stats WHERE game_id IN (SELECT id FROM games WHERE season = ? AND week >= ?)", SEASON, WEEK);
        jdbc.update("DELETE FROM defense_game_stats WHERE game_id IN (SELECT id FROM games WHERE season = ? AND week >= ?)", SEASON, WEEK);
        jdbc.update("DELETE FROM player_game_stats WHERE season = ? AND week >= ?", SEASON, WEEK);
        jdbc.update("UPDATE games SET home_score = NULL, away_score = NULL WHERE season = ? AND week >= ?", SEASON, WEEK);
    }

    private long save(MadeUpLeague league) {
        ResponseEntity<JsonNode> saved = exchange("/api/v1/leagues/espn/file", HttpMethod.POST, member, league.file("1"));
        assertThat(saved.getStatusCode().is2xxSuccessful()).as("%s", saved.getBody()).isTrue();
        return saved.getBody().path("id").asLong();
    }

    private JsonNode page(long league, String page) {
        ResponseEntity<JsonNode> answer = exchange("/api/v1/leagues/" + league + (page.isEmpty() ? "" : "/" + page),
                HttpMethod.GET, member, null);
        assertThat(answer.getStatusCode()).as("%s: %s", page, answer.getBody()).isEqualTo(HttpStatus.OK);
        return answer.getBody();
    }

    private static List<JsonNode> list(JsonNode array) {
        return array.valueStream().toList();
    }

    private static JsonNode mine(JsonNode table) {
        return list(table.path("teams")).stream().filter(team -> team.path("mine").asBoolean(false)).findFirst().orElseThrow();
    }

    private static double sum(Collection<JsonNode> rows, String field) {
        return rows.stream().mapToDouble(row -> row.path(field).asDouble(0)).sum();
    }

    /** Every {@code PlayerLine} on a page, wherever it is. */
    private static List<JsonNode> lines(JsonNode page) {
        List<JsonNode> lines = new ArrayList<>();
        if (page.has("thisWeek")) {
            lines.add(page);
        }
        page.forEach(child -> lines.addAll(lines(child)));
        return lines;
    }

    // ---------------------------------------------------------------- one set of numbers

    /** The leagues of every test below that is being played this week, by what is odd about each. */
    private static Map<String, MadeUpLeague> everyStage() {
        Map<String, MadeUpLeague> stages = new LinkedHashMap<>();
        stages.put("regular season", league());
        stages.put("playoffs", league().season(15, 4).game(16, 1, 4, TITLE).game(16, 2, 3, TITLE));
        stages.put("bye", league().season(15, 3).game(16, 1, null, TITLE).game(16, 2, 3, TITLE));
        stages.put("two-week round", league().season(15, 2).twoWeeks(16).game(16, 1, 2, TITLE).game(16, 3, 4, CONSOLATION));
        stages.put("knocked out", league().season(15, 2).game(16, 2, 3, TITLE));
        Map<Integer, Integer> superflex = new HashMap<>(MadeUpLeague.USUAL);
        superflex.put(SUPERFLEX, 1);
        stages.put("superflex", league(superflex));
        Map<Integer, Integer> noKicker = new HashMap<>(MadeUpLeague.USUAL);
        noKicker.remove(K);
        stages.put("no kicker", league(noKicker));
        return stages;
    }

    /** A player has three numbers. Each is the same on all four pages, and is the one Rankings and Injuries have. */
    @Test
    void aPlayersPointsAreTheSameEverywhere() {
        for (Instant at : List.of(WEDNESDAY, DURING)) {
            now = at;
            everyStage().forEach((stage, league) -> {
                long id = save(league);
                long profile = page(id, "").path("scoringProfileId").asLong();
                Map<Long, JsonNode> seen = new HashMap<>();
                for (String name : List.of("table", "matchup", "roster", "waivers")) {
                    List<JsonNode> lines = lines(page(id, name));
                    assertThat(lines).as("%s, %s", stage, name).isNotEmpty();
                    for (JsonNode line : lines) {
                        JsonNode before = seen.putIfAbsent(line.path("id").asLong(), line);
                        assertThat(line).as("%s: %s on %s", stage, line.path("name"), name)
                                .isEqualTo(before == null ? line : before);
                    }
                }
                assertThat(seen).as("%s: everybody drafted, and free players at every position", stage).hasSizeGreaterThan(70);

                Map<Long, Double> board = new HashMap<>();
                list(get("/api/v1/projections?profileId=" + profile).path("page").path("content")).forEach(row ->
                        board.put(row.path("playerId").asLong(), row.path("points").asDouble()));
                assertThat(board).hasSizeGreaterThan(70);
                JsonNode streamers = get("/api/v1/streamers?season=" + SEASON + "&leagueId=" + id);
                List.of("kickers", "defenses").forEach(side -> list(streamers.path(side)).forEach(row -> board.put(
                        "kickers".equals(side) ? row.path("playerId").asLong() : -TEAMS.get(row.path("team").asString()).longValue(),
                        row.path("points").asDouble())));
                seen.forEach((who, line) -> assertThat(line.path("thisWeek").asDouble())
                        .as("%s: %s on Rankings", stage, line.path("name")).isEqualTo(board.getOrDefault(who, 0.0)));

                List<JsonNode> hurt = list(get("/api/v1/injuries?profileId=" + profile).path("players"));
                assertThat(hurt).isNotEmpty();
                hurt.forEach(row -> assertThat(seen.get(row.path("player").path("id").asLong()).path("usual").asDouble())
                        .as("%s: %s on Injuries", stage, row.path("player")).isEqualTo(row.path("ifHePlays").path("usual").asDouble()));
            });
        }
    }

    /** Two decimals each, so a sum of n of them can be n halves of a hundredth out. */
    private static void adds(String what, double total, Collection<JsonNode> rows, String field) {
        assertThat(sum(rows, field)).as(what).isCloseTo(total, within(0.005 * (rows.size() + 1) + 1e-9));
    }

    @Test
    void everyTotalIsTheSumOfItsLineup() {
        for (Instant at : List.of(WEDNESDAY, DURING)) {
            now = at;
            if (at.equals(DURING)) {
                thursdayIsIn();
            }
            everyStage().forEach((stage, league) -> {
                long id = save(league);
                JsonNode table = page(id, "table");
                for (JsonNode team : table.path("teams")) {
                    adds(stage + ", " + team.path("name"), team.path("points").asDouble() - team.path("others").asDouble(0),
                            list(team.path("parts")), "points");
                }
                JsonNode matchup = page(id, "matchup");
                for (String side : List.of("mine", "theirs")) {
                    if (!matchup.path(side).isNull()) {
                        adds(stage + ", matchup, " + side, matchup.path(side).path("total").asDouble(),
                                list(matchup.path("rows")).stream().filter(row -> row.path("counted").asBoolean())
                                        .map(row -> row.path(side)).toList(), "points");
                        adds(stage + ", what is scored, " + side, matchup.path(side).path("scored").asDouble(),
                                list(matchup.path("rows")).stream().map(row -> row.path(side))
                                        .filter(starter -> starter.path("scored").asBoolean(false)).toList(), "points");
                    }
                }
                JsonNode roster = page(id, "roster");
                adds(stage + ", roster", roster.path("total").asDouble(), list(roster.path("lineup")), "points");
                assertThat(roster.path("total")).as("%s: the same lineup as the matchup's", stage)
                        .isEqualTo(matchup.path("mine").path("total"));
                assertThat(roster.path("total").asDouble()).as("%s: no worse than the one set", stage)
                        .isGreaterThanOrEqualTo(roster.path("setTotal").asDouble());

                JsonNode waivers = page(id, "waivers");
                adds(stage + ", waivers", waivers.path("total").asDouble(), list(waivers.path("lineup")), "points");
                assertThat(slots(waivers)).as("%s: a normal lineup, one man to a spot", stage).isEqualTo(slots(roster));
                assertThat(lines(waivers.path("lineup"))).as(stage).doesNotHaveDuplicates();
                boolean off = "BYE".equals(waivers.path("stage").path("mine").asString()) || list(roster.path("lineup")).stream()
                        .allMatch(row -> row.path("player").path("started").asBoolean(false));
                int last = ints(waivers.path("stage").path("weeks")).getLast();
                assertThat(waivers.path("week").asInt()).as("%s: a week it can do nothing about is not shown, unless it is the last", stage)
                        .isEqualTo(off ? Math.min(17, last) : 16);
                if (waivers.path("week").asInt() == 16) {
                    assertThat(waivers.path("total")).as("%s: Roster's lineup, and its points", stage).isEqualTo(roster.path("total"));
                }
                for (JsonNode pick : waivers.path("best")) {
                    JsonNode tried = page(id, "waivers?try=" + pick.path("player").path("id").asLong() + ":"
                            + pick.path("drop").path("id").asLong());
                    adds(stage + ", with a move", tried.path("total").asDouble(), list(tried.path("lineup")), "points");
                    assertThat(slots(tried)).as(stage).isEqualTo(slots(roster));
                    assertThat(tried.path("week")).as("%s: the week it named", stage).isEqualTo(pick.path("week"));
                    assertThat(tried.path("total")).as("%s: what it says it makes", stage).isEqualTo(pick.path("points").path("after"));
                    assertThat(tried.path("before")).isEqualTo(pick.path("points").path("before"));
                    assertThat(list(tried.path("lineup")).stream().filter(row -> row.path("added").asBoolean()).toList())
                            .as("%s: he is in it", stage).hasSize(1);
                }
            });
        }
    }

    private static List<String> slots(JsonNode page) {
        return list(page.path("lineup")).stream().map(row -> row.path("slot").asString()).toList();
    }

    // ---------------------------------------------------------------- pickups

    /** Made for real: the same league saved again with him on the team and the other man off it. */
    @Test
    void aPickupRaisesTheLineupByWhatItSays() {
        AtomicInteger made = new AtomicInteger();
        everyStage().forEach((stage, league) -> {
            JsonNode waivers = page(save(league), "waivers");
            for (JsonNode pick : waivers.path("best")) {
                MadeUpLeague after = everyStage().get(stage);
                assertThat(after.team(1).remove(espn(pick.path("drop")))).as(stage).isNotNull();
                after.team(1).put(espn(pick.path("player")), BENCH);

                JsonNode really = page(save(after), "waivers");
                assertThat(really.path("week")).as("%s: nobody has played", stage).isEqualTo(pick.path("week"));
                assertThat(really.path("total"))
                        .as("%s: %s for %s", stage, pick.path("player").path("name"), pick.path("drop").path("name"))
                        .isEqualTo(pick.path("points").path("after"));
                assertThat(pick.path("points").path("after").asDouble() - pick.path("points").path("before").asDouble())
                        .isGreaterThanOrEqualTo(Pickups.WORTH_DOING - 0.01);
                made.incrementAndGet();
            }
        });
        assertThat(made.get()).as("there were some to check").isGreaterThan(10);
    }

    /** Usually, his last three and his snaps: one man at each position, free and then on the team. */
    @Test
    void aFreePlayerHasTheNumbersHeWouldHaveOnTheTeam() {
        Man back = FREE_BACK.get();
        long lastWeek = GAMES.get(back.team())[WEEK - 1];
        String more = "UPDATE player_game_stats SET rush_yd = rush_yd + ? WHERE player_id = ? AND game_id = ?";
        jdbc.update(more, 90, back.id(), lastWeek);
        jdbc.update("""
                INSERT INTO player_week_signal (season, week, provider, player_id, signal, game_id, rates, multiplier,
                                                snap_share, typical_snap_share, generated_at)
                VALUES (?, ?, 'weighted-average-v1', ?, 'ROLE', ?, 'week-signals-v2', 1, 0.61, 0.7, now())
                """, SEASON, WEEK, back.id(), GAMES.get(back.team())[WEEK]);
        try {
            JsonNode waivers = page(save(league()), "waivers");
            List<JsonNode> free = new ArrayList<>(list(waivers.path("best")));
            free.addAll(list(waivers.path("free")));
            Map<String, JsonNode> one = new HashMap<>();
            free.forEach(line -> one.putIfAbsent(line.path("player").path("position").asString(), line));
            assertThat(one.keySet()).containsExactlyInAnyOrder("QB", "RB", "WR", "TE", "K", "DST");
            one.forEach((position, line) -> {
                MadeUpLeague after = league();
                after.team(1).put(espn(line.path("player")), BENCH);
                JsonNode his = lineOf(page(save(after), "roster"), line.path("player").path("id").asLong());
                for (String same : List.of("lastThree", "snapShare")) {
                    assertThat(line.path(same)).as("%s of a %s", same, position).isEqualTo(his.path(same));
                }
                assertThat(line.path("player").path("usual")).isEqualTo(his.path("player").path("usual"));
            });
            JsonNode his = one.get("RB");
            assertThat(his.path("player").path("id").asLong()).isEqualTo(back.id());
            assertThat(his.path("lastThree").asDouble()).as("90 yards more in one of them")
                    .isEqualTo(his.path("player").path("usual").asDouble() + 3, within(0.01));
            assertThat(his.path("snapShare").asDouble()).isEqualTo(0.61);
        } finally {
            jdbc.update(more, -90, back.id(), lastWeek);
            jdbc.update("DELETE FROM player_week_signal WHERE player_id = ? AND signal = 'ROLE'", back.id());
        }
    }

    private static JsonNode lineOf(JsonNode roster, long id) {
        return java.util.stream.Stream.of("lineup", "bench", "reserve").flatMap(rows -> list(roster.path(rows)).stream())
                .filter(line -> line.path("player").path("id").asLong() == id).findFirst().orElseThrow();
    }

    /** Against every free player and every man who can go: nothing better was left out, at any position. */
    @Test
    void theBestPickupIsTheBestThereIs() {
        long id = save(league());
        JsonNode waivers = page(id, "waivers");
        List<Long> team = list(mine(page(id, "table")).path("players")).stream().map(line -> line.path("id").asLong()).toList();
        List<JsonNode> free = new ArrayList<>(list(waivers.path("free")).stream().map(line -> line.path("player")).toList());
        list(waivers.path("best")).forEach(pick -> free.add(pick.path("player")));
        Map<String, Double> most = new HashMap<>();
        for (JsonNode player : free) {
            JsonNode tried = page(id, "waivers?try=" + player.path("id").asLong());
            // Whoever costs least over the season goes, so a week's number can't be had by dropping somebody better.
            assertThat(team).contains(tried.path("moves").get(0).path("drop").path("id").asLong());
            most.merge(player.path("position").asString(), tried.path("total").asDouble(), Math::max);
        }
        double before = waivers.path("total").asDouble();
        list(waivers.path("best")).forEach(pick -> assertThat(pick.path("week").asInt()).isEqualTo(16));
        assertThat(list(waivers.path("best")).stream().map(pick -> pick.path("points").path("after").asDouble()).toList())
                .isEqualTo(most.values().stream().filter(after -> after - before >= Pickups.WORTH_DOING - 0.005)
                        .sorted(java.util.Comparator.reverseOrder()).limit(3).toList());
        assertThat(list(waivers.path("best")).getFirst().path("player").path("id").asLong()).as("the back nobody took")
                .isEqualTo(FREE_BACK.get().id());
        assertThat(list(waivers.path("best")).stream().map(pick -> pick.path("player").path("position").asString()).toList())
                .as("one a position").doesNotHaveDuplicates();
    }

    /** Its flex is a back of KC's, so on Sunday afternoon it is the one spot that can still be changed. */
    private static MadeUpLeague withOneSpotOpen() {
        MadeUpLeague league = league();
        Map<Integer, Integer> mine = league.team(1);
        mine.replaceAll((espn, slot) -> slot == FLEX ? BENCH : slot);
        assertThat(mine.put(man("RB", 11).espn(), FLEX)).as("on the team, on the bench").isEqualTo(BENCH);
        return league;
    }

    /**
     * On Sunday afternoon only KC and DEN have still to play, and both are off in week 17. So one of theirs who can fill the
     * open flex counts today, one who can't counts in week 18, and everybody else counts next week.
     */
    @Test
    void aPickupIsForTheFirstWeekHeCanStillPlay() {
        long id = save(withOneSpotOpen());
        now = DURING;
        JsonNode waivers = page(id, "waivers");
        assertThat(waivers.path("week").asInt()).as("a spot is still open today").isEqualTo(16);
        List<JsonNode> free = new ArrayList<>(list(waivers.path("free")).stream().map(line -> line.path("player")).toList());
        list(waivers.path("best")).forEach(pick -> free.add(pick.path("player")));
        Set<Integer> weeks = new HashSet<>();
        Map<String, Double> most = new HashMap<>();
        for (JsonNode player : free) {
            JsonNode tried = page(id, "waivers?try=" + player.path("id").asLong());
            boolean late = Set.of("KC", "DEN").contains(player.path("team").asString());
            boolean flex = Set.of("RB", "WR", "TE").contains(player.path("position").asString());
            assertThat(tried.path("week").asInt()).as("%s", player).isEqualTo(!late ? 17 : flex ? 16 : 18);
            assertThat(slots(tried)).isEqualTo(slots(waivers));
            adds("" + player.path("name"), tried.path("total").asDouble(), list(tried.path("lineup")), "points");
            weeks.add(tried.path("week").asInt());
            most.merge(player.path("position").asString(), tried.path("total").asDouble() - tried.path("before").asDouble(), Math::max);
        }
        assertThat(weeks).as("all three kinds").containsExactlyInAnyOrder(16, 17, 18);

        List<Double> gains = list(waivers.path("best")).stream().map(pick ->
                pick.path("points").path("after").asDouble() - pick.path("points").path("before").asDouble()).toList();
        assertThat(gains).as("ranked by what each adds in its own week").isNotEmpty().isSortedAccordingTo(java.util.Comparator.reverseOrder());
        List<Double> expected = most.values().stream().filter(gain -> gain >= Pickups.WORTH_DOING - 0.005)
                .sorted(java.util.Comparator.reverseOrder()).limit(3).toList();
        assertThat(gains).hasSameSizeAs(expected);
        for (int i = 0; i < gains.size(); i++) {
            assertThat(gains.get(i)).isEqualTo(expected.get(i), within(0.011));
        }

        JsonNode move = list(page(id, "roster").path("next")).stream().filter(next -> "PICKUP".equals(next.path("kind").asString()))
                .findFirst().orElseThrow();
        for (String same : List.of("player", "week", "points")) {
            assertThat(move.path(same)).as("the one Waivers has first, with its %s", same).isEqualTo(waivers.path("best").get(0).path(same));
        }
    }

    /** In the longer list too: a man whose game has begun has next week's number, and it is the one trying him shows. */
    @Test
    void everybodyFreeHasTheFirstWeekHeCanStillPlay() {
        MadeUpLeague league = withOneSpotOpen();
        // The back who is out this week: his number this week is 0.
        league.team().values().forEach(team -> team.remove(man("RB", 5).espn()));
        long id = save(league);
        JsonNode before = page(id, "waivers");
        JsonNode hurt = Stream.concat(list(before.path("free")).stream(), list(before.path("best")).stream())
                .filter(line -> line.path("player").path("id").asLong() == man("RB", 5).id()).findFirst().orElseThrow();
        assertThat(hurt.path("week").asInt()).as("before the first kickoff").isEqualTo(17);
        assertThat(hurt.path("player").path("thisWeek").asDouble()).isZero();
        assertThat(ints(before.path("free"), "week")).contains(16).doesNotContain(18);
        now = DURING;
        Set<Integer> weeks = new HashSet<>();
        int begun = 0;
        int inLineup = 0;
        for (JsonNode free : page(id, "waivers").path("free")) {
            JsonNode player = free.path("player");
            JsonNode tried = page(id, "waivers?try=" + player.path("id").asLong());
            assertThat(free.path("week")).as("%s", player).isEqualTo(tried.path("week"));
            for (JsonNode row : tried.path("lineup")) {
                if (row.path("added").asBoolean()) {
                    assertThat(free.path("points")).as("%s", player).isEqualTo(row.path("points"));
                    inLineup++;
                }
            }
            weeks.add(free.path("week").asInt());
            if (free.path("week").asInt() == 16) {
                assertThat(free.path("points")).as("%s: the number Rankings has", player).isEqualTo(player.path("thisWeek"));
            }
            if (player.path("started").asBoolean()) {
                begun++;
                assertThat(free.path("week").asInt()).as("%s", player).isGreaterThan(16);
            }
            assertThat(free.path("points").asDouble()).isGreaterThan(0);
        }
        assertThat(begun).as("whose game had begun").isGreaterThan(5);
        assertThat(weeks).containsExactlyInAnyOrder(16, 17, 18);
        assertThat(inLineup).as("some of them make the lineup").isPositive();
    }

    /** The league's last week: once a man's game has begun there is no week left, and nobody like that is ahead of one who has. */
    @Test
    void aFreePlayerWithNoWeekLeftSaysSo() {
        long id = save(withOneSpotOpen().season(14, 4).game(15, 1, 4, TITLE).game(15, 2, 3, TITLE).game(16, 1, 2, TITLE));
        assertThat(page(id, "waivers").path("stage").path("lastWeek").asInt()).isEqualTo(16);
        now = DURING;
        Map<String, List<Boolean>> left = new HashMap<>();
        for (JsonNode free : page(id, "waivers").path("free")) {
            boolean none = free.path("week").isNull();
            assertThat(none).as("%s", free).isEqualTo(free.path("points").isNull());
            assertThat(none).as("%s", free).isEqualTo(free.path("player").path("started").asBoolean()
                    || !Set.of("RB", "WR", "TE").contains(free.path("player").path("position").asString()));
            left.computeIfAbsent(free.path("player").path("position").asString(), at -> new ArrayList<>()).add(none);
        }
        assertThat(left.get("RB")).contains(true, false);
        left.values().forEach(none -> assertThat(none).isSorted());
    }

    /** Every starter has kicked off, or the week's last game has: the lineup shown is next week's. */
    @Test
    void theLineupIsForTheFirstWeekThatCanStillBeChanged() {
        long id = save(league());
        long open = save(withOneSpotOpen());
        MadeUpLeague short1 = league();
        short1.team(1).values().removeIf(slot -> slot == FLEX);
        long empty = save(short1);
        assertThat(List.of(id, open, empty)).allSatisfy(league -> assertThat(page(league, "waivers").path("week").asInt()).isEqualTo(16));

        now = DURING;
        assertThat(page(id, "waivers").path("week").asInt()).as("nobody in it can be moved").isEqualTo(17);
        assertThat(page(open, "waivers").path("week").asInt()).isEqualTo(16);
        assertThat(page(empty, "waivers").path("week").asInt()).as("an empty spot can be filled").isEqualTo(16);

        now = SUNDAY.plus(Duration.ofHours(5));
        for (long league : List.of(id, open, empty)) {
            JsonNode waivers = page(league, "waivers");
            assertThat(waivers.path("stage").path("week").asInt()).as("still being played").isEqualTo(16);
            assertThat(waivers.path("week").asInt()).as("the last game has begun").isEqualTo(17);
            waivers.path("best").forEach(pick -> assertThat(pick.path("week").asInt()).isGreaterThanOrEqualTo(17));
        }
    }

    /** Two moves for two different weeks: the lineup is for the later one, where both of them can be in it. */
    @Test
    void movesForDifferentWeeksAreShownInTheLaterOne() {
        long id = save(withOneSpotOpen());
        now = DURING;
        Map<Integer, Long> one = new HashMap<>();
        for (JsonNode line : page(id, "waivers").path("free")) {
            JsonNode player = line.path("player");
            one.putIfAbsent(page(id, "waivers?try=" + player.path("id").asLong()).path("week").asInt(), player.path("id").asLong());
        }
        assertThat(one).containsKeys(16, 17);
        for (String order : List.of("try=" + one.get(16) + "&try=" + one.get(17), "try=" + one.get(17) + "&try=" + one.get(16))) {
            JsonNode both = page(id, "waivers?" + order);
            assertThat(both.path("week").asInt()).as(order).isGreaterThanOrEqualTo(17);
            both.path("best").forEach(pick -> assertThat(pick.path("week").asInt()).isGreaterThanOrEqualTo(both.path("week").asInt()));
            for (JsonNode pick : both.path("best")) {
                JsonNode three = page(id, "waivers?" + "try=" + both.path("moves").get(0).path("add").path("id").asLong() + ":"
                        + both.path("moves").get(0).path("drop").path("id").asLong() + "&try="
                        + both.path("moves").get(1).path("add").path("id").asLong() + ":"
                        + both.path("moves").get(1).path("drop").path("id").asLong() + "&try="
                        + pick.path("player").path("id").asLong() + ":" + pick.path("drop").path("id").asLong());
                assertThat(three.path("total")).as("it moves the total by what it says").isEqualTo(pick.path("points").path("after"));
                assertThat(three.path("week")).isEqualTo(pick.path("week"));
            }
        }
    }

    @Test
    void nobodyOnATeamIsEverSuggested() {
        for (Instant at : List.of(WEDNESDAY, DURING)) {
            now = at;
            everyStage().forEach((stage, league) -> {
                long id = save(league);
                JsonNode table = page(id, "table");
                Set<Long> owned = new HashSet<>();
                table.path("teams").forEach(team -> team.path("players").forEach(line -> owned.add(line.path("id").asLong())));
                assertThat(owned).hasSizeGreaterThanOrEqualTo(40);

                Set<Long> offered = new HashSet<>();
                table.path("bestFree").forEach(line -> offered.add(line.path("id").asLong()));
                JsonNode waivers = page(id, "waivers");
                waivers.path("free").forEach(line -> offered.add(line.path("player").path("id").asLong()));
                waivers.path("best").forEach(pick -> offered.add(pick.path("player").path("id").asLong()));
                page(id, "roster").path("next").forEach(move -> {
                    if ("PICKUP".equals(move.path("kind").asString())) {
                        offered.add(move.path("player").path("id").asLong());
                    }
                });
                assertThat(offered).as(stage).hasSizeGreaterThan(20).doesNotContainAnyElementsOf(owned);
            });
        }
    }

    /** On the league's reserve list, or the NFL's: neither opens a spot somebody could start from. */
    @Test
    void nobodyOnInjuredReserveIsDroppedForAnOrdinarySpot() {
        MadeUpLeague league = league();
        // The worst man there is, whom anybody would drop, in the reserve spot; and one on the NFL's list, on the bench.
        league.team(1).put(man("TE", 15).espn(), IR);
        league.team(1).put(man("WR", 9).espn(), BENCH);
        league.team(2).remove(man("WR", 9).espn());
        league.team(3).remove(man("WR", 9).espn());
        league.team(4).remove(man("WR", 9).espn());
        long id = save(league);
        Set<Long> reserve = Set.of(man("TE", 15).id(), man("WR", 9).id());

        JsonNode waivers = page(id, "waivers");
        assertThat(waivers.path("best")).isNotEmpty();
        waivers.path("best").forEach(pick -> assertThat(reserve).doesNotContain(pick.path("drop").path("id").asLong()));
        for (JsonNode free : waivers.path("free")) {
            JsonNode tried = page(id, "waivers?try=" + free.path("player").path("id").asLong());
            assertThat(reserve).as("with nobody named").doesNotContain(tried.path("moves").get(0).path("drop").path("id").asLong());
        }
        assertThat(refused(id, "waivers?try=" + FREE_BACK.get().id() + ":" + man("TE", 15).id())).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    /** A roster spot we can match to nobody could be a free player we can't match either. */
    @Test
    void aFreePlayerWhoMightBeOnATeamIsNotSuggested() {
        long ghost = jdbc.queryForObject("""
                INSERT INTO players (gsis_id, full_name, position, team_id) VALUES ('00-ghost', 'Made-Up Ghost', 'RB', ?)
                RETURNING id""", Long.class, TEAMS.get("BUF"));
        jdbc.update("INSERT INTO roster_week (season, week, player_id, team_id, status, ingested_at)"
                + " VALUES (?, ?, ?, ?, 'ACT', now())", SEASON, WEEK, ghost, TEAMS.get("BUF"));
        Man like = new Man(ghost, 0, "Made-Up Ghost", "RB", "BUF", 18.0);
        for (int week = 1; week < WEEK; week++) {
            jdbc.update(STATS, line(like, GAMES.get("BUF")[week], week, 1));
        }
        try {
            assertThat(lines(page(save(league()), "waivers"))).extracting(line -> line.path("id").asLong())
                    .as("everybody in the league is known, so he is free").contains(ghost);

            MadeUpLeague unknown = league();
            unknown.team(3).put(999_999, BENCH);
            JsonNode waivers = page(save(unknown), "waivers");
            assertThat(lines(waivers)).extracting(line -> line.path("id").asLong()).doesNotContain(ghost)
                    .contains(FREE_BACK.get().id());
            assertThat(waivers.path("hidden").asInt()).isEqualTo(1);
        } finally {
            jdbc.update("DELETE FROM player_game_stats WHERE player_id = ?", ghost);
            jdbc.update("DELETE FROM roster_week WHERE player_id = ?", ghost);
            jdbc.update("DELETE FROM players WHERE id = ?", ghost);
        }
    }

    @Test
    void movesAddUpAndEachCanBeTakenBack() {
        long id = save(league());
        long back = FREE_BACK.get().id();
        JsonNode one = page(id, "waivers?try=" + back);
        long first = one.path("moves").get(0).path("drop").path("id").asLong();
        long kicker = man("K", 0).id();
        long hisOwn = list(mine(page(id, "table")).path("players")).stream()
                .filter(line -> "K".equals(line.path("position").asString())).findFirst().orElseThrow().path("id").asLong();

        JsonNode both = page(id, "waivers?try=" + back + ":" + first + "&try=" + kicker + ":" + hisOwn);

        assertThat(both.path("moves")).hasSize(2);
        assertThat(both.path("total").asDouble()).isGreaterThan(one.path("total").asDouble());
        assertThat(both.path("before")).isEqualTo(one.path("before"));
        assertThat(list(both.path("lineup")).stream().filter(line -> line.path("added").asBoolean())
                .map(line -> line.path("player").path("id").asLong()).toList()).containsExactlyInAnyOrder(back, kicker);
        assertThat(lines(both.path("free"))).extracting(line -> line.path("id").asLong()).doesNotContain(back, kicker);
        assertThat(page(id, "waivers?try=" + kicker + ":" + hisOwn).path("moves")).as("the other is left as it was")
                .hasSize(1).first().isEqualTo(both.path("moves").get(1));
        both.path("best").forEach(pick -> assertThat(pick.path("drop").path("id").asLong()).as("nobody just added").isNotIn(back, kicker));

        for (String bad : List.of("waivers?try=" + back + "&try=" + back, "waivers?try=" + hisOwn, "waivers?try=abc",
                "waivers?try=1:2:3", "waivers?try=" + back + ":" + kicker, "waivers?try=" + back + ":", "waivers?try=0",
                "waivers?try=" + back + ":" + first + "&try=" + kicker + ":" + first,
                "waivers?try=1'%3B DROP TABLE leagues%3B --", "waivers?" + "try=1&".repeat(11))) {
            assertThat(refused(id, bad)).as(bad).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        assertThat(page(id, "waivers").path("total")).as("nothing was changed").isEqualTo(one.path("before"));
    }

    // ---------------------------------------------------------------- the stages of a season

    @Test
    void inTheRegularSeason() {
        long id = save(league());
        JsonNode table = page(id, "table");

        assertThat(table.path("stage").path("phase").asString()).isEqualTo("PLAYING");
        assertThat(ints(table.path("stage").path("weeks"))).as("its final included").containsExactly(16, 17, 18);
        assertThat(table.path("stage").path("playoffs").asBoolean()).isFalse();
        assertThat(table.path("stage").path("notCounted")).isEmpty();
        assertThat(list(table.path("teams")).stream().map(team -> team.path("rank").asInt()).toList()).containsExactly(1, 2, 3, 4);
        List<Double> points = list(table.path("teams")).stream().map(team -> team.path("points").asDouble()).toList();
        assertThat(points).isSortedAccordingTo(java.util.Comparator.reverseOrder()).allMatch(total -> total > 80);
        for (String position : List.of("QB", "RB", "WR", "TE")) {
            assertThat(list(table.path("teams")).stream().map(team -> part(team, position).path("rank").asInt()).toList())
                    .as(position).containsExactlyInAnyOrder(1, 2, 3, 4);
        }
        assertThat(mine(table).path("pointsFor").asDouble()).as("ESPN's, as a fact").isEqualTo(1500.25);
        assertThat(mine(table).path("streak").asInt()).isEqualTo(1);
        assertThat(list(table.path("bestFree")).stream().map(line -> line.path("name").asString()).toList())
                .as("one quarterback at most, and two of anybody else").hasSize(6).contains(FREE_BACK.get().name())
                .filteredOn(name -> name.contains("QB")).hasSize(1);

        JsonNode matchup = page(id, "matchup");
        assertThat(matchup.path("doing").asString()).isEqualTo("PLAYING");
        assertThat(matchup.path("theirs").path("name").asString()).isEqualTo("Made-Up Team 2");
        assertThat(matchup.path("rows")).hasSize(9);
        assertThat(matchup.path("others")).hasSize(1);
        assertThat(matchup.path("otherWeek").isNull()).isTrue();
        assertThat(list(matchup.path("later")).stream().map(later -> later.path("week").asInt()).toList())
                .as("the playoffs are not drawn up").containsExactly(17);
    }

    /** Hand-computed: his back is 18.7 a game, this week moved 13.7% by the line, and his team plays all three weeks. */
    @Test
    void aWeekIsRankingsNumberAndTheRestAreHisUsual() {
        Man star = man("WR", 0);
        assertThat(star.usual()).isEqualTo(18.3, within(1e-9));
        JsonNode line = lines(page(save(league()), "table")).stream()
                .filter(player -> player.path("id").asLong() == star.id()).findFirst().orElseThrow();

        assertThat(line.path("usual").asDouble()).isEqualTo(18.3);
        assertThat(line.path("thisWeek").asDouble()).isEqualTo(20.81);
        assertThat(line.path("points").asDouble()).isEqualTo(19.14);
        assertThat(line.path("rank").asInt()).isEqualTo(1);
    }

    @Test
    void inThePlayoffs() {
        long id = save(everyStage().get("playoffs"));
        JsonNode stage = page(id, "table").path("stage");

        assertThat(ints(stage.path("weeks"))).as("four teams, two rounds").containsExactly(16, 17);
        assertThat(stage.path("playoffs").asBoolean()).isTrue();
        assertThat(stage.path("mine").asString()).isEqualTo("PLAYING");
        JsonNode matchup = page(id, "matchup");
        assertThat(matchup.path("theirs").path("externalTeamId").asString()).isEqualTo("4");
        assertThat(matchup.path("others").get(0).path("title").asBoolean()).isTrue();
        assertThat(matchup.path("mine").path("total").asDouble()).isGreaterThan(80);
    }

    @Test
    void onABye() {
        long id = save(everyStage().get("bye"));
        assertThat(page(id, "table").path("stage").path("mine").asString()).isEqualTo("BYE");
        JsonNode matchup = page(id, "matchup");
        assertThat(matchup.path("doing").asString()).isEqualTo("BYE");
        assertThat(matchup.path("theirs").isNull()).isTrue();
        assertThat(matchup.path("mine").path("total").asDouble()).isGreaterThan(80);
        assertThat(matchup.path("others")).hasSize(1);
        assertThat(list(page(id, "roster").path("next")).stream().map(move -> move.path("kind").asString()).toList())
                .as("its lineup does not count this week").containsExactly("PICKUP");
        JsonNode waivers = page(id, "waivers");
        assertThat(waivers.path("week").asInt()).as("the round it plays in").isEqualTo(17);
        assertThat(waivers.path("best")).isNotEmpty();
        waivers.path("best").forEach(pick -> assertThat(pick.path("week").asInt()).isEqualTo(17));
        assertThat(page(id, "roster").path("next").get(0).path("week").asInt()).isEqualTo(17);
    }

    @Test
    void inATwoWeekRound() {
        long id = save(everyStage().get("two-week round"));
        assertThat(ints(page(id, "table").path("stage").path("weeks"))).containsExactly(16, 17);
        JsonNode matchup = page(id, "matchup");
        assertThat(matchup.path("week").asInt()).isEqualTo(16);
        assertThat(matchup.path("otherWeek").asInt()).as("said, since the points are only this week's").isEqualTo(17);
        assertThat(matchup.path("others").get(0).path("title").asBoolean()).isFalse();
        assertThat(matchup.path("later").get(0).path("opponent").asString()).isEqualTo("Made-Up Team 2");
    }

    @Test
    void knockedOut() {
        long id = save(everyStage().get("knocked out"));
        JsonNode table = page(id, "table");
        assertThat(table.path("stage").path("mine").asString()).isEqualTo("OUT");
        assertThat(mine(table).path("points").asDouble()).as("it still has rankings").isGreaterThan(80);
        assertThat(mine(table).path("out").asBoolean()).isTrue();
        assertThat(list(table.path("teams")).stream().filter(team -> !team.path("out").asBoolean())
                .map(team -> team.path("externalTeamId").asString()).toList()).containsExactlyInAnyOrder("2", "3");
        JsonNode roster = page(id, "roster");
        assertThat(roster.path("lineup")).as("and a roster").hasSize(9);
        assertThat(roster.path("next")).isEmpty();
        assertThat(page(id, "matchup").path("theirs").isNull()).isTrue();

        // A game for nothing is still a game, and it says so.
        JsonNode consolation = page(save(league().season(15, 2).game(16, 2, 3, TITLE).game(16, 1, 4, CONSOLATION)), "matchup");
        assertThat(consolation.path("doing").asString()).isEqualTo("OUT");
        assertThat(consolation.path("consolation").asBoolean()).isTrue();
        assertThat(consolation.path("theirs").path("externalTeamId").asString()).isEqualTo("4");
    }

    /** Weeks 1 to 15 at the same line each: what the season's numbers were, and nothing about a week to come. */
    @Test
    void finished() {
        long id = save(league().season(13, 4).week(15).game(14, 1, 4, TITLE).game(14, 2, 3, TITLE).game(15, 1, 2, TITLE));
        JsonNode table = page(id, "table");
        assertThat(table.path("stage").path("phase").asString()).isEqualTo("FINISHED");
        assertThat(table.path("stage").path("lastWeek").asInt()).isEqualTo(15);
        JsonNode star = lines(table).stream().filter(player -> player.path("id").asLong() == man("WR", 0).id()).findFirst().orElseThrow();
        assertThat(star.path("points").asDouble()).isEqualTo(15 * 18.3, within(0.005));
        assertThat(star.path("usual").asDouble()).isEqualTo(18.3);
        assertThat(star.path("rank").asInt()).isEqualTo(1);
        assertThat(star.path("thisWeek").isNull()).as("no dash and no 0: there is no this week").isTrue();
        assertThat(table.path("bestFree")).isEmpty();
        for (JsonNode team : table.path("teams")) {
            adds("" + team.path("name"), team.path("points").asDouble() - team.path("others").asDouble(0),
                    list(team.path("parts")), "points");
            assertThat(team.path("points").asDouble()).isGreaterThan(1_000);
        }

        JsonNode rankings = get("/api/v1/rankings?season=" + SEASON + "&size=200&profileId=" + page(id, "").path("scoringProfileId").asLong());
        assertThat(list(rankings.path("content")).getFirst().path("points").asDouble())
                .as("Rankings has the same totals").isEqualTo(lines(table).stream()
                        .mapToDouble(line -> line.path("points").asDouble()).max().orElseThrow());

        JsonNode roster = page(id, "roster");
        adds("the season's best lineup", roster.path("total").asDouble(), list(roster.path("lineup")), "points");
        assertThat(roster.path("total")).isEqualTo(mine(table).path("points"));
        assertThat(roster.path("next")).isEmpty();
        assertThat(roster.path("lineup").get(0).path("lastThree").asDouble()).isEqualTo(roster.path("lineup").get(0)
                .path("player").path("usual").asDouble());

        JsonNode waivers = page(id, "waivers");
        assertThat(waivers.path("best")).isEmpty();
        assertThat(waivers.path("free")).isEmpty();

        // Read on the Wednesday after its final and before anybody played again, so these are the lineups it ended with.
        JsonNode matchup = page(id, "matchup");
        assertThat(matchup.path("week").asInt()).isEqualTo(15);
        adds("the final", matchup.path("mine").path("total").asDouble(),
                list(matchup.path("rows")).stream().map(row -> row.path("mine")).toList(), "points");
        assertThat(matchup.path("mine").path("total")).isEqualTo(matchup.path("mine").path("scored"));
        assertThat(matchup.path("mine").path("toPlay").asInt()).isZero();
    }

    /** We have the lineups of the day it was read. They are not the ones its last game was played with. */
    @Test
    void aFinishedLeaguesLastGameIsNotShownWithAnotherWeeksLineups() {
        now = SUNDAY.minus(Duration.ofDays(9));
        long id = save(league().season(13, 4).week(14).game(14, 1, 4, TITLE).game(14, 2, 3, TITLE));
        now = WEDNESDAY;

        JsonNode matchup = page(id, "matchup");

        assertThat(matchup.path("stage").path("phase").asString()).isEqualTo("FINISHED");
        assertThat(matchup.path("mine").isNull()).isTrue();
        assertThat(matchup.path("rows")).isEmpty();
    }

    /** Saved in the regular season and not since: we have none of the bracket, and must not say anybody is out. */
    @Test
    void aLeagueWhosePlayoffsWeHaveNotReadSaysSo() {
        now = SUNDAY.minus(Duration.ofDays(11));
        long id = save(league().season(15, 4).week(14));
        now = WEDNESDAY;

        assertThat(page(id, "table").path("stage").path("mine").asString()).isEqualTo("NOT_LOADED");
        assertThat(page(id, "table").path("teams").get(0).path("out").asBoolean()).isFalse();
        assertThat(page(id, "matchup").path("theirs").isNull()).isTrue();
        assertThat(page(id, "roster").path("next")).as("it may well be playing").isNotEmpty();
    }

    /** What every league imported before V20 is: no last week, and no bracket. */
    @Test
    void aLeagueSavedByTheVersionBeforeStillWorks() {
        long id = save(league().season(14, 4).game(15, 1, 4, TITLE).game(16, 1, 2, TITLE));
        jdbc.update("UPDATE leagues SET last_week = NULL WHERE id = ?", id);
        jdbc.update("DELETE FROM league_matchups WHERE league_id = ? AND week > 14", id);
        jdbc.update("UPDATE league_teams SET points_for = NULL, points_against = NULL, streak = NULL WHERE league_id = ?", id);

        JsonNode table = page(id, "table");
        assertThat(ints(table.path("stage").path("weeks"))).containsExactly(16, 17);
        assertThat(table.path("stage").path("mine").asString()).isEqualTo("NOT_LOADED");
        assertThat(mine(table).path("points").asDouble()).isGreaterThan(80);
        assertThat(mine(table).path("pointsFor").isNull()).isTrue();
        List.of("matchup", "roster", "waivers").forEach(page -> page(id, page));
    }

    @Test
    void levelRecordsArePlacedByPointsScored() {
        long id = save(league());
        jdbc.update("""
                UPDATE league_teams SET wins = 7, losses = 7,
                       points_for = CASE external_team_id WHEN '1' THEN 1400 WHEN '3' THEN 1500 WHEN '4' THEN 1450.5 END
                 WHERE league_id = ?
                """, id);
        assertThat(list(page(id, "").path("teams")).stream().map(team -> team.path("externalTeamId").asString()).toList())
                .as("and one whose points nobody said is last of them").containsExactly("3", "4", "1", "2");
    }

    @Test
    void aSuperflexStartsASecondQuarterback() {
        long id = save(everyStage().get("superflex"));
        JsonNode roster = page(id, "roster");
        assertThat(roster.path("lineup")).hasSize(10);
        JsonNode superflex = list(roster.path("lineup")).stream().filter(row -> "SUPERFLEX".equals(row.path("slot").asString()))
                .findFirst().orElseThrow();
        assertThat(superflex.path("label").asString()).isEqualTo("Superflex");
        assertThat(superflex.path("player").path("position").asString()).isEqualTo("QB");
        assertThat(part(mine(page(id, "table")), "QB").path("points").asDouble()).isGreaterThan(25);
    }

    @Test
    void aLeagueWithoutAKickerHasNoneOnAnyPage() {
        long id = save(everyStage().get("no kicker"));
        assertThat(page(id, "table").path("stage").path("notCounted")).as("not left out: it has none").isEmpty();
        for (String page : List.of("table", "matchup", "roster", "waivers")) {
            assertThat(lines(page(id, page))).as(page).extracting(line -> line.path("position").asString()).doesNotContain("K");
        }
        assertThat(texts(page(id, "waivers").path("positions"))).containsExactly("QB", "RB", "WR", "TE", "DST");
    }

    /** One team's only kicker lost his job. Counting the others' would rank that team low for what we don't know. */
    @Test
    void kickersCountOnlyWhenEveryTeamsCanBeProjected() {
        long cut = jdbc.queryForObject("""
                INSERT INTO players (gsis_id, full_name, position, external_ids)
                VALUES ('00-cut', 'Made-Up Cut Kicker', 'K', '{"espn": "5999"}') RETURNING id""", Long.class);
        try {
            MadeUpLeague league = league();
            league.team(4).keySet().removeIf(espn -> espn / 1000 == 5);
            league.team(4).put(5999, K);
            long id = save(league);
            JsonNode table = page(id, "table");

            assertThat(texts(table.path("stage").path("notCounted"))).containsExactly("K");
            long hisOwn = lines(mine(table)).stream().filter(line -> "K".equals(line.path("position").asString()))
                    .findFirst().orElseThrow().path("id").asLong();
            JsonNode roster = page(id, "roster");
            for (JsonNode lineup : List.of(roster, page(id, "waivers"))) {
                JsonNode kicker = spot(lineup.path("lineup"), "K");
                assertThat(kicker.path("player").path("id").asLong()).as("still in the lineup").isEqualTo(hisOwn);
                assertThat(kicker.path("counted").asBoolean()).isFalse();
                assertThat(kicker.path("points").asDouble()).as("with the number we do have").isGreaterThan(5);
                List<JsonNode> counted = list(lineup.path("lineup")).stream().filter(row -> row.path("counted").asBoolean()).toList();
                assertThat(counted).hasSize(8);
                adds("without the kicker", lineup.path("total").asDouble(), counted, "points");
            }
            assertThat(lines(roster.path("bench"))).extracting(line -> line.path("id").asLong()).doesNotContain(hisOwn);
            JsonNode matchup = page(id, "matchup");
            JsonNode kickers = spot(matchup.path("rows"), "K");
            assertThat(kickers.path("counted").asBoolean()).isFalse();
            assertThat(kickers.path("mine").path("player").path("id").asLong()).isEqualTo(hisOwn);
            assertThat(kickers.path("theirs").path("player").path("position").asString()).isEqualTo("K");
            assertThat(matchup.path("mine").path("total")).isEqualTo(roster.path("total"));

            // Two of them: the one the platform starts is shown, though the other is better.
            MadeUpLeague two = league();
            two.team(4).keySet().removeIf(espn -> espn / 1000 == 5);
            two.team(4).put(5999, K);
            two.team(1).put(man("K", 0).espn(), BENCH);
            JsonNode both = page(save(two), "roster");
            assertThat(spot(both.path("lineup"), "K").path("player").path("id").asLong()).isEqualTo(hisOwn);
            assertThat(lines(both.path("bench"))).extracting(line -> line.path("id").asLong()).contains(man("K", 0).id());

            // The other way round: the member's own is the one with no number, and one nobody could match.
            MadeUpLeague his = league();
            his.team(1).keySet().removeIf(espn -> espn / 1000 == 5);
            his.team(1).put(5999, K);
            JsonNode without = spot(page(save(his), "roster").path("lineup"), "K");
            assertThat(without.path("player").path("id").asLong()).isEqualTo(cut);
            assertThat(without.path("points").isNull()).as("no number is not 0").isTrue();
            his.team(1).remove(5999);
            his.team(1).put(999_998, K);
            long unmatched = save(his);
            for (JsonNode row : List.of(spot(page(unmatched, "roster").path("lineup"), "K"), spot(page(unmatched, "waivers").path("lineup"), "K"))) {
                assertThat(row.path("player").isNull()).isTrue();
                assertThat(row.path("unknown").asBoolean()).as("somebody is there").isTrue();
            }
            assertThat(spot(page(unmatched, "matchup").path("rows"), "K").path("mine").isNull()).isFalse();

            // The free ones are still somebody to pick up, with a week and a number, and once his own has played it is next week.
            for (Instant at : List.of(WEDNESDAY, DURING)) {
                now = at;
                List<JsonNode> free = list(page(id, "waivers").path("free")).stream()
                        .filter(line -> "K".equals(line.path("player").path("position").asString())).toList();
                assertThat(free).isNotEmpty().allSatisfy(line -> {
                    assertThat(line.path("week").asInt()).isGreaterThanOrEqualTo(at == DURING ? 17 : 16);
                    assertThat(line.path("points").asDouble()).isGreaterThan(5);
                });
            }
            now = WEDNESDAY;
            assertThat(mine(table).path("others").asDouble()).as("the defense still counts").isGreaterThan(0);
            JsonNode counted = page(save(league()), "table");
            assertThat(mine(counted).path("others").asDouble()).isGreaterThan(mine(table).path("others").asDouble() + 5);
        } finally {
            jdbc.update("DELETE FROM league_rosters WHERE player_id = ?", cut);
            jdbc.update("DELETE FROM players WHERE id = ?", cut);
        }
    }

    // ---------------------------------------------------------------- this week, and what to do next

    @Test
    void whatToDoNext() {
        MadeUpLeague league = league();
        // The back who is out this week starts for team 1, wherever he was.
        league.team().values().forEach(team -> team.remove(man("RB", 5).espn()));
        Integer worst = league.team(1).entrySet().stream().filter(spot -> spot.getKey() / 1000 == 2 && spot.getValue() == RB)
                .map(Map.Entry::getKey).max(Integer::compare).orElseThrow();
        league.team(1).put(worst, BENCH);
        league.team(1).put(man("RB", 5).espn(), RB);
        long id = save(league);

        JsonNode roster = page(id, "roster");
        List<JsonNode> next = list(roster.path("next"));

        assertThat(next.stream().map(move -> move.path("kind").asString()).toList()).hasSizeLessThanOrEqualTo(3)
                .startsWith("REPLACE", "START");
        assertThat(next.getFirst().path("player").path("id").asLong()).isEqualTo(man("RB", 5).id());
        assertThat(next.getFirst().path("player").path("away").asString()).isEqualTo("OUT");
        assertThat(next.getFirst().path("points").path("before")).as("from the lineup that is set").isEqualTo(roster.path("setTotal"));
        assertThat(next.get(1).path("points").path("before")).as("with the first one done")
                .isEqualTo(next.getFirst().path("points").path("after"));
        next.forEach(move -> {
            if (!move.path("points").isNull()) {
                assertThat(move.path("points").path("after").asDouble()).isGreaterThan(move.path("points").path("before").asDouble());
            }
        });
        assertThat(next.get(1).path("points").path("after")).as("two moves make the best lineup").isEqualTo(roster.path("total"));
        assertThat(List.of(next.get(1).path("player").path("name").asString(), next.get(1).path("other").path("name").asString()))
                .as("who to start, and who to sit").containsExactly("Made-Up WR 8", "Made-Up WR 14");
        assertThat(list(roster.path("lineup")).stream().filter(row -> "BENCHED".equals(row.path("differs").asString(""))).count())
                .isEqualTo(list(roster.path("bench")).stream().filter(row -> "STARTED".equals(row.path("differs").asString(""))).count())
                .isEqualTo(2);
    }

    /** Every spot is taken in the lineup that is set, so somebody sits for whoever starts, and he is named. */
    @Test
    void aFullLineupSaysWhoSits() {
        JsonNode roster = page(save(league()), "roster");
        List<JsonNode> starts = starts(roster);

        assertThat(starts.stream().map(LeaguePagesTests::over).toList()).containsExactly("Made-Up WR 8 over Made-Up WR 14");
        assertThat(starts.getFirst().path("points").path("after").asDouble() - starts.getFirst().path("points").path("before").asDouble())
                .isEqualTo(3.0, within(1e-9));
        assertThat(starts.getFirst().path("points").path("before")).isEqualTo(roster.path("setTotal"));
        assertThat(starts.getFirst().path("points").path("after")).isEqualTo(roster.path("total"));
    }

    /** Team 1's best back and two best receivers sit, and three who are worse start for them. */
    private static MadeUpLeague threeOnTheBench() {
        MadeUpLeague league = league();
        Map<Integer, Integer> mine = league.team(1);
        Map.of(man("RB", 0), BENCH, man("WR", 0), BENCH, man("WR", 7), BENCH, man("RB", 8), FLEX, man("RB", 11), RB, man("RB", 14), RB,
                man("WR", 10), WR, man("WR", 13), WR).forEach((man, slot) -> assertThat(mine.put(man.espn(), slot)).isNotNull());
        return league;
    }

    /** Three men on the bench who should start: each is there, the one who adds most first, and together they make the best lineup. */
    @Test
    void everySwapWorthMakingIsShown() {
        JsonNode roster = page(save(threeOnTheBench()), "roster");
        List<JsonNode> starts = starts(roster);

        assertThat(list(roster.path("next"))).isEqualTo(starts);
        assertThat(starts.stream().map(LeaguePagesTests::over).toList()).as("the receiver has a good week coming")
                .containsExactly("Made-Up WR 1 over Made-Up RB 15", "Made-Up RB 1 over Made-Up WR 14", "Made-Up WR 8 over Made-Up RB 12");
        assertThat(starts.getFirst().path("points").path("before")).isEqualTo(roster.path("setTotal"));
        assertThat(starts.getLast().path("points").path("after")).as("nothing is left to say").isEqualTo(roster.path("total"));
    }

    /** The same, and one who starts either way may miss his game. */
    @Test
    void aStarterWhoMayNotPlayKeepsAPlaceForHisBackup() {
        MadeUpLeague league = threeOnTheBench();
        league.team().values().forEach(team -> team.remove(man("WR", 2).espn()));
        league.team(1).put(man("WR", 2).espn(), league.team(1).remove(man("WR", 10).espn()));
        List<JsonNode> next = list(page(save(league), "roster").path("next"));

        assertThat(next.stream().map(move -> move.path("kind").asString()).toList()).containsExactly("START", "START", "BACKUP");
        assertThat(next.getLast().path("player").path("id").asLong()).isEqualTo(man("WR", 2).id());
        assertThat(next.getLast().path("odds").asDouble()).isBetween(0.01, 0.9);
        assertThat(next.getLast().path("other").path("name").asString()).as("he is still on the bench").isEqualTo("Made-Up WR 8");
    }

    /** A spot left empty on the platform, with a man on the bench who can fill it: he starts, and nobody sits. */
    @Test
    void anEmptySpotIsFilledFromTheBench() {
        MadeUpLeague league = league();
        Integer star = league.team(1).entrySet().stream().filter(spot -> spot.getKey() / 1000 == 2 && spot.getValue() == RB)
                .map(Map.Entry::getKey).min(Integer::compare).orElseThrow();
        league.team(1).put(star, BENCH);
        JsonNode roster = page(save(league), "roster");
        JsonNode move = roster.path("next").get(0);

        assertThat(move.path("kind").asString()).isEqualTo("START");
        assertThat(espn(move.path("player"))).isEqualTo(star);
        assertThat(move.path("other").isNull()).as("nobody sits for him").isTrue();
        assertThat(move.path("points").path("before")).isEqualTo(roster.path("setTotal"));
        assertThat(move.path("points").path("after").asDouble()).isGreaterThan(move.path("points").path("before").asDouble() + 5);
    }

    /** Once his game has begun nobody can move him, so nothing may say to. */
    @Test
    void aManWhoseGameHasBegunStaysWhereHeIs() {
        now = DURING;
        long id = save(league());
        JsonNode roster = page(id, "roster");
        Map<Integer, Integer> set = league().team(1);
        for (String part : List.of("lineup", "bench")) {
            for (JsonNode row : roster.path(part)) {
                if (row.path("player").path("started").asBoolean(false)) {
                    boolean starts = set.get(espn(row.path("player"))) != BENCH;
                    assertThat(part).as("%s", row.path("player").path("name")).isEqualTo(starts ? "lineup" : "bench");
                    assertThat(row.path("differs").isNull()).isTrue();
                }
            }
        }
        for (JsonNode move : roster.path("next")) {
            if (!"PICKUP".equals(move.path("kind").asString())) {
                for (String who : List.of("player", "other")) {
                    assertThat(move.path(who).path("started").asBoolean(false)).as("%s", move).isFalse();
                }
            }
        }
        JsonNode wednesday = roster;
        now = WEDNESDAY;
        assertThat(page(id, "roster").path("total").asDouble()).as("four days earlier there was more to choose from")
                .isGreaterThan(wednesday.path("total").asDouble());
    }

    @Test
    void pointsAreScoredOnceTheStatsAreIn() {
        now = DURING;
        MadeUpLeague league = league();
        long id = save(league);
        JsonNode before = page(id, "matchup");
        assertThat(before.path("mine").path("scored").asDouble()).isZero();
        assertThat(before.path("mine").path("toPlay").asInt() + before.path("mine").path("waiting").asInt()).isEqualTo(9);
        assertThat(before.path("mine").path("waiting").asInt()).as("under way, and no numbers yet").isPositive();

        thursdayIsIn();
        JsonNode after = page(id, "matchup");

        Set<String> played = Set.of("BUF", "BAL");
        int scored = 0;
        for (JsonNode row : after.path("rows")) {
            for (String side : List.of("mine", "theirs")) {
                JsonNode starter = row.path(side);
                JsonNode player = starter.path("player");
                boolean his = played.contains(player.path("team").asString());
                assertThat(starter.path("scored").asBoolean()).as("%s", player).isEqualTo(his);
                if (his && player.path("playerId").isNumber() && !"K".equals(player.path("position").asString())) {
                    assertThat(starter.path("points").asDouble()).as("twice his usual").isEqualTo(2 * player.path("usual").asDouble(), within(0.011));
                    scored++;
                }
            }
        }
        assertThat(scored).isPositive();
        assertThat(after.path("mine").path("toPlay")).isEqualTo(before.path("mine").path("toPlay"));
        assertThat(page(id, "table").path("teams")).as("the season's points a week do not move with one score")
                .isEqualTo(page(id, "table").path("teams"));
    }

    // ---------------------------------------------------------------- whose it is

    @Test
    void anotherMembersLeagueIsNotFoundOnAnyPage() {
        long id = save(league());
        long before = rows();
        Long mine = member;
        member = newMember();
        for (String page : List.of("table", "matchup", "roster", "waivers", "waivers?try=" + FREE_BACK.get().id())) {
            assertThat(refused(id, page)).as(page).isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(exchange("/api/v1/leagues/" + id + "/" + page, HttpMethod.GET, null, null).getStatusCode()).as(page)
                    .isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        member = mine;
        List.of("table", "matchup", "roster", "waivers").forEach(page -> page(id, page));
        assertThat(rows()).as("reading writes nothing").isEqualTo(before);
    }

    @Test
    void aMemberWithoutATeamGetsTheLeagueAndIsAskedForTheRest() {
        long id = save(league());
        jdbc.update("UPDATE leagues SET my_team_external_id = NULL WHERE id = ?", id);

        JsonNode table = page(id, "table");
        assertThat(table.path("teams")).hasSize(4);
        assertThat(table.path("bestFree")).isEmpty();
        assertThat(table.path("stage").path("mine").isNull()).isTrue();
        for (String page : List.of("matchup", "roster", "waivers")) {
            assertThat(refused(id, page)).as(page).isEqualTo(HttpStatus.CONFLICT);
        }
    }

    // ---------------------------------------------------------------- helpers

    /** Thursday's stats: everybody in it did twice what he does, and the kicker and the defenses have a line too. */
    private void thursdayIsIn() {
        long game = GAMES.get("BUF")[WEEK];
        assertThat(GAMES.get("BAL")[WEEK]).isEqualTo(game);
        jdbc.update("UPDATE games SET home_score = 24, away_score = 10 WHERE id = ?", game);
        for (Man man : skill()) {
            if (Set.of("BUF", "BAL").contains(man.team())) {
                jdbc.update(STATS, line(man, game, WEEK, 2));
            }
        }
        for (String team : List.of("BUF", "BAL")) {
            Man kicker = MEN.get("K").stream().filter(man -> man.team().equals(team)).findFirst().orElseThrow();
            jdbc.update("INSERT INTO player_game_stats (player_id, game_id, season, week, team_id, fg_made_40_49, pat_made, pat_att)"
                    + " VALUES (?, ?, ?, ?, ?, 2, 3, 3)", kicker.id(), game, SEASON, WEEK, TEAMS.get(team));
            jdbc.update("INSERT INTO kicker_game_stats VALUES (?, ?, 0, 0, 0, 0, 0, 0, 90, 30)", kicker.id(), game);
            jdbc.update("INSERT INTO defense_game_stats (team_id, game_id, fumble_td, safeties, yards_allowed)"
                    + " VALUES (?, ?, 0, 0, 300)", TEAMS.get(team), game);
        }
    }

    private static List<JsonNode> starts(JsonNode roster) {
        return list(roster.path("next")).stream().filter(move -> "START".equals(move.path("kind").asString())).toList();
    }

    private static String over(JsonNode move) {
        return move.path("player").path("name").asString() + " over " + move.path("other").path("name").asString("nobody");
    }

    private static int espn(JsonNode player) {
        long id = player.path("id").asLong();
        return MEN.values().stream().flatMap(List::stream).filter(man -> man.id() == id).findFirst().orElseThrow().espn();
    }

    private static JsonNode spot(JsonNode rows, String slot) {
        return list(rows).stream().filter(row -> slot.equals(row.path("slot").asString())).findFirst().orElseThrow();
    }

    private static JsonNode part(JsonNode team, String position) {
        return list(team.path("parts")).stream().filter(part -> position.equals(part.path("position").asString())).findFirst().orElseThrow();
    }

    private static List<Integer> ints(JsonNode array, String name) {
        return list(array).stream().map(item -> item.path(name).asInt()).toList();
    }

    private static List<Integer> ints(JsonNode array) {
        return list(array).stream().map(JsonNode::asInt).toList();
    }

    private static List<String> texts(JsonNode array) {
        return list(array).stream().map(JsonNode::asString).toList();
    }

    private long rows() {
        return jdbc.queryForObject("SELECT (SELECT count(*) FROM leagues) + (SELECT count(*) FROM league_rosters)"
                + " + (SELECT count(*) FROM league_matchups) + (SELECT count(*) FROM league_teams)", Long.class);
    }

    private Long newMember() {
        return jdbc.queryForObject("INSERT INTO users (email, password_hash) VALUES (?, 'not-a-hash') RETURNING id",
                Long.class, "pages-" + MEMBERS.incrementAndGet() + "@example.com");
    }

    private JsonNode get(String path) {
        ResponseEntity<JsonNode> answer = exchange(path, HttpMethod.GET, member, null);
        assertThat(answer.getStatusCode()).as("%s: %s", path, answer.getBody()).isEqualTo(HttpStatus.OK);
        return answer.getBody();
    }

    private HttpStatus refused(long league, String page) {
        ResponseEntity<JsonNode> answer = exchange("/api/v1/leagues/" + league + "/" + page, HttpMethod.GET, member, null);
        return HttpStatus.valueOf(answer.getStatusCode().value());
    }

    private ResponseEntity<JsonNode> exchange(String path, HttpMethod method, Long who, Object body) {
        HttpHeaders headers = new HttpHeaders();
        if (who != null) {
            // A new one each time: a token lasts 15 minutes, and these tests move days.
            headers.setBearerAuth(jwt.issue(who));
        }
        headers.setContentType(MediaType.APPLICATION_JSON);
        return rest.exchange(path, method, new HttpEntity<>(body, headers), JsonNode.class);
    }
}
