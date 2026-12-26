package com.fantasykai.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.auth.JwtService;
import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.ingest.InjuryReportIngestor;
import com.fantasykai.ingest.RosterWeekIngestor;
import com.fantasykai.projections.ProjectionProvider;
import com.fantasykai.projections.ProjectionRepository;
import com.fantasykai.projections.ProjectionRepository.ProjectedRow;
import com.fantasykai.projections.ProjectionSource;
import com.fantasykai.projections.RawProjection;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.ScoringProfiles;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.scoring.StatLine;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.util.StringUtils;
import org.springframework.web.util.UriComponentsBuilder;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * The projection endpoints, through HTTP, exactly as they behave today.
 *
 * <p>Slice 5 changes this contract on purpose (the board envelope, a resolver-derived target, one
 * line per bonus, a preset strip). These tests are written first so each of those changes shows
 * up as a specific, reviewed edit to a specific assertion instead of as a silent difference. The
 * ones about <em>meaning</em> -- the score is the engine's, an Out player is not ranked, another
 * member's profile is a 404 -- must survive every later slice unchanged. The ones about
 * <em>shape</em> ({@link #theWireShapeIsPinned}) are the ones later slices rewrite deliberately.
 *
 * <p>Projections are written to season 2030, with kickoffs set relative to a fixed clock
 * ({@link FixedClock}), and the whole projection table is truncated before every test, so no
 * test sees another's rows or schedule.
 */
@Testcontainers
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "fantasykai.projections.target-cache-seconds=0")
class ProjectionApiTests {

    /** Wednesday 2030-11-20 noon UTC: inside the 2030 season, in a world with no 2030 schedule yet. */
    private static final Instant NOW = Instant.parse("2030-11-20T12:00:00Z");

    /**
     * The application's clock, fixed. The season the resolver asks about, its 48-hour window, the
     * rows' lock times and every token's lifetime follow it, so every time-based assertion here
     * is exact and none depends on how long the suite takes.
     */
    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

    private static final int SEASON = 2030;
    private static final int WEEK = 3;
    private static final String BOARD = "/api/v1/projections";
    private static final AtomicInteger NEXT = new AtomicInteger(1);

    private static ApiFixture.Seeded seeded;
    private static int buf;
    private static int bal;
    private static int mia;

    @Autowired private TestRestTemplate anonymous;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private JwtService jwt;
    @Autowired private ProjectionProvider provider;
    @Autowired private ProjectionRepository repository;
    @Autowired private ScoringProfiles profiles;

    private TestRestTemplate rest;
    private long memberId;

    @BeforeAll
    static void seed(@Autowired JdbcTemplate jdbc) {
        seeded = ApiFixture.seed(jdbc);
        buf = jdbc.queryForObject("SELECT id FROM teams WHERE abbr = 'BUF'", Integer.class);
        bal = jdbc.queryForObject("SELECT id FROM teams WHERE abbr = 'BAL'", Integer.class);
        mia = jdbc.queryForObject("INSERT INTO teams (abbr, name) VALUES ('MIA', 'Miami Dolphins') RETURNING id",
                Integer.class);
    }

    @BeforeEach
    void signInAndClear() {
        clear();
        memberId = ApiFixture.memberId(jdbc, "fixture-member@example.com");
        rest = ApiFixture.asMember(anonymous, jdbc, jwt, memberId);
    }

    // ------------------------------------------------------------------ who may ask

    @Test
    void bothRoutesNeedAnAccount() {
        for (String path : List.of(BOARD + "?profileId=1",
                "/api/v1/players/" + seeded.allen() + "/projection?profileId=1")) {
            ResponseEntity<String> response = anonymous.getForEntity(path, String.class);
            assertThat(response.getStatusCode()).as(path).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(response.getHeaders().getContentType()).as(path)
                    .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        }
    }

    /**
     * Not 403: a profile that is not yours is indistinguishable from one that does not exist. And
     * not only when the profile is cold -- {@code ScoringProfiles} caches compiled rulesets by id,
     * so the stranger asks after the owner has warmed the entry.
     */
    @Test
    void anotherMembersProfileIsA404OnBothRoutesEvenWhenItIsWarm() {
        long ownerId = ApiFixture.memberId(jdbc, "owner@example.com");
        long strangerId = ApiFixture.memberId(jdbc, "stranger@example.com");
        TestRestTemplate owner = ApiFixture.asMember(anonymous, jdbc, jwt, ownerId);
        TestRestTemplate stranger = ApiFixture.asMember(anonymous, jdbc, jwt, strangerId);
        long warm = ownedProfile(ownerId, "Warm");
        long cold = ownedProfile(ownerId, "Cold");

        // The owner reads both routes: 200, and the compiled ruleset is now cached under its id.
        assertThat(status(owner, BOARD + "?profileId=" + warm)).isEqualTo(200);
        assertThat(status(owner, detailPath(seeded.allen(), warm))).isEqualTo(200);

        for (long profile : List.of(warm, cold)) {
            assertThat(status(stranger, BOARD + "?profileId=" + profile))
                    .as("board, profile %d (warm=%b)", profile, profile == warm).isEqualTo(404);
            assertThat(status(stranger, detailPath(seeded.allen(), profile)))
                    .as("player, profile %d (warm=%b)", profile, profile == warm).isEqualTo(404);
        }
        // The presets belong to nobody and to everybody.
        assertThat(status(stranger, BOARD + "?profileId=" + ApiFixture.Seeded.STANDARD)).isEqualTo(200);
    }

    // ------------------------------------------------------------------ what a number means

    /**
     * The number a member sees is {@code ScoringEngine}'s, rounded once, for the stored line under
     * the ruleset asked for -- on both routes, under every preset and the two custom rulesets
     * (one with a bonus). Fractional lines on purpose: whole numbers would hide a premature round.
     */
    @Test
    void pointsAreTheEnginesScoreRoundedOnceUnderEveryProfile() {
        long game = game(WEEK, buf, bal, inDays(2));
        long qb = player("Quentin Quarterback", "QB", buf);
        long wr = player("Wesley Receiver", "WR", buf);
        long te = player("Terrence End", "TE", buf);
        long rb = player("Rashad Runner", "RB", buf);
        store(WEEK,
                new Proj(qb, game, buf, Map.of(StatKey.PASS_YD, 251.37, StatKey.PASS_TD, 1.62,
                        StatKey.PASS_INT, 0.83, StatKey.RUSH_YD, 24.45, StatKey.RUSH_TD, 0.21)),
                new Proj(wr, game, buf, Map.of(StatKey.REC, 5.43, StatKey.REC_YD, 61.84, StatKey.REC_TD, 0.41)),
                new Proj(te, game, buf, Map.of(StatKey.REC, 4.2, StatKey.REC_YD, 41.1, StatKey.REC_TD, 0.3)),
                new Proj(rb, game, buf, Map.of(StatKey.RUSH_YD, 101.37, StatKey.REC, 2.2, StatKey.REC_YD, 14.2)));

        for (long profile : List.of(ApiFixture.Seeded.STANDARD, ApiFixture.Seeded.HALF_PPR,
                ApiFixture.Seeded.FULL_PPR, ApiFixture.Seeded.TE_PREMIUM, seeded.thirdsProfile(),
                seeded.centuryProfile())) {
            JsonNode board = getJson(rest, BOARD + "?profileId=" + profile + "&size=200");
            for (long id : List.of(qb, wr, te, rb)) {
                double expected = expectedPoints(id, profile);
                assertThat(rowOf(board, id).get("points").asDouble())
                        .as("board, player %d, profile %d", id, profile).isEqualTo(expected);
                assertThat(getJson(rest, detailPath(id, profile)).get("projection").get("points").asDouble())
                        .as("player route, player %d, profile %d", id, profile).isEqualTo(expected);
            }
        }
    }

    /**
     * What the explanation promises: the parts plus the bonuses that were reached add back to the
     * total, and a bonus pays <em>at</em> its threshold ({@code >=}), not past it. The century
     * profile pays 3 for 100+ rushing yards; the line is listed whether or not it was reached.
     */
    @Test
    void partsAndTheReachedBonusesAddUpToThePointsAndAThresholdPaysAtExactlyTheThreshold() {
        long game = game(WEEK, buf, bal, inDays(2));
        long atThreshold = player("Exactly Hundred", "RB", buf);
        long justShort = player("Just Short", "RB", buf);
        store(WEEK,
                new Proj(atThreshold, game, buf, Map.of(StatKey.RUSH_YD, 100.0)),
                new Proj(justShort, game, buf, Map.of(StatKey.RUSH_YD, 99.9)));
        JsonNode board = getJson(rest, BOARD + "?profileId=" + seeded.centuryProfile());

        JsonNode paid = rowOf(board, atThreshold);
        assertThat(paid.get("bonuses")).hasSize(1);
        assertBonus(paid.get("bonuses").get(0), "rush_yd", 100, 100.0, 3.0, true);
        assertThat(paid.get("points").asDouble()).isEqualTo(13.0);
        JsonNode missed = rowOf(board, justShort);
        assertThat(missed.get("bonuses")).as("a bonus not reached is still listed").hasSize(1);
        assertBonus(missed.get("bonuses").get(0), "rush_yd", 100, 99.9, 3.0, false);
        assertThat(missed.get("points").asDouble()).isEqualTo(9.99);

        for (JsonNode row : List.of(paid, missed)) {
            assertThat(ScoringEngine.roundForDisplay(partsPlusReachedBonuses(row)))
                    .as("parts + reached bonuses, rounded once").isEqualTo(row.get("points").asDouble());
        }
    }

    /**
     * Two bonuses on two stats: each is its own line, in the ruleset's order, with the line's own
     * value against its own threshold -- so a member sees which one a line crossed and how far the
     * other was. One line reaches the first and not the second, the other the reverse. A bonus on
     * a stat the line has none of is not a line: a receiver who never rushes is not told about the
     * rushing bonus.
     */
    @Test
    void theBonusesThatBearOnALineAreListedWithWhetherItReachedThem() {
        long owned = ownedProfile(memberId, "Two bonuses", """
                {"version":1,"base":{"rush_yd":0.1,"rec_yd":0.1},
                 "bonuses":[{"stat":"rush_yd","gte":100,"points":3},{"stat":"rec_yd","gte":100,"points":2.5}]}
                """);
        long game = game(WEEK, buf, bal, inDays(2));
        long runner = player("Runner Of A Hundred", "RB", buf);
        long catcher = player("Catcher Of A Hundred", "RB", buf);
        long receiver = player("Receiver Who Never Rushes", "WR", buf);
        store(WEEK, new Proj(runner, game, buf, Map.of(StatKey.RUSH_YD, 100.0, StatKey.REC_YD, 40.0)),
                new Proj(catcher, game, buf, Map.of(StatKey.RUSH_YD, 99.9, StatKey.REC_YD, 100.0)),
                new Proj(receiver, game, buf, Map.of(StatKey.REC_YD, 100.0)));
        JsonNode board = getJson(rest, BOARD + "?profileId=" + owned);

        JsonNode run = rowOf(board, runner);
        assertThat(run.get("bonuses")).hasSize(2);
        assertBonus(run.get("bonuses").get(0), "rush_yd", 100, 100.0, 3.0, true);
        assertBonus(run.get("bonuses").get(1), "rec_yd", 100, 40.0, 2.5, false);
        assertThat(run.get("points").asDouble()).isEqualTo(17.0);

        JsonNode catches = rowOf(board, catcher);
        assertThat(catches.get("bonuses")).hasSize(2);
        assertBonus(catches.get("bonuses").get(0), "rush_yd", 100, 99.9, 3.0, false);
        assertBonus(catches.get("bonuses").get(1), "rec_yd", 100, 100.0, 2.5, true);
        assertThat(catches.get("points").asDouble()).isEqualTo(22.49);

        JsonNode catchOnly = rowOf(board, receiver);
        assertThat(catchOnly.get("bonuses")).as("the rushing bonus does not bear on him").hasSize(1);
        assertBonus(catchOnly.get("bonuses").get(0), "rec_yd", 100, 100.0, 2.5, true);
        assertThat(catchOnly.get("points").asDouble()).isEqualTo(12.5);

        for (JsonNode row : List.of(run, catches, catchOnly)) {
            assertThat(ScoringEngine.roundForDisplay(partsPlusReachedBonuses(row)))
                    .as("parts + reached bonuses, rounded once").isEqualTo(row.get("points").asDouble());
        }
        // The same stored lines under a ruleset with no bonus: no bonus lines, and nothing else moved.
        JsonNode plain = getJson(rest, BOARD + "?profileId=" + ApiFixture.Seeded.STANDARD);
        assertThat(rowOf(plain, runner).get("bonuses")).isEmpty();
    }

    private static double partsPlusReachedBonuses(JsonNode row) {
        double sum = 0;
        for (JsonNode part : row.get("parts")) {
            sum += part.get("points").asDouble();
        }
        for (JsonNode bonus : row.get("bonuses")) {
            if (bonus.get("triggered").asBoolean()) {
                sum += bonus.get("points").asDouble();
            }
        }
        return sum;
    }

    private static void assertBonus(JsonNode bonus, String stat, int gte, double value, double points,
            boolean triggered) {
        assertThat(bonus.get("stat").asString()).isEqualTo(stat);
        assertThat(bonus.get("gte").asInt()).as("%s gte", stat).isEqualTo(gte);
        assertThat(bonus.get("value").asDouble()).as("%s value", stat).isEqualTo(value);
        assertThat(bonus.get("points").asDouble()).as("%s points", stat).isEqualTo(points);
        assertThat(bonus.get("triggered").asBoolean()).as("%s triggered", stat).isEqualTo(triggered);
    }

    // ------------------------------------------------------------------ the board's order

    /**
     * Unrounded points descending, then player id -- sorted before paging, so the order holds
     * across a page boundary. The third player's total is 10.004: it displays as 10.0, the same
     * as the other two, and still ranks first.
     */
    @Test
    void ordersByTheUnroundedTotalThenIdAcrossPages() {
        long game = game(WEEK, buf, bal, inDays(2));
        long tiedFirst = player("Tied A", "WR", buf);
        long tiedSecond = player("Tied B", "WR", buf);
        long higherUnrounded = player("Higher Unrounded", "WR", buf);
        store(WEEK,
                new Proj(tiedFirst, game, buf, Map.of(StatKey.REC_YD, 100.0)),
                new Proj(tiedSecond, game, buf, Map.of(StatKey.REC_YD, 100.0)),
                new Proj(higherUnrounded, game, buf, Map.of(StatKey.REC_YD, 100.04)));

        List<Long> order = new ArrayList<>();
        for (int page = 0; page < 3; page++) {
            JsonNode content = getJson(rest, BOARD + "?profileId=" + ApiFixture.Seeded.STANDARD
                    + "&position=WR&size=1&page=" + page).get("page").get("content");
            assertThat(content).hasSize(1);
            order.add(content.get(0).get("playerId").asLong());
            assertThat(content.get(0).get("points").asDouble()).isEqualTo(10.0);
        }
        assertThat(order).containsExactly(higherUnrounded, tiedFirst, tiedSecond);
    }

    // ------------------------------------------------------------------ availability

    /**
     * Availability decides whether the board <em>ranks</em> a line, never the line: an Out
     * player and a reserve-list player are off the board, and both still have their projection
     * on the player route, scored. Questionable is ranked, and so is a player nothing is known
     * about.
     */
    @Test
    void anOutOrReservePlayerIsNotRankedButKeepsHisLine() {
        long game = game(WEEK, buf, bal, inDays(2));
        long out = player("Olly Out", "WR", buf);
        long reserve = player("Rory Reserve", "WR", buf);
        long questionable = player("Quinn Questionable", "WR", buf);
        long healthy = player("Hale Healthy", "WR", buf);
        long unknown = player("Una Unknown", "WR", buf);
        // One call: store() replaces the week's open rows, so five calls would leave one.
        store(WEEK, List.of(out, reserve, questionable, healthy, unknown).stream()
                .map(id -> new Proj(id, game, buf, Map.of(StatKey.REC_YD, 50.0 + id % 7))).toArray(Proj[]::new));
        roster(out, buf, "ACT");
        roster(reserve, buf, "RES");
        roster(questionable, buf, "ACT");
        roster(healthy, buf, "ACT");
        injury(out, buf, "Out");
        injury(questionable, buf, "Questionable");

        JsonNode board = getJson(rest, BOARD + "?profileId=" + ApiFixture.Seeded.STANDARD + "&position=WR");
        assertThat(rowOf(board, out)).as("Out is not ranked").isNull();
        assertThat(rowOf(board, reserve)).as("a reserve-list player is not ranked").isNull();
        assertThat(rowOf(board, questionable).get("availability").get("status").asString()).isEqualTo("QUESTIONABLE");
        assertThat(rowOf(board, healthy).get("availability").get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(rowOf(board, unknown).get("availability").get("status").asString()).isEqualTo("UNKNOWN");
        assertThat(board.get("page").get("total").asInt()).isEqualTo(3);

        for (long id : List.of(out, reserve)) {
            JsonNode detail = getJson(rest, detailPath(id, ApiFixture.Seeded.STANDARD));
            assertThat(detail.get("state").asString()).as("player %d", id).isEqualTo("PROJECTED");
            assertThat(detail.get("projection").get("points").asDouble()).as("his line is kept")
                    .isEqualTo(expectedPoints(id, ApiFixture.Seeded.STANDARD));
        }
        assertThat(getJson(rest, detailPath(out, ApiFixture.Seeded.STANDARD))
                .get("projection").get("availability").get("status").asString()).isEqualTo("OUT");
        assertThat(getJson(rest, detailPath(reserve, ApiFixture.Seeded.STANDARD))
                .get("projection").get("availability").get("status").asString()).isEqualTo("RESERVE");
    }

    // ------------------------------------------------------------------ states

    /** The schedule has a week to project and the job has stored nothing for it. */
    @Test
    void withAWeekToProjectAndNothingStoredTheBoardIsUnavailableAndAnUnknownPlayerIsA404() {
        game(WEEK, buf, bal, inDays(2));
        JsonNode board = getJson(rest, BOARD + "?profileId=" + ApiFixture.Seeded.HALF_PPR);
        assertThat(board.get("state").asString()).isEqualTo("UNAVAILABLE");
        assertThat(board.get("page").get("content")).isEmpty();
        assertThat(getJson(rest, detailPath(seeded.allen(), ApiFixture.Seeded.HALF_PPR)).get("state").asString())
                .isEqualTo("UNAVAILABLE");
        assertThat(status(rest, detailPath(999_999_999L, ApiFixture.Seeded.HALF_PPR))).isEqualTo(404);
    }

    /**
     * No week left to project: the schedule is empty, or its last game is more than 48 hours
     * behind. Even stored rows are not served as if they were next week's, and a player who does
     * not exist is still a 404.
     */
    @Test
    void afterTheLastWeekThereIsNoUpcomingWeekAndNoRowsAreServed() {
        long wr = player("Offseason Receiver", "WR", buf);
        for (boolean scheduled : new boolean[] {false, true}) {
            clear();
            if (scheduled) {
                long last = game(WEEK, buf, bal, NOW.minus(Duration.ofDays(5)));
                store(WEEK, new Proj(wr, last, buf, Map.of(StatKey.REC_YD, 60.0)));
            }
            JsonNode board = getJson(rest, BOARD + "?profileId=1");
            assertThat(board.get("state").asString()).as("scheduled=%b", scheduled).isEqualTo("NO_UPCOMING_WEEK");
            assertThat(board.get("page").get("content")).as("scheduled=%b", scheduled).isEmpty();
            assertThat(getJson(rest, detailPath(wr, 1)).get("state").asString()).as("scheduled=%b", scheduled)
                    .isEqualTo("NO_UPCOMING_WEEK");
            assertThat(getJson(rest, detailPath(wr, 1)).get("projection").isNull()).isTrue();
            assertThat(status(rest, detailPath(999_999_999L, 1))).isEqualTo(404);
        }
    }

    /**
     * Last season's final week is not a stale version of this season's first. In September, with
     * the new schedule loaded and the job off (or its rosters not out), the board has nothing
     * for this season, and says so.
     */
    @Test
    void lastSeasonsRowsAreNeverServedAsThisSeasonsStaleBoard() {
        long lastSeasonFinale = game(SEASON - 1, 18, buf, bal, NOW.minus(Duration.ofDays(300)));
        long lastSeasonSameWeek = game(SEASON - 1, WEEK, buf, bal, NOW.minus(Duration.ofDays(400)));
        game(WEEK, buf, bal, inDays(2));
        long wr = player("Last Season Receiver", "WR", buf);
        long other = player("Last Season Same Week Receiver", "WR", buf);
        store(SEASON - 1, 18, new Proj(wr, lastSeasonFinale, buf, Map.of(StatKey.REC_YD, 60.0)));
        // A row at the same week number as the target: a lookup that compares weeks without the
        // season (week <= 3) would accept this one even though it is last year's.
        store(SEASON - 1, WEEK, new Proj(other, lastSeasonSameWeek, buf, Map.of(StatKey.REC_YD, 70.0)));

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).isEqualTo("UNAVAILABLE");
        assertThat(board.get("page").get("content")).isEmpty();
        JsonNode detail = getJson(rest, detailPath(wr, 1));
        assertThat(detail.get("state").asString()).isEqualTo("UNAVAILABLE");
        assertThat(detail.get("projection").isNull()).isTrue();
    }

    /**
     * The board's own staleness, apart from the resolver's: the week is still the target (a game
     * that has not reported stats holds it) but every game that has stored rows kicked off at
     * least 48 hours ago. The edge is the resolver's: a game is old from exactly 48 hours, and
     * one second short of that it is not.
     */
    @Test
    void aTargetWeekWhoseStoredGamesAreAllAtLeastFortyEightHoursOldIsStale() {
        long wr = player("Old Rows Receiver", "WR", buf);
        Object[][] cases = {
                {Duration.ofHours(48).minusSeconds(1), "READY", "PROJECTED"},
                {Duration.ofHours(48), "STALE", "STALE"}};
        for (Object[] c : cases) {
            clear();
            long played = game(WEEK, buf, bal, NOW.minus((Duration) c[0]));
            game(WEEK, mia, bal, NOW.minus(Duration.ofHours(40))); // unreported, holds the week, no rows
            store(WEEK, new Proj(wr, played, buf, Map.of(StatKey.REC_YD, 60.0)));
            assertThat(getJson(rest, BOARD + "?profileId=1").get("state").asString())
                    .as("the stored game kicked off %s ago", c[0]).isEqualTo(c[1]);
            assertThat(getJson(rest, detailPath(wr, 1)).get("state").asString())
                    .as("player route, stored game kicked off %s ago", c[0]).isEqualTo(c[2]);
        }
    }

    /**
     * The ordinary Tuesday: Monday night's stats are in, so the resolver has moved to next week,
     * and the job has not written next week yet. The old rows are less than 48 hours old, yet they
     * are for the wrong week, so they are STALE (until the stats arrive the same rows are READY).
     * What the job then writes for the new week is covered by the provider and latest-week tests.
     */
    @Test
    void onceTheLastGameReportsItsStatsTheOldWeeksRowsAreStale() {
        long played = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(30)));
        game(WEEK + 1, buf, bal, inDays(5));
        long wr = player("Tuesday Receiver", "WR", buf);
        long reporter = player("Reporting Receiver", "WR", bal);
        store(WEEK, new Proj(wr, played, buf, Map.of(StatKey.REC_YD, 60.0)));

        assertThat(getJson(rest, BOARD + "?profileId=1").get("state").asString())
                .as("the game has been played but its stats are not in: it still holds the week").isEqualTo("READY");

        jdbc.update("""
                INSERT INTO player_game_stats (player_id, game_id, season, week, team_id, snap_pct, rec, rec_yd)
                SELECT ?, ?, g.season, g.week, ?, 85.50, 4, 40 FROM games g WHERE g.id = ?
                """, reporter, played, bal, played);

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).as("stats are in; the target is next week").isEqualTo("STALE");
        assertThat(ids(board)).as("the old rows are still served").containsExactly(wr);
        assertThat(getJson(rest, detailPath(wr, 1)).get("state").asString()).isEqualTo("STALE");
    }

    /** The week lookup is per provider: another method's newer week must not hide our older rows. */
    @Test
    void anotherProvidersNewerWeekDoesNotHideOurOlderRows() {
        long oldGame = game(WEEK - 1, buf, bal, NOW.minus(Duration.ofDays(9)));
        long game = game(WEEK, buf, bal, inDays(2));
        long ours = player("Older Rows Receiver", "WR", buf);
        long theirs = player("Newer Rows Receiver", "WR", buf);
        store(WEEK - 1, new Proj(ours, oldGame, buf, Map.of(StatKey.REC_YD, 60.0)));
        storeAnotherProvidersRow(WEEK, theirs, game);

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).isEqualTo("STALE");
        assertThat(ids(board)).containsExactly(ours);
    }

    /** Stored rows that are all hidden (open rows of delisted games) leave nothing to serve. */
    @Test
    void aWeekWhoseOnlyStoredRowsAreHiddenIsUnavailable() {
        game(WEEK, buf, bal, inDays(2));
        long dropped = game(WEEK, mia, bal, inDays(2));
        long wr = player("Hidden Rows Receiver", "WR", mia);
        store(WEEK, new Proj(wr, dropped, mia, Map.of(StatKey.REC_YD, 60.0)));
        jdbc.update("UPDATE games SET delisted_at = now() WHERE id = ?", dropped);

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).isEqualTo("UNAVAILABLE");
        assertThat(board.get("page").get("content")).isEmpty();
        assertThat(board.get("rowsWeek").isNull())
                .as("a week is stored and none of it is readable: there are no served rows to name a week for")
                .isTrue();
    }

    /** A game the schedule has no date for is open: the week stays READY and the row has no kickoff. */
    @Test
    void aGameWithNoKickoffDateKeepsTheWeekReady() {
        long undated = game(WEEK, buf, bal, null);
        long wr = player("Undated Receiver", "WR", buf);
        store(WEEK, new Proj(wr, undated, buf, Map.of(StatKey.REC_YD, 60.0)));

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).isEqualTo("READY");
        assertThat(rowOf(board, wr).get("kickoff").isNull()).isTrue();
        assertThat(rowOf(board, wr).get("locked").asBoolean()).isFalse();
    }

    /** Stored rows for a week after the one the resolver names are not the resolver's week. */
    @Test
    void rowsForAWeekAfterTheTargetAreNotServed() {
        long early = game(WEEK, buf, bal, inDays(2));
        long later = game(WEEK + 2, buf, bal, inDays(16));
        long wr = player("Later Receiver", "WR", buf);
        store(WEEK + 2, new Proj(wr, later, buf, Map.of(StatKey.REC_YD, 60.0)));
        assertThat(early).isNotEqualTo(later);
        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).isEqualTo("UNAVAILABLE");
        assertThat(board.get("page").get("content")).isEmpty();
    }

    /**
     * The 48-hour rule is the resolver's: a game with no stat rows holds its week until 48 hours
     * after kickoff. One second inside, the week is still the target and its rows are READY; at
     * exactly 48 hours the target has moved to the next week, which has no rows yet, so the board
     * serves the last stored week as STALE (and the player route says so).
     */
    @Test
    void aWeekHoldsUntilItsLastGameIsFortyEightHoursOldThenItsRowsAreStale() {
        long wr = player("Stale Receiver", "WR", buf);
        long unlisted = player("Unlisted Stale Receiver", "WR", buf);
        Object[][] cases = {
                {Duration.ofHours(48).minusSeconds(1), "READY", "PROJECTED", "NOT_ROSTERED"},
                {Duration.ofHours(48), "STALE", "STALE", "UNAVAILABLE"}};
        for (Object[] c : cases) {
            clear();
            long played = game(WEEK, buf, bal, NOW.minus((Duration) c[0]));
            game(WEEK + 1, buf, bal, inDays(5));
            store(WEEK, new Proj(wr, played, buf, Map.of(StatKey.REC_YD, 60.0)));
            roster(wr, buf, "ACT");
            // A player with no row: in the live week the roster says why; in a stale one it is not
            // known to be the week being played, so no reason is given.
            assertThat(getJson(rest, detailPath(unlisted, 1)).get("state").asString())
                    .as("a player with no row, kicked off %s ago", c[0]).isEqualTo(c[3]);
            JsonNode board = getJson(rest, BOARD + "?profileId=1");
            assertThat(board.get("state").asString()).as("board, kicked off %s ago", c[0]).isEqualTo(c[1]);
            assertThat(rowOf(board, wr)).as("the week's rows are served either way").isNotNull();
            assertThat(getJson(rest, detailPath(wr, 1)).get("state").asString())
                    .as("player, kicked off %s ago", c[0]).isEqualTo(c[2]);
        }
    }

    /** One game still ahead keeps the week READY however old the other games are. */
    @Test
    void aSingleOpenGameKeepsAnOldWeekReady() {
        long wr = player("Open Receiver", "WR", buf);
        long other = player("Other Receiver", "WR", mia);
        long old = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(60)));
        long open = game(WEEK, mia, bal, NOW.plus(Duration.ofHours(30)));
        store(WEEK, new Proj(wr, old, buf, Map.of(StatKey.REC_YD, 60.0)),
                new Proj(other, open, mia, Map.of(StatKey.REC_YD, 60.0)));
        assertThat(getJson(rest, BOARD + "?profileId=1").get("state").asString()).isEqualTo("READY");
    }

    /**
     * A reason is given for a player with no row only when the week is live and the roster
     * evidence backs it; otherwise it is plain UNAVAILABLE.
     */
    @Test
    void aPlayerWithNoRowGetsTheReasonTheRosterSupports() {
        long game = game(WEEK, buf, bal, inDays(2));
        long projected = player("Projected Receiver", "WR", buf);
        long onBye = player("Bye Receiver", "WR", mia);
        long newcomer = player("Newcomer Receiver", "WR", buf);
        long unlisted = player("Unlisted Receiver", "WR", buf);
        store(WEEK, new Proj(projected, game, buf, Map.of(StatKey.REC_YD, 60.0)));
        long allen = seeded.allen(); // has real stat lines, so history exists

        // No roster rows at all: nothing backs a reason.
        for (long id : List.of(onBye, newcomer, unlisted, allen)) {
            assertThat(getJson(rest, detailPath(id, 1)).get("state").asString()).as("no roster, %d", id)
                    .isEqualTo("UNAVAILABLE");
        }

        roster(projected, buf, "ACT");
        roster(onBye, mia, "ACT");       // MIA has no game this week
        roster(newcomer, buf, "ACT");    // BUF plays, he has never played
        roster(allen, buf, "ACT");       // BUF plays, he has history, yet no row
        assertThat(getJson(rest, detailPath(onBye, 1)).get("state").asString()).isEqualTo("BYE");
        assertThat(getJson(rest, detailPath(newcomer, 1)).get("state").asString()).isEqualTo("NO_HISTORY");
        assertThat(getJson(rest, detailPath(allen, 1)).get("state").asString()).isEqualTo("UNAVAILABLE");
        assertThat(getJson(rest, detailPath(unlisted, 1)).get("state").asString()).isEqualTo("NOT_ROSTERED");
        assertThat(getJson(rest, detailPath(onBye, 1)).get("projection").isNull()).isTrue();
    }

    /**
     * Hand-computed from the V3 seed, so a wrong preset cannot hide behind the engine that is
     * used to check the others: whole-number lines, four presets, TE premium's override included.
     */
    @Test
    void thePresetsScoreAWholeLineToTheHandComputedValue() {
        long game = game(WEEK, buf, bal, inDays(2));
        long qb = player("Hand QB", "QB", buf);
        long rb = player("Hand RB", "RB", buf);
        long wr = player("Hand WR", "WR", buf);
        long te = player("Hand TE", "TE", buf);
        store(WEEK,
                new Proj(qb, game, buf, Map.of(StatKey.PASS_YD, 300.0, StatKey.PASS_TD, 2.0,
                        StatKey.PASS_INT, 1.0, StatKey.RUSH_YD, 20.0)),
                new Proj(rb, game, buf, Map.of(StatKey.RUSH_YD, 80.0, StatKey.RUSH_TD, 1.0,
                        StatKey.REC, 3.0, StatKey.REC_YD, 20.0)),
                new Proj(wr, game, buf, Map.of(StatKey.REC, 5.0, StatKey.REC_YD, 60.0, StatKey.REC_TD, 1.0)),
                new Proj(te, game, buf, Map.of(StatKey.REC, 5.0, StatKey.REC_YD, 60.0, StatKey.REC_TD, 1.0)));
        // qb: 12 + 8 - 2 + 2 = 20 whatever a catch is worth. rb: 8 + 6 + 2 = 16, plus 3 catches.
        // wr and te: 6 + 6 = 12, plus 5 catches; TE premium pays a tight end 1.5 a catch.
        Map<Long, double[]> expected = Map.of(
                qb, new double[] {20.0, 20.0, 20.0, 20.0},
                rb, new double[] {16.0, 17.5, 19.0, 19.0},
                wr, new double[] {12.0, 14.5, 17.0, 17.0},
                te, new double[] {12.0, 14.5, 17.0, 19.5});
        long[] presets = {ApiFixture.Seeded.STANDARD, ApiFixture.Seeded.HALF_PPR, ApiFixture.Seeded.FULL_PPR,
                ApiFixture.Seeded.TE_PREMIUM};
        for (int i = 0; i < presets.length; i++) {
            JsonNode board = getJson(rest, BOARD + "?profileId=" + presets[i]);
            for (Map.Entry<Long, double[]> line : expected.entrySet()) {
                assertThat(rowOf(board, line.getKey()).get("points").asDouble())
                        .as("preset %d, player %d", presets[i], line.getKey()).isEqualTo(line.getValue()[i]);
            }
        }
    }

    /**
     * "Same line, different value": a player's page carries his one stored line under the three
     * scoring formats, in id order -- Standard, Half PPR, Full PPR (decision D2; TE Premium, the
     * fourth system preset, is not one of them). The numbers are the hand-computed table above, so
     * a wrong preset cannot hide behind the engine that produces the others; and each is exactly
     * what the board prints for that preset (the unmodified engine, rounded once), for a fractional
     * line as well, where a missing rounding would show.
     */
    @Test
    void aPlayersPageScoresHisOneLineUnderEachOfTheThreePresets() {
        long game = game(WEEK, buf, bal, inDays(2));
        long qb = player("Strip QB", "QB", buf);
        long rb = player("Strip RB", "RB", buf);
        long wr = player("Strip WR", "WR", buf);
        long te = player("Strip TE", "TE", buf);
        long fractional = player("Strip Fractional", "TE", buf);
        store(WEEK,
                new Proj(qb, game, buf, Map.of(StatKey.PASS_YD, 300.0, StatKey.PASS_TD, 2.0,
                        StatKey.PASS_INT, 1.0, StatKey.RUSH_YD, 20.0)),
                new Proj(rb, game, buf, Map.of(StatKey.RUSH_YD, 80.0, StatKey.RUSH_TD, 1.0,
                        StatKey.REC, 3.0, StatKey.REC_YD, 20.0)),
                new Proj(wr, game, buf, Map.of(StatKey.REC, 5.0, StatKey.REC_YD, 60.0, StatKey.REC_TD, 1.0)),
                new Proj(te, game, buf, Map.of(StatKey.REC, 5.0, StatKey.REC_YD, 60.0, StatKey.REC_TD, 1.0)),
                new Proj(fractional, game, buf, Map.of(StatKey.REC, 5.15, StatKey.REC_YD, 63.7,
                        StatKey.REC_TD, 0.45, StatKey.RUSH_YD, 3.3)));
        long[] presets = {ApiFixture.Seeded.STANDARD, ApiFixture.Seeded.HALF_PPR, ApiFixture.Seeded.FULL_PPR};
        // The first three columns of the hand-computed lines in
        // thePresetsScoreAWholeLineToTheHandComputedValue (its fourth, TE Premium, is not on the strip).
        Map<Long, double[]> expected = Map.of(
                qb, new double[] {20.0, 20.0, 20.0},
                rb, new double[] {16.0, 17.5, 19.0},
                wr, new double[] {12.0, 14.5, 17.0},
                te, new double[] {12.0, 14.5, 17.0});

        for (Map.Entry<Long, double[]> line : expected.entrySet()) {
            JsonNode strip = getJson(rest, detailPath(line.getKey(), ApiFixture.Seeded.STANDARD)).get("presets");
            assertThat(strip).as("player %d", line.getKey()).hasSize(3);
            for (int i = 0; i < presets.length; i++) {
                assertThat(strip.get(i).get("profileId").asLong()).as("order, entry %d", i).isEqualTo(presets[i]);
                assertThat(strip.get(i).get("points").asDouble()).as("preset %d, player %d", presets[i], line.getKey())
                        .isEqualTo(line.getValue()[i]);
            }
        }
        JsonNode anyStrip = getJson(rest, detailPath(wr, ApiFixture.Seeded.STANDARD)).get("presets");
        assertThat(List.of(anyStrip.get(0).get("name").asString(), anyStrip.get(1).get("name").asString(),
                anyStrip.get(2).get("name").asString())).isEqualTo(List.of("Standard", "Half PPR", "Full PPR"));
        assertThat(ids(anyStrip, "profileId")).as("TE Premium is not one of the three")
                .doesNotContain(ApiFixture.Seeded.TE_PREMIUM);

        // Each entry is the number the board prints for that preset, for every line including the fractional one.
        for (long preset : presets) {
            JsonNode board = getJson(rest, BOARD + "?profileId=" + preset);
            for (long id : List.of(qb, rb, wr, te, fractional)) {
                assertThat(presetPoints(getJson(rest, detailPath(id, ApiFixture.Seeded.STANDARD)), preset))
                        .as("preset %d, player %d: strip against board", preset, id)
                        .isEqualTo(rowOf(board, id).get("points").asDouble());
            }
        }
        // A full point per catch is worth the catches: PPR less 0 PPR, to within the cent each is rounded to.
        JsonNode strip = getJson(rest, detailPath(fractional, ApiFixture.Seeded.STANDARD));
        assertThat(presetPoints(strip, ApiFixture.Seeded.FULL_PPR) - presetPoints(strip, ApiFixture.Seeded.STANDARD))
                .isCloseTo(5.15, within(0.0101));
        // The strip does not depend on which ruleset the member asked under.
        assertThat(getJson(rest, detailPath(te, ApiFixture.Seeded.TE_PREMIUM)).get("presets"))
                .isEqualTo(getJson(rest, detailPath(te, ApiFixture.Seeded.STANDARD)).get("presets"));
    }

    /**
     * Only the system presets, and only where there is a line: another member's ruleset is never
     * listed, an Out player (whose line is kept) and a stale line have a strip, and a player with no
     * line has none -- null, not an empty list.
     */
    @Test
    void theStripIsOnlyThePresetsAndOnlyWhereThereIsALine() {
        long other = ApiFixture.memberId(jdbc, "other-member@example.com");
        ownedProfile(memberId, "My own ruleset");
        ownedProfile(memberId, "Half PPR"); // a member's ruleset may carry a preset's name: it is not the preset
        ownedProfile(other, "Somebody else's ruleset");
        long game = game(WEEK, buf, bal, inDays(2));
        long out = player("Strip Out Receiver", "WR", buf);
        long bye = player("Strip Bye Receiver", "WR", mia);
        long rookie = player("Strip Rookie", "WR", buf);
        store(WEEK, new Proj(out, game, buf, Map.of(StatKey.REC_YD, 60.0)));
        roster(out, buf, "ACT");
        injury(out, buf, "Out");
        roster(bye, mia, "ACT");
        roster(rookie, buf, "ACT");

        JsonNode outPage = getJson(rest, detailPath(out, ApiFixture.Seeded.STANDARD));
        assertThat(outPage.get("state").asString()).isEqualTo("PROJECTED");
        assertThat(ids(outPage.get("presets"), "profileId")).as("the three presets, and nobody's own ruleset")
                .containsExactly(ApiFixture.Seeded.STANDARD, ApiFixture.Seeded.HALF_PPR,
                        ApiFixture.Seeded.FULL_PPR);
        for (long noLine : List.of(bye, rookie)) {
            JsonNode page = getJson(rest, detailPath(noLine, ApiFixture.Seeded.STANDARD));
            assertThat(page.get("projection").isNull()).isTrue();
            assertThat(page.get("presets").isNull()).as("%s: no line, no strip", page.get("state").asString()).isTrue();
        }

        // A stale line still has the strip: every game of the week is over 48 hours old.
        clear();
        long old = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(48)));
        game(WEEK, mia, bal, NOW.minus(Duration.ofHours(40)));
        store(WEEK, new Proj(out, old, buf, Map.of(StatKey.REC_YD, 60.0)));
        JsonNode stale = getJson(rest, detailPath(out, ApiFixture.Seeded.STANDARD));
        assertThat(stale.get("state").asString()).isEqualTo("STALE");
        assertThat(stale.get("presets")).hasSize(3);

        // No week left: no line, no strip.
        clear();
        assertThat(getJson(rest, detailPath(out, ApiFixture.Seeded.STANDARD)).get("presets").isNull()).isTrue();
    }

    private static double presetPoints(JsonNode page, long presetId) {
        for (JsonNode entry : page.get("presets")) {
            if (entry.get("profileId").asLong() == presetId) {
                return entry.get("points").asDouble();
            }
        }
        throw new AssertionError("no preset " + presetId + " in " + page.get("presets"));
    }

    private static List<Long> ids(JsonNode array, String field) {
        List<Long> found = new ArrayList<>();
        array.forEach(entry -> found.add(entry.get(field).asLong()));
        return found;
    }

    /**
     * The week's state is read from every stored row, not from the rows the board ranks or the
     * position that was asked for: an open game belonging to an Out player keeps the week READY
     * even though the only ranked player's game is old.
     */
    @Test
    void theWeeksStateIgnoresWhoIsRankedAndWhichPositionWasAsked() {
        long old = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(60)));
        long open = game(WEEK, mia, bal, NOW.plus(Duration.ofHours(30)));
        long ranked = player("Old Game Quarterback", "QB", buf);
        long out = player("Open Game Receiver", "WR", mia);
        store(WEEK, new Proj(ranked, old, buf, Map.of(StatKey.PASS_YD, 250.0)),
                new Proj(out, open, mia, Map.of(StatKey.REC_YD, 60.0)));
        roster(out, mia, "ACT");
        injury(out, mia, "Out");

        JsonNode everyone = getJson(rest, BOARD + "?profileId=1");
        assertThat(rowOf(everyone, out)).as("the Out player is not on the board").isNull();
        assertThat(rowOf(everyone, ranked)).isNotNull();
        assertThat(everyone.get("state").asString()).isEqualTo("READY");
        assertThat(getJson(rest, BOARD + "?profileId=1&position=QB").get("state").asString())
                .as("a position filter that leaves out the open game").isEqualTo("READY");
    }

    /**
     * A game the schedule dropped (nflverse deletes a moved or cancelled game) is not projected:
     * its open row stays off the board until the job withdraws it. A row that locked at kickoff is
     * the record of what was projected, and stays readable even if the game is later delisted.
     */
    @Test
    void aDelistedGamesOpenRowIsHiddenButItsLockedRowStays() {
        long kickedOff = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(2)));
        long upcomingDelisted = game(WEEK, mia, bal, NOW.plus(Duration.ofHours(30)));
        long upcoming = game(WEEK, bal, mia, NOW.plus(Duration.ofHours(30)));
        long record = player("Locked Receiver", "WR", buf);
        long hidden = player("Delisted Receiver", "WR", mia);
        long control = player("Control Receiver", "WR", bal);
        store(WEEK, new Proj(record, kickedOff, buf, Map.of(StatKey.REC_YD, 60.0)),
                new Proj(hidden, upcomingDelisted, mia, Map.of(StatKey.REC_YD, 60.0)),
                new Proj(control, upcoming, bal, Map.of(StatKey.REC_YD, 60.0)));
        assertThat(repository.lockKickedOff(NOW)).as("only the game that kicked off locks")
                .isEqualTo(1);
        // With the job off, a game can kick off and be dropped from the schedule with its rows never
        // locked (the 2022 BUF-CIN pattern). Such a row is kicked off but not locked: it must be
        // hidden, which tells "locked" apart from "kicked off". replaceOpen keeps the locked row.
        long neverLockedGame = game(WEEK, buf, mia, NOW.minus(Duration.ofHours(3)));
        long neverLocked = player("Never Locked Receiver", "WR", buf);
        store(WEEK, new Proj(hidden, upcomingDelisted, mia, Map.of(StatKey.REC_YD, 60.0)),
                new Proj(control, upcoming, bal, Map.of(StatKey.REC_YD, 60.0)),
                new Proj(neverLocked, neverLockedGame, buf, Map.of(StatKey.REC_YD, 60.0)));
        jdbc.update("UPDATE games SET delisted_at = now() WHERE id IN (?, ?, ?)", kickedOff, upcomingDelisted,
                neverLockedGame);

        JsonNode board = getJson(rest, BOARD + "?profileId=1&position=WR");
        assertThat(rowOf(board, hidden)).as("open row of a delisted game").isNull();
        assertThat(rowOf(board, record)).as("locked row of a delisted game").isNotNull();
        assertThat(rowOf(board, record).get("locked").asBoolean()).isTrue();
        assertThat(rowOf(board, neverLocked)).as("a kicked-off row the job never locked, game delisted").isNull();
        assertThat(rowOf(board, control)).as("an ordinary open game").isNotNull();
        assertThat(rowOf(board, control).get("locked").asBoolean()).isFalse();
    }

    /** The position filter and the name search narrow the board; punctuation and accents do not matter. */
    @Test
    void thePositionFilterAndTheNameSearchNarrowTheBoard() {
        long game = game(WEEK, buf, bal, inDays(2));
        long qb = player("Filter Quarterback", "QB", buf);
        long wr = player("Ja'Marr Filter", "WR", buf);
        long te = player("Filter Tight End", "TE", buf);
        store(WEEK, new Proj(qb, game, buf, Map.of(StatKey.PASS_YD, 250.0)),
                new Proj(wr, game, buf, Map.of(StatKey.REC_YD, 80.0)),
                new Proj(te, game, buf, Map.of(StatKey.REC_YD, 40.0)));
        String all = BOARD + "?profileId=1";

        assertThat(ids(getJson(rest, all))).containsExactlyInAnyOrder(qb, wr, te);
        assertThat(ids(getJson(rest, all + "&position=QB"))).containsExactly(qb);
        assertThat(ids(getJson(rest, all + "&position=wr"))).as("case does not matter").containsExactly(wr);
        assertThat(ids(getJson(rest, all + "&position=TE"))).containsExactly(te);
        assertThat(ids(getJson(rest, all + "&q=jamarr"))).as("the apostrophe is dropped").containsExactly(wr);
        assertThat(ids(getJson(rest, all + "&q=FILTER&position=WR"))).containsExactly(wr);
        assertThat(ids(getJson(rest, all + "&q=nobody"))).isEmpty();
    }

    /** A row is locked once its game has kicked off, whether or not the job has locked it yet. */
    @Test
    void aRowIsLockedOnceItsGameHasKickedOff() {
        long kickedOff = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(1)));
        long upcoming = game(WEEK, mia, bal, NOW.plus(Duration.ofHours(30)));
        long playing = player("Playing Receiver", "WR", buf);
        long waiting = player("Waiting Receiver", "WR", mia);
        store(WEEK, new Proj(playing, kickedOff, buf, Map.of(StatKey.REC_YD, 60.0)),
                new Proj(waiting, upcoming, mia, Map.of(StatKey.REC_YD, 60.0)));
        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(rowOf(board, playing).get("locked").asBoolean()).as("kicked off, never locked by the job").isTrue();
        assertThat(rowOf(board, waiting).get("locked").asBoolean()).isFalse();
    }

    /** One provider's rows only, and the newest stored week of that provider's, not the oldest. */
    @Test
    void onlyTheConfiguredProvidersLatestStoredWeekIsServed() {
        long oldGame = game(WEEK - 1, buf, bal, NOW.minus(Duration.ofDays(9)));
        long game = game(WEEK, buf, bal, inDays(2));
        long lastWeek = player("Last Week Receiver", "WR", buf);
        long thisWeek = player("This Week Receiver", "WR", buf);
        long other = player("Other Method Receiver", "WR", buf);
        store(WEEK - 1, new Proj(lastWeek, oldGame, buf, Map.of(StatKey.REC_YD, 90.0)));
        store(WEEK, new Proj(thisWeek, game, buf, Map.of(StatKey.REC_YD, 60.0)));
        // Another method's row in the same week: the line query must filter on provider. (Its
        // week lookup is pinned by anotherProvidersNewerWeekDoesNotHideOurOlderRows.)
        storeAnotherProvidersRow(WEEK, other, game);

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(ids(board)).containsExactly(thisWeek);
        assertThat(board.get("source").get("id").asString()).isEqualTo(provider.source().id());
    }

    /** A team whose only game of the week was dropped from the schedule is on a bye. */
    @Test
    void aTeamWhoseOnlyGameWasDelistedIsOnABye() {
        long game = game(WEEK, buf, bal, inDays(2));
        long dropped = game(WEEK, mia, bal, inDays(2));
        jdbc.update("UPDATE games SET delisted_at = now() WHERE id = ?", dropped);
        long projected = player("Bye Check Projected", "WR", buf);
        long stranded = player("Bye Check Stranded", "WR", mia);
        store(WEEK, new Proj(projected, game, buf, Map.of(StatKey.REC_YD, 60.0)));
        roster(projected, buf, "ACT");
        roster(stranded, mia, "ACT");
        assertThat(getJson(rest, detailPath(stranded, 1)).get("state").asString()).isEqualTo("BYE");
    }

    /** Under four games of history a line is LIMITED; at four it is ESTABLISHED. */
    @Test
    void fourGamesOfHistoryMakeALineEstablished() {
        long game = game(WEEK, buf, bal, inDays(2));
        long thin = player("Thin History", "WR", buf);
        long deep = player("Deep History", "WR", buf);
        store(WEEK, new Proj(thin, game, buf, Map.of(StatKey.REC_YD, 60.0), 3),
                new Proj(deep, game, buf, Map.of(StatKey.REC_YD, 60.0), 4));
        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(rowOf(board, thin).get("history").asString()).isEqualTo("LIMITED");
        assertThat(rowOf(board, deep).get("history").asString()).isEqualTo("ESTABLISHED");
    }

    // ------------------------------------------------------------------ the envelope

    /**
     * The week, the data and the feeds behind a board, none of them derived from what the member
     * asked for. The newest line here is an Out player's, so it is not on the board: a version
     * that read the envelope off the ranked rows, or off the filtered page, takes an older line's
     * values instead.
     */
    @Test
    void theEnvelopeNamesTheWeekTheDataAndTheFeeds() {
        long game = game(WEEK, buf, bal, inDays(2));
        long early = player("Early Data Receiver", "WR", buf);
        long newest = player("Newest Data Receiver", "WR", buf);
        long oldest = player("Oldest Data Receiver", "WR", buf);
        store(WEEK,
                new Proj(early, game, buf, Map.of(StatKey.REC_YD, 60.0), 4, new SeasonWeek(SEASON, 1)),
                new Proj(newest, game, buf, Map.of(StatKey.REC_YD, 60.0), 4, new SeasonWeek(SEASON, 2)),
                new Proj(oldest, game, buf, Map.of(StatKey.REC_YD, 60.0), 4, new SeasonWeek(SEASON - 1, 18)));
        roster(newest, buf, "ACT");
        injury(newest, buf, "Out");
        generatedAt(early, NOW.minus(Duration.ofHours(5)));
        generatedAt(newest, NOW.minus(Duration.ofHours(1)));
        generatedAt(oldest, NOW.minus(Duration.ofHours(9)));
        // Each feed's newest success; a skipped or failed run, however recent, read nothing.
        pull(RosterWeekIngestor.SOURCE, "SUCCESS", NOW.minus(Duration.ofHours(10)));
        pull(RosterWeekIngestor.SOURCE, "SUCCESS", NOW.minus(Duration.ofHours(3)));
        pull(RosterWeekIngestor.SOURCE, "SKIPPED", NOW.minus(Duration.ofHours(1)));
        pull(InjuryReportIngestor.SOURCE, "SUCCESS", NOW.minus(Duration.ofHours(5)));
        pull(InjuryReportIngestor.SOURCE, "FAILED", NOW.minus(Duration.ofMinutes(30)));

        for (String filter : List.of("", "&position=QB", "&q=nobody")) {
            JsonNode board = getJson(rest, BOARD + "?profileId=1" + filter);
            assertThat(board.get("state").asString()).as(filter).isEqualTo("READY");
            assertThat(board.get("season").asInt()).as("season, %s", filter).isEqualTo(SEASON);
            assertThat(board.get("week").asInt()).as("week, %s", filter).isEqualTo(WEEK);
            assertThat(board.get("dataThrough").get("season").asInt()).as("dataThrough, %s", filter)
                    .isEqualTo(SEASON);
            assertThat(board.get("dataThrough").get("week").asInt()).as("dataThrough, %s", filter).isEqualTo(2);
            assertThat(Instant.parse(board.get("generatedAt").asString())).as("generatedAt, %s", filter)
                    .isEqualTo(NOW.minus(Duration.ofHours(1)));
            assertThat(Instant.parse(board.get("availabilityAsOf").asString())).as("availabilityAsOf, %s", filter)
                    .isEqualTo(NOW.minus(Duration.ofHours(5)));
        }
    }

    /**
     * One feed's freshness says nothing about the other's: with either never having succeeded the
     * board does not know how current "who is out" is, and says null rather than the other's time.
     */
    @Test
    void availabilityAsOfIsNullUnlessBothFeedsHaveSucceeded() {
        long game = game(WEEK, buf, bal, inDays(2));
        store(WEEK, new Proj(player("As Of Receiver", "WR", buf), game, buf, Map.of(StatKey.REC_YD, 60.0)));
        String path = BOARD + "?profileId=1";
        assertThat(getJson(rest, path).get("availabilityAsOf").isNull()).as("nothing has ever run").isTrue();

        pull(RosterWeekIngestor.SOURCE, "SUCCESS", NOW.minus(Duration.ofHours(2)));
        assertThat(getJson(rest, path).get("availabilityAsOf").isNull()).as("only the roster feed").isTrue();

        pull(InjuryReportIngestor.SOURCE, "SKIPPED", NOW.minus(Duration.ofHours(1)));
        pull(InjuryReportIngestor.SOURCE, "FAILED", NOW.minus(Duration.ofMinutes(10)));
        assertThat(getJson(rest, path).get("availabilityAsOf").isNull()).as("skipped and failed are no pull")
                .isTrue();

        pull(InjuryReportIngestor.SOURCE, "SUCCESS", NOW.minus(Duration.ofMinutes(30)));
        assertThat(Instant.parse(getJson(rest, path).get("availabilityAsOf").asString()))
                .as("both have succeeded: the older of the two").isEqualTo(NOW.minus(Duration.ofHours(2)));
    }

    /**
     * Who the board left out, by kind, for the position asked and ignoring the search -- and in
     * agreement with what each player's own page says. The roster here has every kind of player the
     * count must include or skip: a reserve player and a released one (stored, not ranked); rookies
     * with no history; a whole bye team carried from the week before; a player traded off that
     * team into one that plays (counted once, on the team that plays); and ones the job would
     * never project (practice squad, a kicker).
     */
    @Test
    void excludedCountsWhoTheBoardLeftOutAndWhyAndAgreesWithEachPlayersOwnPage() {
        long game = game(WEEK, buf, bal, inDays(2)); // BUF and BAL play; MIA is on its bye
        long ranked = player("Ranked Receiver", "WR", buf);
        long questionable = player("Questionable Receiver", "WR", bal);
        long outWr = player("Out Receiver", "WR", buf);
        long reserveWr = player("Reserve Receiver", "WR", bal);
        long cutWr = player("Cut Receiver", "WR", buf);
        long outQb = player("Out Quarterback", "QB", buf);
        store(WEEK, List.of(ranked, questionable, outWr, reserveWr, cutWr, outQb).stream()
                .map(id -> new Proj(id, game, buf, Map.of(StatKey.REC_YD, 50.0 + id % 7))).toArray(Proj[]::new));
        roster(ranked, buf, "ACT");
        roster(questionable, bal, "ACT");
        injury(questionable, bal, "Questionable");
        roster(outWr, buf, "ACT");
        injury(outWr, buf, "Out");
        roster(reserveWr, bal, "RES");
        roster(cutWr, buf, "CUT");
        roster(outQb, buf, "ACT");
        injury(outQb, buf, "Out");

        // On a team that plays, rostered, no line, never played: NO_HISTORY.
        long rookieWr = player("Rookie Receiver", "WR", buf);
        long rookieTe = player("Rookie Tight End", "TE", bal);
        long traded = player("Traded Receiver", "WR", buf);
        long squadWr = player("Practice Squad Receiver", "WR", buf);
        roster(rookieWr, buf, "ACT");
        roster(rookieTe, bal, "ACT");
        roster(WEEK - 1, traded, mia, "ACT"); // last on the team now on its bye ...
        roster(WEEK, traded, buf, "ACT");     // ... and this week on one that plays
        roster(squadWr, buf, "DEV");          // not a candidate: never projected, so never "left out"
        // Has history, no line: neither of those two (his own page says UNAVAILABLE), and the
        // fourth count, so that he is not in none of them.
        long allen = seeded.allen();
        roster(allen, buf, "ACT");
        // MIA's players, carried from the last week its roster was published.
        long byeWr1 = player("Bye Receiver One", "WR", mia);
        long byeWr2 = player("Bye Receiver Two", "WR", mia);
        long byeRb = player("Bye Reserve Back", "RB", mia);
        long byeQb = player("Bye Quarterback", "QB", mia);
        long byeSquad = player("Bye Practice Squad", "WR", mia);
        long byeKicker = player("Bye Kicker", "K", mia);
        roster(WEEK - 1, byeWr1, mia, "ACT");
        roster(WEEK - 1, byeWr2, mia, "ACT");
        roster(WEEK - 1, byeRb, mia, "RES");
        roster(WEEK - 1, byeQb, mia, "ACT");
        roster(WEEK - 1, byeSquad, mia, "DEV");
        roster(WEEK - 1, byeKicker, mia, "ACT");

        // The board's counts, by position asked ({unavailable, noHistory, bye, notProjected}). The one
        // not projected is the quarterback with history, so only the all-position and QB counts hold him.
        Map<String, List<Integer>> expected = Map.of(
                "", List.of(4, 3, 4, 1),
                "&position=WR", List.of(3, 2, 2, 0),
                "&position=QB", List.of(1, 0, 1, 1),
                "&position=TE", List.of(0, 1, 0, 0),
                "&position=RB", List.of(0, 0, 1, 0),
                "&q=nobody", List.of(4, 3, 4, 1),
                "&position=WR&q=zzz", List.of(3, 2, 2, 0));
        expected.forEach((filter, counts) -> {
            JsonNode excluded = getJson(rest, BOARD + "?profileId=1" + filter).get("excluded");
            assertThat(List.of(excluded.get("unavailable").asInt(), excluded.get("noHistory").asInt(),
                    excluded.get("bye").asInt(), excluded.get("notProjected").asInt()))
                    .as("excluded, filter '%s'", filter).isEqualTo(counts);
        });
        assertThat(ids(getJson(rest, BOARD + "?profileId=1&q=nobody"))).as("the search still narrows the page")
                .isEmpty();

        // Everyone rostered who has no line -- the job's candidates and the ones it never projects --
        // by his own page. The board's two counts are exactly the pages that say BYE and NO_HISTORY:
        // a practice-squad player and a kicker are not "bye" or "no history", they are not candidates.
        Map<Long, String> pages = Map.ofEntries(
                Map.entry(rookieWr, "NO_HISTORY"), Map.entry(rookieTe, "NO_HISTORY"),
                Map.entry(traded, "NO_HISTORY"), Map.entry(byeWr1, "BYE"), Map.entry(byeWr2, "BYE"),
                Map.entry(byeRb, "BYE"), Map.entry(byeQb, "BYE"), Map.entry(allen, "UNAVAILABLE"),
                Map.entry(squadWr, "NOT_ROSTERED"), Map.entry(byeSquad, "NOT_ROSTERED"),
                Map.entry(byeKicker, "UNAVAILABLE"));
        pages.forEach((id, state) -> assertThat(getJson(rest, detailPath(id, 1)).get("state").asString())
                .as("player %d", id).isEqualTo(state));
        JsonNode all = getJson(rest, BOARD + "?profileId=1").get("excluded");
        assertThat(all.get("bye").asInt()).isEqualTo((int) pages.values().stream().filter("BYE"::equals).count());
        assertThat(all.get("noHistory").asInt())
                .isEqualTo((int) pages.values().stream().filter("NO_HISTORY"::equals).count());
        // The fourth count is the pages that can only say UNAVAILABLE for a candidate: all of them
        // but the kicker, whom the job never projects at all.
        assertThat(all.get("notProjected").asInt()).isEqualTo((int) pages.entrySet().stream()
                .filter(page -> "UNAVAILABLE".equals(page.getValue()) && page.getKey() != byeKicker).count());
        // The stored-but-unranked keep their line on their own page.
        for (long id : List.of(outWr, reserveWr, cutWr, outQb)) {
            assertThat(getJson(rest, detailPath(id, 1)).get("state").asString()).as("player %d", id)
                    .isEqualTo("PROJECTED");
        }
    }

    /**
     * "No history" is the job's rule -- regular-season games before the target week -- and not
     * "never played". A rookie whose debut has been ingested while the week is still being played
     * stays counted: the job did not project him and his only game is not before the week. A
     * player with only a playoff game is counted, a zero-stat appearance is a game, and a kicker is
     * not a "no history" player at all (v1 projects four positions).
     */
    @Test
    void noHistoryIsTheJobsRuleAndNotNeverPlayed() {
        long thursday = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(20))); // played, its stats are in
        long sunday = game(WEEK, mia, bal, inDays(2));                         // not yet: holds the week open
        long lastSeason = game(SEASON - 1, 5, buf, bal, NOW.minus(Duration.ofDays(300)));
        long playoff = playoffGame(SEASON - 1, 18, "WC", buf, bal);
        long projected = player("History Projected", "WR", mia);
        store(WEEK, new Proj(projected, sunday, mia, Map.of(StatKey.REC_YD, 60.0)));
        roster(projected, mia, "ACT");

        long debut = player("Debut Rookie", "WR", buf);
        long playoffOnly = player("Playoff Only Receiver", "WR", buf);
        long veteran = player("Veteran Receiver", "WR", buf);
        long zeroGame = player("Zero Stat Veteran", "WR", buf);
        long kicker = player("Placekicker", "K", buf);
        for (long id : List.of(debut, playoffOnly, veteran, zeroGame, kicker)) {
            roster(id, buf, "ACT");
        }
        statLine(debut, thursday, buf);
        statLine(playoffOnly, playoff, buf);
        statLine(veteran, lastSeason, buf);
        appearance(zeroGame, lastSeason, buf);

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).isEqualTo("READY");
        assertThat(board.get("week").asInt()).as("Thursday's stats are in, Sunday's are not").isEqualTo(WEEK);
        assertThat(board.get("excluded").get("noHistory").asInt())
                .as("the debut already played, and the playoff-only player").isEqualTo(2);
        assertThat(board.get("excluded").get("bye").asInt()).isZero();
        assertThat(board.get("excluded").get("unavailable").asInt()).isZero();
        assertThat(board.get("excluded").get("notProjected").asInt())
                .as("the veteran with a stat line and the one with only an appearance: history, no line")
                .isEqualTo(2);
        Map<Long, String> pages = Map.of(debut, "NO_HISTORY", playoffOnly, "NO_HISTORY",
                veteran, "UNAVAILABLE", zeroGame, "UNAVAILABLE", kicker, "UNAVAILABLE");
        pages.forEach((id, state) -> assertThat(getJson(rest, detailPath(id, 1)).get("state").asString())
                .as("player %d", id).isEqualTo(state));
    }

    /**
     * The job fails its whole run on a corrupt history (two games in one week) and says so; a
     * request must not turn one player's data fault into a 500 for the whole board. The count that
     * needed the history is unknown -- null, not zero -- the fault is logged by name, and
     * everything that does not need it is still served.
     */
    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void aCorruptHistoryMakesTheCountUnknownAndNotTheBoardAnError(CapturedOutput output) {
        long sunday = game(WEEK, buf, bal, inDays(2));
        long one = game(SEASON - 1, 5, buf, bal, NOW.minus(Duration.ofDays(300)));
        long two = game(SEASON - 1, 5, mia, bal, NOW.minus(Duration.ofDays(300))); // the same week
        long projected = player("Corrupt Case Projected", "WR", buf);
        store(WEEK, new Proj(projected, sunday, buf, Map.of(StatKey.REC_YD, 60.0)));
        roster(projected, buf, "ACT");
        long corrupt = player("Two Games One Week", "WR", buf);
        long rookie = player("Honest Rookie", "WR", bal);
        long onBye = player("Bye Player", "WR", mia);
        roster(corrupt, buf, "ACT");
        roster(rookie, bal, "ACT");
        roster(WEEK - 1, onBye, mia, "ACT");
        statLine(corrupt, one, buf);
        statLine(corrupt, two, mia);

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("state").asString()).isEqualTo("READY");
        assertThat(ids(board)).as("the board is still served").containsExactly(projected);
        assertThat(board.get("excluded").get("noHistory").isNull()).as("not known, not zero").isTrue();
        assertThat(board.get("excluded").get("notProjected").isNull())
                .as("a difference with noHistory: unknown when it is, not a number built on a guess").isTrue();
        assertThat(board.get("excluded").get("bye").asInt()).as("needs no history").isEqualTo(1);
        assertThat(getJson(rest, detailPath(corrupt, 1)).get("state").asString())
                .as("his history cannot be read, so no reason is claimed").isEqualTo("UNAVAILABLE");
        assertThat(getJson(rest, detailPath(rookie, 1)).get("state").asString())
                .as("a page that asks only about him is unaffected").isEqualTo("NO_HISTORY");
        String gsis = jdbc.queryForObject("SELECT gsis_id FROM players WHERE id = ?", String.class, corrupt);
        assertThat(output.getAll()).as("the fault is logged by name").contains("history is corrupt")
                .contains(gsis).contains((SEASON - 1) + " week 5");

        // ...and once, not once per request: every member reading the board while the fault stands
        // would otherwise write the same line at their read limit.
        for (int i = 0; i < 3; i++) {
            getJson(rest, BOARD + "?profileId=1");
            getJson(rest, detailPath(corrupt, 1));
        }
        assertThat(StringUtils.countOccurrencesOf(output.getAll(), "history is corrupt"))
                .as("one WARN for one fault, however many requests meet it").isEqualTo(1);
    }

    /**
     * Where the week has no rows, or only its roster-less past, the envelope says what it does not
     * know. The board's one number that needs no roster, how many stored lines it declined to rank,
     * is still given; the two that need the roster are null and never zero. {@code season} and
     * {@code week} are the week being projected, and in a stale board the rows say their own.
     */
    @Test
    void whereTheWeekHasNoRowsOrNoRosterTheEnvelopeSaysWhatItDoesNotKnow() {
        // No week left: no season, no week, no data, and nobody left out of nothing.
        pullBoth(Duration.ofHours(4), Duration.ofHours(4));
        JsonNode none = getJson(rest, BOARD + "?profileId=1");
        assertThat(none.get("state").asString()).isEqualTo("NO_UPCOMING_WEEK");
        assertNothingServed(none);
        assertThat(none.get("season").isNull()).isTrue();
        assertThat(none.get("week").isNull()).isTrue();
        assertThat(none.get("rowsWeek").isNull()).as("no rows, so no rows' week").isTrue();
        assertThat(none.get("excluded").get("unavailable").asInt()).isZero();
        assertThat(Instant.parse(none.get("availabilityAsOf").asString()))
                .as("the feeds' freshness does not depend on there being a week").isEqualTo(NOW.minus(Duration.ofHours(4)));

        // A week to project, nothing stored.
        clear();
        pullBoth(Duration.ofHours(4), Duration.ofHours(4));
        game(WEEK, buf, bal, inDays(2));
        JsonNode unavailable = getJson(rest, BOARD + "?profileId=1");
        assertThat(unavailable.get("state").asString()).isEqualTo("UNAVAILABLE");
        assertNothingServed(unavailable);
        assertThat(unavailable.get("season").asInt()).isEqualTo(SEASON);
        assertThat(unavailable.get("week").asInt()).isEqualTo(WEEK);

        // Tuesday: stats are in, the target is next week, the rows are last week's.
        clear();
        pullBoth(Duration.ofHours(4), Duration.ofHours(4));
        long played = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(30)));
        game(WEEK + 1, buf, bal, inDays(5));
        long kept = player("Stale Kept Receiver", "WR", buf);
        long out = player("Stale Out Receiver", "WR", buf);
        long reporter = player("Stale Reporting Receiver", "WR", bal);
        store(WEEK, new Proj(kept, played, buf, Map.of(StatKey.REC_YD, 60.0), 4, new SeasonWeek(SEASON, 1)),
                new Proj(out, played, buf, Map.of(StatKey.REC_YD, 60.0), 4, new SeasonWeek(SEASON, 2)));
        roster(out, buf, "ACT"); // the rows' week, WEEK: the week whose availability a stale board uses
        injury(out, buf, "Out");
        jdbc.update("""
                INSERT INTO player_game_stats (player_id, game_id, season, week, team_id, snap_pct, rec, rec_yd)
                SELECT ?, ?, g.season, g.week, ?, 85.50, 4, 40 FROM games g WHERE g.id = ?
                """, reporter, played, bal, played);
        JsonNode stale = getJson(rest, BOARD + "?profileId=1");
        assertThat(stale.get("state").asString()).isEqualTo("STALE");
        assertThat(stale.get("season").asInt()).isEqualTo(SEASON);
        assertThat(stale.get("week").asInt()).as("the week being projected").isEqualTo(WEEK + 1);
        assertThat(stale.get("rowsWeek").asInt()).as("the week the rows are for, at the envelope").isEqualTo(WEEK);
        assertThat(getJson(rest, BOARD + "?profileId=1&q=nobody").get("rowsWeek").asInt())
                .as("still known when a search leaves the page empty").isEqualTo(WEEK);
        assertThat(rowOf(stale, kept).get("week").asInt()).as("the rows' own week").isEqualTo(WEEK);
        assertThat(List.of(rowOf(stale, kept).get("rank").asInt(), rowOf(stale, kept).get("positionRank").asInt()))
                .as("a stale board places its rows too: the Out receiver beside him has no place").containsExactly(1, 1);
        JsonNode keptPage = getJson(rest, detailPath(kept, 1));
        assertThat(keptPage.get("state").asString()).isEqualTo("STALE");
        assertThat(keptPage.get("projection").get("rank").asInt()).as("and so does his own page").isEqualTo(1);
        assertThat(getJson(rest, detailPath(out, 1)).get("projection").get("rank").isNull()).isTrue();
        assertThat(stale.get("dataThrough").get("week").asInt()).isEqualTo(2);
        assertThat(Instant.parse(stale.get("generatedAt").asString())).isEqualTo(NOW);
        assertThat(stale.get("excluded").get("unavailable").asInt()).isEqualTo(1);
        assertThat(stale.get("excluded").get("noHistory").isNull()).isTrue();
        assertThat(stale.get("excluded").get("bye").isNull()).isTrue();
        assertThat(stale.get("excluded").get("notProjected").isNull()).isTrue();

        // The target week itself, every game of it over 48 hours old.
        clear();
        long old = game(WEEK, buf, bal, NOW.minus(Duration.ofHours(48)));
        game(WEEK, mia, bal, NOW.minus(Duration.ofHours(40))); // unreported: holds the week
        long oldOut = player("Old Out Receiver", "WR", buf);
        store(WEEK, new Proj(oldOut, old, buf, Map.of(StatKey.REC_YD, 60.0)));
        roster(oldOut, buf, "ACT");
        injury(oldOut, buf, "Out");
        JsonNode old48 = getJson(rest, BOARD + "?profileId=1");
        assertThat(old48.get("state").asString()).isEqualTo("STALE");
        assertThat(old48.get("week").asInt()).isEqualTo(WEEK);
        assertThat(old48.get("rowsWeek").asInt()).as("the target week's own rows").isEqualTo(WEEK);
        assertThat(old48.get("excluded").get("unavailable").asInt()).isEqualTo(1);
        assertThat(old48.get("excluded").get("noHistory").isNull()).as("not the week being played").isTrue();
        assertThat(old48.get("excluded").get("bye").isNull()).isTrue();
        assertThat(old48.get("excluded").get("notProjected").isNull()).isTrue();
    }

    private static void assertNothingServed(JsonNode board) {
        assertThat(board.get("dataThrough").isNull()).as("dataThrough with no rows").isTrue();
        assertThat(board.get("generatedAt").isNull()).as("generatedAt with no rows").isTrue();
        assertThat(board.get("page").get("content")).isEmpty();
        assertThat(board.get("excluded").get("noHistory").isNull()).as("noHistory is unknown, not zero").isTrue();
        assertThat(board.get("excluded").get("bye").isNull()).as("bye is unknown, not zero").isTrue();
        assertThat(board.get("excluded").get("notProjected").isNull()).as("notProjected is unknown, not zero")
                .isTrue();
        assertThat(board.get("rowsWeek").isNull()).as("no row is stored or none is readable").isTrue();
    }

    // ------------------------------------------------------------------ query safety

    /** §8: every parameter is validated or bound; hostile values change nothing and break nothing. */
    @Test
    void hostileOrMalformedParametersAreRefusedOrInertAndTheTablesSurvive() {
        long game = game(WEEK, buf, bal, inDays(2));
        long wr = player("Safe Receiver", "WR", buf);
        store(WEEK, new Proj(wr, game, buf, Map.of(StatKey.REC_YD, 60.0)));
        long before = count("player_week_projection");

        ResponseEntity<String> position = rest.getForEntity(UriComponentsBuilder.fromPath(BOARD)
                .queryParam("profileId", 1).queryParam("position", "K' OR 1=1--").toUriString(), String.class);
        assertThat(position.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(position.getBody()).contains("allowed: QB, RB, WR, TE");

        ResponseEntity<String> needle = rest.getForEntity(UriComponentsBuilder.fromPath(BOARD)
                .queryParam("profileId", 1).queryParam("q", "x'); DROP TABLE players;--").toUriString(),
                String.class);
        assertThat(needle.getStatusCode()).isEqualTo(HttpStatus.OK);

        for (String bad : List.of("size=5000", "size=0", "page=-1", "q=" + "x".repeat(61), "profileId=abc")) {
            String query = bad.startsWith("profileId") ? bad : "profileId=1&" + bad;
            assertThat(status(rest, BOARD + "?" + query)).as(query).isEqualTo(400);
        }
        assertThat(status(rest, BOARD)).as("no profileId").isEqualTo(400);
        assertThat(status(rest, detailPath(wr, 1).replace("profileId=1", "profileId=abc"))).isEqualTo(400);
        assertThat(status(rest, "/api/v1/players/abc/projection?profileId=1")).isEqualTo(400);
        assertThat(status(rest, BOARD + "?profileId=1&size=" + PageResponse.MAX_SIZE)).isEqualTo(200);

        assertThat(jdbc.queryForObject("SELECT to_regclass('public.players') IS NOT NULL", Boolean.class)).isTrue();
        assertThat(count("player_week_projection")).isEqualTo(before);
    }

    // ------------------------------------------------------------------ the two older checks, moved here

    /** Two presets differ only in what a catch is worth; the stored line is untouched by asking. */
    @Test
    void aStoredProjectionScoresUnderTheSelectedRulesWithoutChangingTheRawLine() {
        long game = game(WEEK, buf, bal, inDays(2));
        store(WEEK, new Proj(seeded.allen(), game, buf, Map.of(StatKey.REC, 4.0), 3));

        JsonNode half = getJson(rest, detailPath(seeded.allen(), ApiFixture.Seeded.HALF_PPR));
        JsonNode full = getJson(rest, detailPath(seeded.allen(), ApiFixture.Seeded.FULL_PPR));
        assertThat(full.get("projection").get("points").asDouble()
                - half.get("projection").get("points").asDouble()).isEqualTo(2);
        assertThat(half.get("projection").get("history").asString()).isEqualTo("LIMITED");
        assertThat(jdbc.queryForObject("SELECT rec FROM player_week_projection WHERE player_id=?",
                Double.class, seeded.allen())).isEqualTo(4);
    }

    // ------------------------------------------------------------------ a line's place and its usage

    /**
     * A place belongs to the week, not to the page: asking for one position, searching a name or
     * taking a later page must not renumber anyone, or "WR2" would read as "WR1" the moment a member
     * filtered. The Out receiver has the best total of the week, no place, and no row on the board;
     * his own page keeps his line and says he has none.
     */
    @Test
    void aLinesPlaceIsTheWeeksAndNoFilterSearchOrPageRenumbersIt() {
        long game = game(WEEK, buf, bal, inDays(2));
        long qb = player("Place Quarterback", "QB", buf);
        long wrOne = player("Place Receiver One", "WR", buf);
        long wrTwo = player("Place Receiver Two", "WR", buf);
        long te = player("Place Tight End", "TE", buf);
        long out = player("Place Out Receiver", "WR", buf);
        store(WEEK, new Proj(qb, game, buf, Map.of(StatKey.PASS_YD, 300.0)),        // 12
                new Proj(wrOne, game, buf, Map.of(StatKey.REC_YD, 90.0)),            // 9
                new Proj(te, game, buf, Map.of(StatKey.REC_YD, 60.0)),               // 6
                new Proj(wrTwo, game, buf, Map.of(StatKey.REC_YD, 40.0)),            // 4
                new Proj(out, game, buf, Map.of(StatKey.REC_YD, 200.0)));            // 20, and Out
        for (long id : List.of(qb, wrOne, wrTwo, te, out)) {
            roster(id, buf, "ACT");
        }
        injury(out, buf, "Out");

        Map<Long, List<Integer>> places = Map.of(qb, List.of(1, 1), wrOne, List.of(2, 1), te, List.of(3, 1),
                wrTwo, List.of(4, 2));
        for (String filter : List.of("", "&position=WR", "&position=QB&q=", "&q=Receiver", "&q=Two",
                "&size=1&page=3", "&position=WR&size=1&page=1")) {
            JsonNode board = getJson(rest, BOARD + "?profileId=1" + filter);
            assertThat(board.get("page").get("content")).as("filter '%s'", filter).isNotEmpty();
            for (JsonNode row : board.get("page").get("content")) {
                long id = row.get("playerId").asLong();
                assertThat(List.of(row.get("rank").asInt(), row.get("positionRank").asInt()))
                        .as("player %d under filter '%s'", id, filter).isEqualTo(places.get(id));
            }
        }
        assertThat(ids(getJson(rest, BOARD + "?profileId=1"))).as("the Out receiver is not on the board")
                .doesNotContain(out);

        for (Map.Entry<Long, List<Integer>> place : places.entrySet()) {
            JsonNode page = getJson(rest, detailPath(place.getKey(), 1)).get("projection");
            assertThat(List.of(page.get("rank").asInt(), page.get("positionRank").asInt()))
                    .as("his own page says what the board says, player %d", place.getKey())
                    .isEqualTo(place.getValue());
        }
        JsonNode outPage = getJson(rest, detailPath(out, 1));
        assertThat(outPage.get("state").asString()).as("his line is kept").isEqualTo("PROJECTED");
        assertThat(outPage.get("projection").get("rank").isNull()).as("he has no place").isTrue();
        assertThat(outPage.get("projection").get("positionRank").isNull()).isTrue();
    }

    /** A place is a function of the ruleset the line is scored under: catches reorder two receivers. */
    @Test
    void aLinesPlaceFollowsTheRulesetItIsScoredUnder() {
        long game = game(WEEK, buf, bal, inDays(2));
        long catcher = player("Place Catcher", "WR", buf);
        long deep = player("Place Deep Threat", "WR", buf);
        store(WEEK, new Proj(catcher, game, buf, Map.of(StatKey.REC, 10.0, StatKey.REC_YD, 60.0)), // 6 | 16
                new Proj(deep, game, buf, Map.of(StatKey.REC, 2.0, StatKey.REC_YD, 90.0)));        // 9 | 11

        JsonNode standard = getJson(rest, BOARD + "?profileId=" + ApiFixture.Seeded.STANDARD);
        JsonNode full = getJson(rest, BOARD + "?profileId=" + ApiFixture.Seeded.FULL_PPR);
        assertThat(rowOf(standard, deep).get("rank").asInt()).isEqualTo(1);
        assertThat(rowOf(standard, catcher).get("rank").asInt()).isEqualTo(2);
        assertThat(rowOf(full, catcher).get("rank").asInt()).isEqualTo(1);
        assertThat(rowOf(full, deep).get("rank").asInt()).isEqualTo(2);
        assertThat(getJson(rest, detailPath(catcher, ApiFixture.Seeded.FULL_PPR)).get("projection").get("rank")
                .asInt()).as("the player's page agrees under the same ruleset").isEqualTo(1);
    }

    /**
     * Usage is the volume the line was projected from, as stored: it is served for display and no
     * ruleset reads it, so two different volumes with one stat line score the same.
     */
    @Test
    void usageIsTheStoredVolumeAndNoRulesetScoresIt() {
        long game = game(WEEK, buf, bal, inDays(2));
        long wr = player("Usage Receiver", "WR", buf);
        store(WEEK, new Proj(wr, game, buf, Map.of(StatKey.REC_YD, 60.0)));
        String update = "UPDATE player_week_projection SET pass_att = ?, rush_att = ?, targets = ? WHERE player_id = ?";

        jdbc.update(update, 0.0, 12.5, 7.25, wr);
        JsonNode first = rowOf(getJson(rest, BOARD + "?profileId=1"), wr);
        assertThat(first.get("usage").get("passAtt").asDouble()).isEqualTo(0.0);
        assertThat(first.get("usage").get("rushAtt").asDouble()).isEqualTo(12.5);
        assertThat(first.get("usage").get("targets").asDouble()).isEqualTo(7.25);
        assertThat(getJson(rest, detailPath(wr, 1)).get("projection").get("usage")).as("the same on his page")
                .isEqualTo(first.get("usage"));

        jdbc.update(update, 31.5, 3.0, 11.0, wr);
        JsonNode second = rowOf(getJson(rest, BOARD + "?profileId=1"), wr);
        assertThat(second.get("usage").get("passAtt").asDouble()).isEqualTo(31.5);
        assertThat(second.get("points")).as("the volume moved, the points did not").isEqualTo(first.get("points"));
        assertThat(second.get("parts")).as("and no part of the explanation mentions it").isEqualTo(first.get("parts"));
    }

    // ------------------------------------------------------------------ this week, and why

    /**
     * The usual points, what each signal is worth and what rounding left over add up to the points shown, to
     * the cent, under every preset and a member's own rules with two bonuses. The bonuses are placed to be lost
     * and won on the way: 104 rushing yards is 98.8 after the line, 116.2 after a teammate's work, 98.8 again after
     * his role and 100.7 in the end. (The job never gives one man a teammate's work and a role. The sum holds if it did.)
     */
    @Test
    void theReasonsAddUpToThePointsUnderEveryPresetAndACustomRulesetWithBonuses() {
        long bonuses = ownedProfile(memberId, "Bonuses", """
                {"version":1,"base":{"rush_yd":0.1,"rush_td":6,"rec":0.33,"rec_yd":0.1,"fum_lost":-2},
                 "bonuses":[{"stat":"rush_yd","gte":100,"points":3},{"stat":"rec_yd","gte":25,"points":1.5}]}
                """);
        long game = game(WEEK, buf, bal, inDays(2));
        long runner = player("Every Signal", "RB", buf);
        long starter = player("The Man Ahead", "RB", buf);
        store(WEEK, new Proj(runner, game, buf, Map.of(StatKey.RUSH_YD, 104.0, StatKey.RUSH_TD, 0.7,
                StatKey.REC, 3.3, StatKey.REC_YD, 24.9, StatKey.FUM_LOST, 0.1)));
        signal(runner, game, "EPA", 1.02, "epa_per_play = 0.31, typical_epa = 0.12");
        signal(runner, game, "TEAMMATE", 1.2, "teammate_id = " + starter + ", listed = 'OUT'");
        signal(runner, game, "ROLE", 0.85, "chances_ratio = 0.7");
        signal(runner, game, "BACK", 0.99, "missed_week = 2, listed = 'DOUBTFUL'");
        signal(runner, game, "WEATHER", 0.99, "issued_at = '2030-11-20T11:00:00Z', temp = 31, wind = 18");
        signal(runner, game, "LINE", 0.95, "team_points = 14.75, recent_team_points = 23.1");
        double[] steps = {1, 0.95, 0.95 * 0.99, 0.95 * 0.99 * 0.99, 0.95 * 0.99 * 0.99 * 1.2,
                0.95 * 0.99 * 0.99 * 1.2 * 0.85, 0.95 * 0.99 * 0.99 * 1.2 * 0.85 * 1.02};

        for (long profile : List.of(ApiFixture.Seeded.STANDARD, ApiFixture.Seeded.HALF_PPR,
                ApiFixture.Seeded.FULL_PPR, ApiFixture.Seeded.TE_PREMIUM, seeded.centuryProfile(), bonuses)) {
            JsonNode row = rowOf(getJson(rest, BOARD + "?profileId=" + profile), runner);
            assertThat(getJson(rest, detailPath(runner, profile)).get("projection")).as("one row on both routes")
                    .isEqualTo(row);
            double[] scores = Arrays.stream(steps).map(times -> unroundedPoints(runner, profile, times)).toArray();

            assertThat(row.get("points").asDouble()).as("profile %d", profile)
                    .isEqualTo(ScoringEngine.roundForDisplay(scores[6]));
            assertThat(row.get("usual").asDouble()).isEqualTo(ScoringEngine.roundForDisplay(scores[0]));
            JsonNode reasons = row.get("reasons");
            assertThat(reasons.valueStream().map(reason -> reason.get("signal").asString()))
                    .as("the order they are applied in, whatever order they were stored in")
                    .containsExactly("LINE", "WEATHER", "BACK", "TEAMMATE", "ROLE", "EPA");
            BigDecimal sum = row.get("usual").decimalValue().add(row.get("other").decimalValue());
            for (int i = 0; i < 6; i++) {
                assertThat(reasons.get(i).get("points").asDouble()).as("profile %d, reason %d", profile, i)
                        .isEqualTo(ScoringEngine.roundForDisplay(scores[i + 1] - scores[i]));
                sum = sum.add(reasons.get(i).get("points").decimalValue());
            }
            assertThat(sum).as("profile %d: %s", profile, row).isEqualByComparingTo(row.get("points").decimalValue());
            assertThat(Math.abs(row.get("other").asDouble())).as("only rounding, half a cent a number").isLessThan(0.04);
            assertThat(ScoringEngine.roundForDisplay(partsPlusReachedBonuses(row)))
                    .as("the stats shown are this week's too").isEqualTo(row.get("points").asDouble());
        }
        JsonNode paid = rowOf(getJson(rest, BOARD + "?profileId=" + bonuses), runner).get("reasons");
        assertThat(paid.get(0).get("points").asDouble()).as("the line loses him the 3").isLessThan(-3);
        assertThat(paid.get(3).get("points").asDouble()).as("and the extra work wins back both").isGreaterThan(4.5);
        assertThat(paid.get(4).get("points").asDouble()).as("his role loses both again").isLessThan(-4.5);
        assertThat(paid.get(5).get("points").asDouble()).as("and his EPA wins back the 3").isBetween(3.0, 4.5);
    }

    /** What each number was made from, so a screen can say it in words. */
    @Test
    void aReasonCarriesWhatItWasMadeFrom() {
        long game = game(WEEK, buf, bal, inDays(2));
        long wr = player("Wet Receiver", "WR", buf);
        long qb = player("Absent Quarterback", "QB", buf);
        store(WEEK, new Proj(wr, game, buf, Map.of(StatKey.REC_YD, 100.0)),
                new Proj(qb, game, buf, Map.of(StatKey.PASS_YD, 250.0)));
        signal(wr, game, "LINE", 0.9, "team_points = 14.75, recent_team_points = 23.1");
        signal(wr, game, "WEATHER", 0.9, "issued_at = '2030-11-20T11:00:00Z', temp = 31, rain_chance = 40");
        signal(wr, game, "BACK", 0.9, "missed_week = 2, listed = 'DOUBTFUL'");
        signal(wr, game, "TEAMMATE", 0.9, "teammate_id = " + qb + ", listed = 'OUT'");
        signal(wr, game, "ROLE", 0.9, "snap_share = 0.7, typical_snap_share = 0.62, snap_change = -0.1,"
                + " chances_ratio = 1.08");
        signal(wr, game, "EPA", 0.9, "epa_per_play = -0.31, typical_epa = 0.12");
        signal(qb, game, "ROLE", 1.1, "chances_ratio = 1.25");

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(Instant.parse(board.get("signalsAsOf").asString())).isEqualTo(NOW);
        assertThat(getJson(rest, detailPath(wr, 1)).get("signalsAsOf")).isEqualTo(board.get("signalsAsOf"));
        assertThat(rowOf(board, wr).get("reasons").valueStream().map(reason -> reason.get("inputs").toString()))
                .containsExactly("{\"teamPoints\":14.75,\"recentTeamPoints\":23.1}",
                        "{\"temp\":31,\"wind\":null,\"rainChance\":40,\"issuedAt\":\"2030-11-20T11:00:00Z\"}",
                        "{\"missedWeek\":2,\"status\":\"DOUBTFUL\"}",
                        "{\"playerId\":" + qb + ",\"name\":\"Absent Quarterback\",\"position\":\"QB\","
                                + "\"status\":\"OUT\"}",
                        "{\"snapShare\":0.7,\"typicalSnapShare\":0.62,\"snapChange\":-0.1,\"chancesRatio\":1.08}",
                        "{\"perPlay\":-0.31,\"typical\":0.12}");
        assertThat(rowOf(board, qb).get("reasons").get(0).get("inputs").toString())
                .as("a quarterback's snaps do not count, which is not a share of 0")
                .isEqualTo("{\"snapShare\":null,\"typicalSnapShare\":null,\"snapChange\":null,\"chancesRatio\":1.25}");
        assertThat(names(rowOf(board, wr).get("reasons").get(0)))
                .containsExactly("signal", "points", "skipped", "inputs");
    }

    /** No line and no forecast: said, worth nothing, and nobody else's number is touched. */
    @Test
    void aSignalThatCouldNotBeWorkedOutSaysSoAndMovesNothing() {
        long game = game(WEEK, buf, bal, inDays(2));
        long wr = player("Unknown Weather", "WR", buf);
        store(WEEK, new Proj(wr, game, buf, Map.of(StatKey.REC_YD, 84.3)));
        for (var skipped : Map.of("LINE", "NO_LINE", "WEATHER", "NO_FORECAST", "ROLE", "GAMES_UNKNOWN")
                .entrySet()) {
            jdbc.update("""
                    INSERT INTO player_week_signal (season, week, provider, player_id, signal, game_id, rates, skipped,
                                                    generated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'week-signals-v2', ?, now())
                    """, SEASON, WEEK, provider.source().id(), wr, skipped.getKey(), game, skipped.getValue());
        }

        JsonNode row = rowOf(getJson(rest, BOARD + "?profileId=1"), wr);
        assertThat(row.get("reasons").toString()).isEqualTo("""
                [{"signal":"LINE","points":null,"skipped":"NO_LINE","inputs":null},\
                {"signal":"WEATHER","points":null,"skipped":"NO_FORECAST","inputs":null},\
                {"signal":"ROLE","points":null,"skipped":"GAMES_UNKNOWN","inputs":null}]""");
        assertThat(row.get("points").asDouble()).isEqualTo(8.43).isEqualTo(row.get("usual").asDouble());
        assertThat(row.get("other").asDouble()).isZero();
    }

    /** The job has not run, or is off: his usual week, and the envelope says nobody has looked. */
    @Test
    void withNoSignalsStoredTheBoardIsTheUsualWeekAndSaysTheyWereNotWorkedOut() {
        long game = game(WEEK, buf, bal, inDays(2));
        long wr = player("Usual Receiver", "WR", buf);
        store(WEEK, new Proj(wr, game, buf, Map.of(StatKey.REC_YD, 84.3)));

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(board.get("signalsAsOf").isNull()).isTrue();
        assertThat(rowOf(board, wr).get("reasons")).isEmpty();
        assertThat(rowOf(board, wr).get("usual").asDouble()).isEqualTo(8.43)
                .isEqualTo(rowOf(board, wr).get("points").asDouble());
        assertThat(getJson(rest, detailPath(wr, 1)).get("signalsAsOf").isNull()).isTrue();
    }

    /** The board is ordered and placed by this week's points, and the strip and the volume follow the line. */
    @Test
    void theOrderTheStripAndTheVolumeAreThisWeeks() {
        long game = game(WEEK, buf, bal, inDays(2));
        long usuallyFirst = player("Usually First", "WR", buf);
        long firstThisWeek = player("First This Week", "WR", bal);
        store(WEEK, new Proj(usuallyFirst, game, buf, Map.of(StatKey.REC, 6.0, StatKey.REC_YD, 100.0)),
                new Proj(firstThisWeek, game, bal, Map.of(StatKey.REC, 6.0, StatKey.REC_YD, 96.0)));
        jdbc.update("UPDATE player_week_projection SET targets = 10");
        signal(usuallyFirst, game, "WEATHER", 0.9, "issued_at = '2030-11-20T11:00:00Z', wind = 18");

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(ids(board)).containsExactly(firstThisWeek, usuallyFirst);
        assertThat(rowOf(board, usuallyFirst).get("rank").asInt()).isEqualTo(2);
        assertThat(rowOf(board, usuallyFirst).get("usage").get("targets").asDouble()).isEqualTo(9.0);
        JsonNode page = getJson(rest, detailPath(usuallyFirst, 1));
        assertThat(presetPoints(page, ApiFixture.Seeded.STANDARD)).isEqualTo(9.0)
                .isEqualTo(page.get("projection").get("points").asDouble());
        assertThat(presetPoints(page, ApiFixture.Seeded.FULL_PPR)).isEqualTo(14.4);
    }

    /** Traded, or the game was replaced: what was worked out for one game says nothing about another. */
    @Test
    void aSignalForAnotherGameOrAnotherMethodIsNotHis() {
        long game = game(WEEK, buf, bal, inDays(2));
        long other = game(WEEK, mia, bal, inDays(2));
        long wr = player("Moved Receiver", "WR", buf);
        store(WEEK, new Proj(wr, game, buf, Map.of(StatKey.REC_YD, 100.0)));
        signal(wr, other, "WEATHER", 0.5, "issued_at = '2030-11-20T11:00:00Z', wind = 18");
        assertThat(rowOf(getJson(rest, BOARD + "?profileId=1"), wr).get("points").asDouble()).isEqualTo(10.0);

        jdbc.update("UPDATE player_week_signal SET game_id = ?, provider = 'other-method-v1'", game);
        assertThat(rowOf(getJson(rest, BOARD + "?profileId=1"), wr).get("points").asDouble()).isEqualTo(10.0);

        jdbc.update("UPDATE player_week_signal SET provider = ?", provider.source().id());
        assertThat(rowOf(getJson(rest, BOARD + "?profileId=1"), wr).get("points").asDouble()).isEqualTo(5.0);
    }

    /**
     * Three quarterbacks with a projection and one job. The healthy ones behind the starter are off the board,
     * hold no place, are counted, and say on their own page who starts. A hurt one is counted once, as hurt.
     */
    @Test
    void aHealthyBackupQuarterbackIsNotRankedAndSaysWhoStarts() {
        long game = game(WEEK, buf, bal, inDays(2));
        long starter = player("Starting Quarterback", "QB", buf);
        long backup = player("Better Usual Backup", "QB", buf);
        long third = player("Hurt Third", "QB", buf);
        long opponent = player("No Chart Quarterback", "QB", bal);
        store(WEEK, new Proj(starter, game, buf, Map.of(StatKey.PASS_YD, 200.0)),
                new Proj(backup, game, buf, Map.of(StatKey.PASS_YD, 300.0)),
                new Proj(third, game, buf, Map.of(StatKey.PASS_YD, 100.0)),
                new Proj(opponent, game, bal, Map.of(StatKey.PASS_YD, 150.0)));
        for (long id : List.of(starter, backup, third)) {
            roster(id, buf, "ACT");
        }
        roster(opponent, bal, "ACT");
        injury(third, buf, "Out");

        assertThat(ids(getJson(rest, BOARD + "?profileId=1&position=QB"))).as("no chart yet, so nobody is a backup")
                .containsExactly(backup, starter, opponent);

        charted(starter, 1);
        charted(backup, 2);
        charted(third, 3);
        JsonNode board = getJson(rest, BOARD + "?profileId=1&position=QB");
        assertThat(ids(board)).containsExactly(starter, opponent);
        assertThat(rowOf(board, starter).get("positionRank").asInt()).as("his backup held no place").isEqualTo(1);
        assertThat(rowOf(board, starter).get("starter").isNull()).isTrue();
        assertThat(board.get("excluded").get("backups").asInt()).isEqualTo(1);
        assertThat(board.get("excluded").get("unavailable").asInt()).isEqualTo(1);
        assertThat(getJson(rest, BOARD + "?profileId=1&position=WR").get("excluded").get("backups").asInt()).isZero();

        JsonNode page = getJson(rest, detailPath(backup, 1));
        assertThat(page.get("state").asString()).as("his line is kept").isEqualTo("PROJECTED");
        assertThat(page.get("projection").get("points").asDouble()).isEqualTo(12.0);
        assertThat(page.get("projection").get("rank").isNull()).isTrue();
        assertThat(page.get("projection").get("starter").toString())
                .isEqualTo("{\"playerId\":" + starter + ",\"name\":\"Starting Quarterback\"}");
        assertThat(getJson(rest, detailPath(third, 1)).get("projection").get("starter").isNull())
                .as("he is out, which is why he is not ranked").isTrue();
    }

    /**
     * Out last week, healthy now, and second on a chart Sleeper has not caught up. Both hold a place, and neither
     * is a backup. The third man still is. With any game status only the one the chart has first is ranked.
     */
    @Test
    void theRegularQuarterbackIsRankedWithTheOneTheChartHasFirstOnlyWithNoGameStatus() {
        long regular = player("Regular Quarterback", "QB", buf);
        long standIn = player("Stand-In Quarterback", "QB", buf);
        long third = player("Third Quarterback", "QB", buf);
        threw(regular, game(WEEK - 2, buf, bal, inDays(-12)), buf);
        threw(standIn, game(WEEK - 1, buf, bal, inDays(-5)), buf);
        roster(WEEK - 1, regular, buf, "RES");
        long game = game(WEEK, buf, bal, inDays(2));
        store(WEEK, new Proj(regular, game, buf, Map.of(StatKey.PASS_YD, 300.0)),
                new Proj(standIn, game, buf, Map.of(StatKey.PASS_YD, 200.0)),
                new Proj(third, game, buf, Map.of(StatKey.PASS_YD, 100.0)));
        for (long id : List.of(regular, standIn, third)) {
            roster(id, buf, "ACT");
        }
        charted(standIn, 1);
        charted(regular, 2);
        charted(third, 3);

        JsonNode board = getJson(rest, BOARD + "?profileId=1&position=QB");
        assertThat(ids(board)).containsExactly(regular, standIn);
        assertThat(rowOf(board, standIn).get("positionRank").asInt()).isEqualTo(2);
        assertThat(board.get("excluded").get("backups").asInt()).isEqualTo(1);
        JsonNode page = getJson(rest, detailPath(regular, 1)).get("projection");
        assertThat(page.get("starter").isNull()).isTrue();
        assertThat(page.get("positionRank").asInt()).isEqualTo(1);

        for (String status : List.of("Questionable", "Doubtful", "Out")) {
            jdbc.update("DELETE FROM injury_report WHERE player_id = ?", regular);
            injury(regular, buf, status);
            boolean out = "Out".equals(status);
            board = getJson(rest, BOARD + "?profileId=1&position=QB");
            assertThat(ids(board)).as(status).containsExactly(standIn);
            assertThat(rowOf(board, standIn).get("positionRank").asInt()).isEqualTo(1);
            assertThat(board.get("excluded").get("backups").asInt()).as(status).isEqualTo(out ? 1 : 2);
            assertThat(board.get("excluded").get("unavailable").asInt()).as(status).isEqualTo(out ? 1 : 0);
            page = getJson(rest, detailPath(regular, 1)).get("projection");
            assertThat(page.get("points").asDouble()).as("his line is kept").isEqualTo(12.0);
            assertThat(page.get("rank").isNull()).as(status).isTrue();
            assertThat(page.get("starter").isNull()).as("Out is why he is not ranked").isEqualTo(out);
        }
    }

    /**
     * Doubtful, and still first on Sleeper's chart: only the healthy man behind him is ranked, and he is counted.
     * With no chart he is not ranked either. Anybody else who is Doubtful keeps his place, with his status.
     */
    @Test
    void aDoubtfulQuarterbackIsNotRankedEvenWhenTheChartHasHimFirst() {
        long game = game(WEEK, buf, bal, inDays(2));
        long starter = player("Doubtful Starter", "QB", buf);
        long behind = player("Healthy Backup", "QB", buf);
        List<Long> others = List.of(player("Doubtful Back", "RB", buf), player("Doubtful Receiver", "WR", buf),
                player("Doubtful End", "TE", buf));
        store(WEEK, new Proj(starter, game, buf, Map.of(StatKey.PASS_YD, 300.0)),
                new Proj(behind, game, buf, Map.of(StatKey.PASS_YD, 200.0)),
                new Proj(others.get(0), game, buf, Map.of(StatKey.RUSH_YD, 70.0)),
                new Proj(others.get(1), game, buf, Map.of(StatKey.REC_YD, 60.0)),
                new Proj(others.get(2), game, buf, Map.of(StatKey.REC_YD, 50.0)));
        roster(behind, buf, "ACT");
        for (long id : List.of(starter, others.get(0), others.get(1), others.get(2))) {
            roster(id, buf, "ACT");
            injury(id, buf, "Doubtful");
        }

        for (boolean chart : new boolean[] {false, true}) {
            if (chart) {
                charted(starter, 1);
                charted(behind, 2);
            }
            JsonNode board = getJson(rest, BOARD + "?profileId=1");
            assertThat(ids(board)).as("chart: " + chart)
                    .containsExactly(behind, others.get(0), others.get(1), others.get(2));
            for (long id : others) {
                assertThat(rowOf(board, id).get("availability").get("status").asString()).isEqualTo("DOUBTFUL");
                assertThat(rowOf(board, id).get("positionRank").asInt()).isEqualTo(1);
            }
            assertThat(rowOf(board, behind).get("positionRank").asInt()).isEqualTo(1);
            assertThat(board.get("excluded").get("backups").asInt()).as("he is counted").isEqualTo(1);
            assertThat(board.get("excluded").get("unavailable").asInt()).as("and only once").isZero();

            JsonNode page = getJson(rest, detailPath(starter, 1)).get("projection");
            assertThat(page.get("points").asDouble()).as("his line is kept").isEqualTo(12.0);
            assertThat(page.get("rank").isNull()).isTrue();
            assertThat(page.get("positionRank").isNull()).isTrue();
            assertThat(page.get("availability").get("status").asString()).isEqualTo("DOUBTFUL");
            assertThat(page.get("starter").toString()).as("chart: " + chart)
                    .isEqualTo(chart ? "{\"playerId\":" + behind + ",\"name\":\"Healthy Backup\"}" : "null");
        }
    }

    /**
     * Out on Sleeper and nowhere else, and still first on its chart. Until anybody on his team is on this week's
     * official report that can be last week's Out, so he is ranked, says so, and is not counted as left out.
     */
    @Test
    void aStarterOnlySleeperHasOutIsRankedUntilTheReportCoversHisTeam() {
        long game = game(WEEK, buf, bal, inDays(2));
        long starter = player("Out On Sleeper", "QB", buf);
        long behind = player("Healthy Backup", "QB", buf);
        long third = player("Third Quarterback", "QB", buf);
        long opponent = player("Reported Opponent", "WR", bal);
        store(WEEK, new Proj(starter, game, buf, Map.of(StatKey.PASS_YD, 300.0)),
                new Proj(behind, game, buf, Map.of(StatKey.PASS_YD, 200.0)),
                new Proj(third, game, buf, Map.of(StatKey.PASS_YD, 100.0)));
        for (long id : List.of(starter, behind, third)) {
            roster(id, buf, "ACT");
        }
        charted(starter, 1);
        charted(behind, 2);
        charted(third, 3);
        jdbc.update("UPDATE player_day SET injury_status = 'Out' WHERE player_id = ?", starter);
        injury(opponent, bal, "Out");

        JsonNode board = getJson(rest, BOARD + "?profileId=1&position=QB");
        assertThat(ids(board)).containsExactly(starter, behind);
        assertThat(rowOf(board, starter).get("outOnSleeper").asBoolean()).isTrue();
        assertThat(rowOf(board, starter).get("starter").isNull()).isTrue();
        assertThat(rowOf(board, behind).get("outOnSleeper").asBoolean()).isFalse();
        assertThat(board.get("excluded").get("backups").asInt()).as("the third man").isEqualTo(1);

        injury(player("Practiced Teammate", "WR", buf), buf, null);
        board = getJson(rest, BOARD + "?profileId=1&position=QB");
        assertThat(ids(board)).containsExactly(behind);
        assertThat(rowOf(board, behind).get("positionRank").asInt()).isEqualTo(1);
        assertThat(board.get("excluded").get("backups").asInt()).as("and now him").isEqualTo(2);
        assertThat(board.get("excluded").get("unavailable").asInt()).isZero();
        JsonNode page = getJson(rest, detailPath(starter, 1)).get("projection");
        assertThat(page.get("points").asDouble()).as("his line is kept").isEqualTo(12.0);
        assertThat(page.get("rank").isNull()).isTrue();
        assertThat(page.get("outOnSleeper").asBoolean()).isTrue();
        assertThat(page.get("starter").get("playerId").asLong()).isEqualTo(behind);

        jdbc.update("UPDATE player_day SET depth_chart_order = 2 WHERE player_id = ?", third);
        board = getJson(rest, BOARD + "?profileId=1&position=QB");
        assertThat(ids(board)).as("the two behind him are level: neither is a backup").containsExactly(behind, third);
        assertThat(board.get("excluded").get("backups").asInt()).as("he is still off").isEqualTo(1);
        page = getJson(rest, detailPath(starter, 1)).get("projection");
        assertThat(page.get("rank").isNull()).isTrue();
        assertThat(page.get("starter").isNull()).as("nobody to name").isTrue();
    }

    /** 8:15 PM in New York on the day of {@link #NOW}, which is already tomorrow in UTC. */
    private static final Instant TONIGHT = Instant.parse("2030-11-21T01:15:00Z");

    /**
     * On the day of his game, whoever only Sleeper has out: with the word Out, or on a list. He comes off once anybody on
     * his team is on this week's official report, as a quarterback does. Until then he keeps his place and says so.
     */
    @Test
    void whoeverOnlySleeperHasOutOnGameDayIsRankedUntilTheReportCoversHisTeam() {
        long game = game(WEEK, buf, bal, TONIGHT);
        List<Long> out = List.of(player("Out Back", "RB", buf), player("Out Receiver", "WR", buf),
                player("Out End", "TE", buf));
        long behind = player("Healthy Back", "RB", buf);
        long doubtful = player("Doubtful On Sleeper", "WR", buf);
        store(WEEK, new Proj(out.get(0), game, buf, Map.of(StatKey.RUSH_YD, 90.0)),
                new Proj(out.get(1), game, buf, Map.of(StatKey.REC_YD, 80.0)),
                new Proj(out.get(2), game, buf, Map.of(StatKey.REC_YD, 70.0)),
                new Proj(behind, game, buf, Map.of(StatKey.RUSH_YD, 60.0)),
                new Proj(doubtful, game, buf, Map.of(StatKey.REC_YD, 50.0)));
        for (long id : List.of(out.get(0), out.get(1), out.get(2), behind, doubtful)) {
            roster(id, buf, "ACT");
        }
        Instant thisMorning = NOW.minusSeconds(3600);
        onSleeper(out.get(0), thisMorning, "Out");
        onSleeper(out.get(1), thisMorning, "IR");
        onSleeper(out.get(2), thisMorning, "Sus");
        onSleeper(behind, thisMorning, null);
        onSleeper(doubtful, thisMorning, "Doubtful");
        injury(player("Reported Opponent", "WR", bal), bal, "Out");

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(ids(board)).containsExactly(out.get(0), out.get(1), out.get(2), behind, doubtful);
        assertThat(ids(board).stream().filter(id -> rowOf(board, id).get("outOnSleeper").asBoolean()))
                .containsExactlyElementsOf(out);
        assertThat(board.get("excluded").get("unavailable").asInt()).isZero();

        injury(player("Practiced Teammate", "WR", buf), buf, null);
        JsonNode reported = getJson(rest, BOARD + "?profileId=1");
        assertThat(ids(reported)).containsExactly(behind, doubtful);
        assertThat(rowOf(reported, behind).get("rank").asInt()).as("they hold no place").isEqualTo(1);
        assertThat(rowOf(reported, behind).get("positionRank").asInt()).isEqualTo(1);
        assertThat(reported.get("excluded").get("unavailable").asInt()).as("and all three are counted").isEqualTo(3);
        assertThat(reported.get("excluded").get("backups").asInt()).isZero();
        assertThat(getJson(rest, BOARD + "?profileId=1&position=TE").get("excluded").get("unavailable").asInt()).isOne();

        JsonNode page = getJson(rest, detailPath(out.get(0), 1)).get("projection");
        assertThat(page.get("points").asDouble()).as("his line is kept").isEqualTo(9.0);
        assertThat(page.get("rank").isNull()).isTrue();
        assertThat(page.get("positionRank").isNull()).isTrue();
        assertThat(page.get("outOnSleeper").asBoolean()).as("and this is why").isTrue();
        assertThat(page.get("availability").get("status").asString()).as("nothing official").isEqualTo("AVAILABLE");
        assertThat(page.get("starter").isNull()).isTrue();
    }

    /** From yesterday it can be about his last game, and from after the kickoff it is about something that came later. */
    @Test
    void sleepersOutFromBeforeTheDayOrAfterTheKickoffTakesNobodyOff() {
        long game = game(WEEK, buf, bal, TONIGHT);
        long back = player("Out Another Day", "RB", buf);
        store(WEEK, new Proj(back, game, buf, Map.of(StatKey.RUSH_YD, 90.0)));
        roster(back, buf, "ACT");
        injury(player("Practiced Teammate", "WR", buf), buf, null);
        // 11 PM on the 19th in New York, and the kickoff itself.
        for (Instant seenAt : List.of(Instant.parse("2030-11-20T04:00:00Z"), TONIGHT)) {
            onSleeper(back, seenAt, "Out");
            JsonNode row = rowOf(getJson(rest, BOARD + "?profileId=1"), back);
            assertThat(row).as("read at " + seenAt).isNotNull();
            assertThat(row.get("rank").asInt()).isEqualTo(1);
            assertThat(row.get("outOnSleeper").asBoolean()).isFalse();
        }

        jdbc.update("UPDATE player_day SET seen_at = ? WHERE seen_on = '2030-11-20'",
                TONIGHT.minusSeconds(1).atOffset(ZoneOffset.UTC));
        assertThat(ids(getJson(rest, BOARD + "?profileId=1"))).as("a second before it").isEmpty();
        jdbc.update("UPDATE games SET kickoff_at = NULL WHERE id = ?", game);
        assertThat(ids(getJson(rest, BOARD + "?profileId=1"))).as("no kickoff yet, so no game day").containsExactly(back);
    }

    /** Out in both: the official report is why, and he is counted once. */
    @Test
    void whoeverTheOfficialReportHasOutTooIsOutBecauseOfThat() {
        long game = game(WEEK, buf, bal, TONIGHT);
        long receiver = player("Out Everywhere", "WR", buf);
        store(WEEK, new Proj(receiver, game, buf, Map.of(StatKey.REC_YD, 90.0)));
        roster(receiver, buf, "ACT");
        injury(receiver, buf, "Out");
        onSleeper(receiver, NOW.minusSeconds(3600), "Out");

        assertThat(getJson(rest, BOARD + "?profileId=1").get("excluded").get("unavailable").asInt()).isOne();
        JsonNode page = getJson(rest, detailPath(receiver, 1)).get("projection");
        assertThat(page.get("rank").isNull()).isTrue();
        assertThat(page.get("outOnSleeper").asBoolean()).isFalse();
    }

    /** With two level at the top the chart names nobody and keeps nobody off. On game day Sleeper's Out still does. */
    @Test
    void aQuarterbackOutOnGameDayComesOffEvenWhenTheChartNamesNobody() {
        long game = game(WEEK, buf, bal, TONIGHT);
        List<Long> level = List.of(player("Level One", "QB", buf), player("Level Two", "QB", buf));
        long out = player("Out And Third", "QB", buf);
        store(WEEK, new Proj(level.get(0), game, buf, Map.of(StatKey.PASS_YD, 250.0)),
                new Proj(level.get(1), game, buf, Map.of(StatKey.PASS_YD, 200.0)),
                new Proj(out, game, buf, Map.of(StatKey.PASS_YD, 300.0)));
        for (long id : List.of(level.get(0), level.get(1), out)) {
            roster(id, buf, "ACT");
            charted(id, id == out ? 3 : 1);
        }
        jdbc.update("UPDATE player_day SET injury_status = 'Out' WHERE player_id = ?", out);
        injury(player("Practiced Teammate", "WR", buf), buf, null);

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(ids(board)).containsExactlyElementsOf(level);
        assertThat(board.get("excluded").get("backups").asInt()).as("every quarterback is counted there").isOne();
        assertThat(board.get("excluded").get("unavailable").asInt()).isZero();
        JsonNode page = getJson(rest, detailPath(out, 1)).get("projection");
        assertThat(page.get("outOnSleeper").asBoolean()).isTrue();
        assertThat(page.get("starter").isNull()).as("nobody to name").isTrue();
    }

    // ------------------------------------------------------------------ shape

    /**
     * The field names and their order, today. Slice 5 adds to these on purpose (5.3 the board's
     * envelope, 5.4 the bonus lines, 5.5 the preset strip, 5.6 the source's summary); this test
     * is where each of those edits has to be made, and so where it gets reviewed.
     */
    @Test
    void theWireShapeIsPinned() {
        long game = game(WEEK, buf, bal, inDays(2));
        long wr = player("Shape Receiver", "WR", buf);
        // A little rushing, so the century profile's rushing bonus bears on the line and is listed.
        store(WEEK, new Proj(wr, game, buf, Map.of(StatKey.REC, 5.0, StatKey.REC_YD, 60.0, StatKey.RUSH_YD, 5.0)));

        JsonNode board = getJson(rest, BOARD + "?profileId=1");
        assertThat(names(board)).containsExactly("state", "season", "week", "rowsWeek", "source", "dataThrough",
                "generatedAt", "availabilityAsOf", "signalsAsOf", "excluded", "page");
        assertThat(names(board.get("dataThrough"))).containsExactly("season", "week");
        assertThat(names(board.get("excluded")))
                .containsExactly("unavailable", "backups", "noHistory", "bye", "notProjected");
        assertThat(names(board.get("source"))).containsExactly("id", "label", "summary", "typicalError");
        assertThat(board.get("source").get("summary").asString()).isEqualTo(provider.source().summary());
        JsonNode typical = board.get("source").get("typicalError");
        assertThat(names(typical)).containsExactly("metric", "figures");
        assertThat(typical.get("metric").asString()).isEqualTo("PPR MAE");
        assertThat(typical.get("figures")).as("both figures the popover shows").hasSize(2);
        assertThat(typical.get("figures").get(0).get("kind").asString()).isEqualTo("IF_HE_PLAYS");
        assertThat(typical.get("figures").get(0).get("value").asDouble()).isEqualTo(5.5);
        assertThat(typical.get("figures").get(1).get("kind").asString()).isEqualTo("BEFORE_KICKOFF");
        assertThat(typical.get("figures").get(1).get("value").asDouble()).isEqualTo(5.9);
        assertThat(typical.get("figures").get(1).get("measured")).as("the three measurements").hasSize(3);
        assertThat(names(board.get("page"))).containsExactly("content", "page", "size", "total", "totalPages");
        assertThat(names(rowOf(board, wr))).containsExactly("playerId", "name", "position", "team", "opponent",
                "home", "kickoff", "locked", "points", "gamesUsed", "history", "availability", "espnId",
                "generatedAt", "parts", "bonuses", "season", "week", "rank", "positionRank", "usage", "usual",
                "reasons", "other", "starter", "outOnSleeper");
        assertThat(names(rowOf(board, wr).get("usage"))).containsExactly("passAtt", "rushAtt", "targets");
        assertThat(names(rowOf(board, wr).get("parts").get(0))).containsExactly("stat", "value", "rate", "points");
        assertThat(rowOf(board, wr).get("bonuses")).as("no bonus in this ruleset").isEmpty();
        JsonNode century = getJson(rest, BOARD + "?profileId=" + seeded.centuryProfile());
        assertThat(names(rowOf(century, wr).get("bonuses").get(0)))
                .containsExactly("stat", "gte", "value", "points", "triggered");

        JsonNode detail = getJson(rest, detailPath(wr, 1));
        assertThat(names(detail)).containsExactly("state", "source", "signalsAsOf", "projection", "presets");
        assertThat(detail.get("source")).as("the same source on both routes").isEqualTo(board.get("source"));
        assertThat(names(detail.get("presets").get(0))).containsExactly("profileId", "name", "points");
    }

    // ------------------------------------------------------------------ helpers

    /** {@code lastGame} is the newest game the line was built from; null is last season's finale. */
    private record Proj(long player, long game, int team, Map<StatKey, Double> stats, int gamesUsed,
            SeasonWeek lastGame) {
        Proj(long player, long game, int team, Map<StatKey, Double> stats) {
            this(player, game, team, stats, 4, null);
        }

        Proj(long player, long game, int team, Map<StatKey, Double> stats, int gamesUsed) {
            this(player, game, team, stats, gamesUsed, null);
        }
    }

    private void store(int week, Proj... rows) {
        store(SEASON, week, rows);
    }

    private void store(int season, int week, Proj... rows) {
        SeasonWeek target = new SeasonWeek(season, week);
        List<ProjectedRow> projected = new ArrayList<>();
        for (Proj row : rows) {
            double[] values = new double[StatKey.COUNT];
            row.stats().forEach((key, value) -> values[key.index()] = value);
            projected.add(new ProjectedRow(row.player(), row.game(), row.team(),
                    new RawProjection(provider.source(), target, values, 0, 0, 0, row.gamesUsed(),
                            row.lastGame() == null ? new SeasonWeek(season - 1, 18) : row.lastGame())));
        }
        repository.replaceOpen(target, provider.source().id(), projected, NOW);
    }

    /**
     * TRUNCATE, not DELETE, on purpose: a locked row cannot be deleted (its trigger refuses), and
     * TRUNCATE does not fire row triggers. Season 2030's games go last, after the rows that point
     * at them.
     */
    private void clear() {
        jdbc.execute("TRUNCATE player_week_projection, player_week_projection_repairs, player_week_signal, player_day");
        jdbc.update("DELETE FROM roster_week");
        jdbc.update("DELETE FROM injury_report");
        jdbc.update("DELETE FROM ingest_runs WHERE source IN (?, ?)", RosterWeekIngestor.SOURCE,
                InjuryReportIngestor.SOURCE);
        jdbc.update("DELETE FROM player_game_stats WHERE season IN (?, ?)", SEASON - 1, SEASON);
        jdbc.update("DELETE FROM player_game_appearances WHERE game_id IN "
                + "(SELECT id FROM games WHERE season IN (?, ?))", SEASON - 1, SEASON);
        jdbc.update("DELETE FROM games WHERE season IN (?, ?)", SEASON - 1, SEASON);
    }

    private static Instant inDays(int days) {
        return NOW.plus(Duration.ofDays(days));
    }

    private long game(int week, int home, int away, Instant kickoff) {
        return game(SEASON, week, home, away, kickoff);
    }

    /** A regular-season game; a null {@code kickoff} is a game the schedule has no date for. */
    private long game(int season, int week, int home, int away, Instant kickoff) {
        return jdbc.queryForObject("""
                INSERT INTO games (nflverse_game_id, season, week, season_type, home_team_id,
                                   away_team_id, kickoff_at)
                VALUES (?, ?, ?, 'REG', ?, ?, ?) RETURNING id
                """, Long.class, "%d_%02d_%d_%d".formatted(season, week, away, home), season, week,
                home, away, kickoff == null ? null : kickoff.atOffset(ZoneOffset.UTC));
    }

    /** A game he played, with a stat line, in {@code game}'s week. */
    private void statLine(long player, long game, int team) {
        jdbc.update("""
                INSERT INTO player_game_stats (player_id, game_id, season, week, team_id, snap_pct, rec, rec_yd)
                SELECT ?, ?, g.season, g.week, ?, 85.50, 4, 40 FROM games g WHERE g.id = ?
                """, player, game, team, game);
    }

    /** A game he threw every pass of. */
    private void threw(long player, long game, int team) {
        jdbc.update("""
                INSERT INTO player_game_stats (player_id, game_id, season, week, team_id, pass_att)
                SELECT ?, ?, g.season, g.week, ?, 30 FROM games g WHERE g.id = ?
                """, player, game, team, game);
    }

    /** A game he was on the field for and recorded nothing in: an appearance with no stat line. */
    private void appearance(long player, long game, int team) {
        jdbc.update("""
                INSERT INTO player_game_appearances (player_id, game_id, team_id, offense_snaps)
                VALUES (?, ?, ?, 20)
                """, player, game, team);
    }

    /** A postseason game: {@code season_type} is the round ('WC', 'DIV'...), never 'POST'. */
    private long playoffGame(int season, int week, String round, int home, int away) {
        return jdbc.queryForObject("""
                INSERT INTO games (nflverse_game_id, season, week, season_type, home_team_id,
                                   away_team_id, kickoff_at)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, "%d_%02d_%s_%d_%d".formatted(season, week, round, away, home), season, week,
                round, home, away, NOW.minus(Duration.ofDays(300)).atOffset(ZoneOffset.UTC));
    }

    /** Another method's row for {@code player}, in {@code week}: the provider filters must keep it out. */
    private void storeAnotherProvidersRow(int week, long player, long game) {
        ProjectionSource another = new ProjectionSource("other-method-v1", "Another method", "A different method.");
        repository.replaceOpen(new SeasonWeek(SEASON, week), another.id(), List.of(
                new ProjectedRow(player, game, buf, new RawProjection(another, new SeasonWeek(SEASON, week),
                        new double[StatKey.COUNT], 0, 0, 0, 4, new SeasonWeek(SEASON - 1, 18)))), NOW);
    }

    private long player(String name, String position, int team) {
        return jdbc.queryForObject("""
                INSERT INTO players (gsis_id, full_name, position, team_id, status, external_ids)
                VALUES (?, ?, ?, ?, 'ACT', '{}'::jsonb) RETURNING id
                """, Long.class, "00-9%07d".formatted(NEXT.getAndIncrement()), name, position, team);
    }

    private void roster(long player, int team, String rosterStatus) {
        roster(WEEK, player, team, rosterStatus);
    }

    /** A roster row for another week: a team on its bye has none for the week, so its last one is carried. */
    private void roster(int week, long player, int team, String rosterStatus) {
        jdbc.update("""
                INSERT INTO roster_week (season, week, player_id, team_id, status, status_detail, ingested_at)
                VALUES (?, ?, ?, ?, ?, NULL, now())
                """, SEASON, week, player, team, rosterStatus);
    }

    /** One ingest run of a feed, as {@code IngestRunRecorder} leaves it: it finished at {@code finishedAt}. */
    private void pull(String source, String status, Instant finishedAt) {
        jdbc.update("""
                INSERT INTO ingest_runs (source, started_at, status, finished_at)
                VALUES (?, ?, ?, ?)
                """, source, finishedAt.minusSeconds(60).atOffset(ZoneOffset.UTC), status,
                finishedAt.atOffset(ZoneOffset.UTC));
    }

    private void pullBoth(Duration rosterAgo, Duration injuriesAgo) {
        pull(RosterWeekIngestor.SOURCE, "SUCCESS", NOW.minus(rosterAgo));
        pull(InjuryReportIngestor.SOURCE, "SUCCESS", NOW.minus(injuriesAgo));
    }

    private void generatedAt(long player, Instant at) {
        jdbc.update("UPDATE player_week_projection SET generated_at = ? WHERE player_id = ?",
                at.atOffset(ZoneOffset.UTC), player);
    }

    private void injury(long player, int team, String reportStatus) {
        jdbc.update("""
                INSERT INTO injury_report (season, week, player_id, team_id, report_status, ingested_at)
                VALUES (?, ?, ?, ?, ?, now())
                """, SEASON, WEEK, player, team, reportStatus);
    }

    /** One of the week's signals, worked out {@code NOW}. @param inputs what it was made from, as SQL */
    private void signal(long player, long game, String signal, double multiplier, String inputs) {
        jdbc.update("""
                INSERT INTO player_week_signal (season, week, provider, player_id, signal, game_id, rates, skipped,
                                                generated_at)
                VALUES (?, ?, ?, ?, ?, ?, 'week-signals-v2', 'NO_LINE', ?)
                """, SEASON, WEEK, provider.source().id(), player, signal, game, NOW.atOffset(ZoneOffset.UTC));
        jdbc.update("UPDATE player_week_signal SET skipped = NULL, multiplier = ?, " + inputs
                + " WHERE player_id = ? AND signal = ?", multiplier, player, signal);
    }

    /** Healthy, at this place on Sleeper's quarterback chart this morning. */
    private void charted(long player, int order) {
        jdbc.update("""
                INSERT INTO player_day (player_id, seen_on, seen_at, depth_chart_position, depth_chart_order)
                VALUES (?, ?, ?, 'QB', ?)
                """, player, LocalDate.of(2030, 11, 20), NOW.minusSeconds(3600).atOffset(ZoneOffset.UTC), order);
    }

    /** What Sleeper said of him at {@code seenAt}; null for no status. */
    private void onSleeper(long player, Instant seenAt, String injury) {
        jdbc.update("INSERT INTO player_day (player_id, seen_on, seen_at, injury_status) VALUES (?, ?, ?, ?)", player,
                seenAt.atZone(IngestProperties.EASTERN).toLocalDate(), seenAt.atOffset(ZoneOffset.UTC), injury);
    }

    private long ownedProfile(long owner, String name) {
        return ownedProfile(owner, name, "{\"version\":1,\"base\":{\"rec_yd\":0.1}}");
    }

    private long ownedProfile(long owner, String name, String rules) {
        return jdbc.queryForObject("""
                INSERT INTO scoring_profiles (user_id, name, is_preset, rules)
                VALUES (?, ?, FALSE, ?::jsonb) RETURNING id
                """, Long.class, owner, name, rules);
    }

    /** What {@code ScoringEngine} says for the stored line, read back from the table, rounded once. */
    private double expectedPoints(long playerId, long profileId) {
        return ScoringEngine.roundForDisplay(unroundedPoints(playerId, profileId, 1));
    }

    /** The same, unrounded, with every stat multiplied. */
    private double unroundedPoints(long playerId, long profileId, double times) {
        String columns = Arrays.stream(StatKey.values()).map(StatKey::json).collect(Collectors.joining(","));
        double[] stats = jdbc.queryForObject("SELECT " + columns + " FROM player_week_projection WHERE player_id = ?",
                (rs, n) -> {
                    double[] values = new double[StatKey.COUNT];
                    for (StatKey key : StatKey.values()) {
                        values[key.index()] = rs.getDouble(key.json()) * times;
                    }
                    return values;
                }, playerId);
        String position = jdbc.queryForObject("SELECT position FROM players WHERE id = ?", String.class, playerId);
        ResolvedRuleset rules = profiles.byId(profileId, memberId);
        return ScoringEngine.score(new StatLine(position, stats), rules);
    }

    private long count(String table) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table, Long.class);
    }

    private static String detailPath(long playerId, long profileId) {
        return "/api/v1/players/" + playerId + "/projection?profileId=" + profileId;
    }

    private JsonNode getJson(TestRestTemplate who, String path) {
        ResponseEntity<JsonNode> response = who.getForEntity(path, JsonNode.class);
        assertThat(response.getStatusCode().value()).as(path).isEqualTo(200);
        return response.getBody();
    }

    private int status(TestRestTemplate who, String path) {
        return who.getForEntity(path, String.class).getStatusCode().value();
    }

    private static JsonNode rowOf(JsonNode board, long playerId) {
        for (JsonNode row : board.get("page").get("content")) {
            if (row.get("playerId").asLong() == playerId) {
                return row;
            }
        }
        return null;
    }

    private static List<Long> ids(JsonNode board) {
        List<Long> ids = new ArrayList<>();
        board.get("page").get("content").forEach(row -> ids.add(row.get("playerId").asLong()));
        return ids;
    }

    private static List<String> names(JsonNode node) {
        List<String> names = new ArrayList<>();
        names.addAll(node.propertyNames());
        return names;
    }
}
