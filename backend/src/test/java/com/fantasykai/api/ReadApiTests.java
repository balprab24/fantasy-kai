package com.fantasykai.api;

import org.junit.jupiter.api.BeforeEach;
import com.fantasykai.auth.JwtService;
import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.RecordComponent;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** The §7 contract: shapes, pagination, and what happens when a request is wrong. */
@Testcontainers
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ReadApiTests {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

    private static final ParameterizedTypeReference<PageResponse<PlayerSummary>> PLAYERS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<ScoringProfileSummary>> PROFILES =
            new ParameterizedTypeReference<>() {};

    private static ApiFixture.Seeded seeded;

    @Autowired
    private TestRestTemplate anonymous;

    /** A member's client: every read needs an account since 2026-09-29 (ApiFixture.asMember). */
    private TestRestTemplate rest;

    @BeforeEach
    void signIn(@Autowired JdbcTemplate jdbc, @Autowired JwtService jwt) {
        rest = ApiFixture.asMember(anonymous, jdbc, jwt);
    }

    @BeforeAll
    static void seed(@Autowired JdbcTemplate jdbc) {
        seeded = ApiFixture.seed(jdbc);
    }

    @Test
    void listsPlayersInPagesRatherThanAllAtOnce() {
        PageResponse<PlayerSummary> first = players("?size=2&sort=id");

        assertThat(first.content()).hasSize(2);
        assertThat(first.size()).isEqualTo(2);
        assertThat(first.total()).isEqualTo(6);
        assertThat(first.totalPages()).isEqualTo(3);

        PageResponse<PlayerSummary> second = players("?size=2&sort=id&page=1");
        assertThat(second.content()).doesNotContainAnyElementsOf(first.content());
    }

    @Test
    void filtersPlayersByPositionAndTeam() {
        assertThat(players("?position=QB").content())
                .extracting(PlayerSummary::position).containsOnly("QB");
        assertThat(players("?team=BAL").content())
                .extracting(PlayerSummary::team).containsOnly("BAL");
    }

    /** {@code ?season=} means "played that season", not "exists". */
    @Test
    void filtersPlayersToThoseWithAStatLineInTheSeason() {
        assertThat(players("?season=2025").total()).isEqualTo(5);
        assertThat(players("?season=2024").total()).isZero();
    }

    /**
     * 832 names in the real players table are shared. Both Josh Allens come back,
     * and the id is what tells them apart.
     */
    @Test
    void returnsBothPlayersWhoShareAName() {
        List<PlayerSummary> allens = players("?size=200").content().stream()
                .filter(player -> player.name().equals("Josh Allen"))
                .toList();

        assertThat(allens).hasSize(2)
                .extracting(PlayerSummary::position).containsExactlyInAnyOrder("QB", "C");
        assertThat(allens).extracting(PlayerSummary::id)
                .containsExactlyInAnyOrder(seeded.allen(), seeded.allenCenter());
    }

    @Test
    void servesTheFourSeededPresets() {
        List<ScoringProfileSummary> presets = rest
                .exchange("/api/v1/scoring-profiles", HttpMethod.GET, null, PROFILES).getBody();

        assertThat(presets).extracting(ScoringProfileSummary::name)
                .contains("Standard", "Half PPR", "Full PPR", "TE Premium");
    }

    @Test
    void carriesTheMatchupAndSnapShareOnAGameLogWeek() {
        GamelogResponse log = rest.getForObject(
                "/api/v1/players/%d/gamelog?season=2025&profileId=1".formatted(seeded.allen()),
                GamelogResponse.class);

        GamelogWeek week = log.weeks().get(0);
        assertThat(week.week()).isEqualTo(1);
        assertThat(week.opponent()).isEqualTo("BAL");
        assertThat(week.seasonType()).isEqualTo("REG");
        assertThat(week.snapPct()).isEqualTo(100.0);
        // Raw stats under their ruleset names, which are also the column names.
        assertThat(week.stats()).containsEntry("pass_yd", 394.0).containsEntry("rush_td", 2.0);
    }

    @Test
    void returns404AsProblemJsonForAnUnknownPlayer() {
        ResponseEntity<String> response =
                rest.getForEntity("/api/v1/players/99999999", String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getHeaders().getContentType())
                .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(response.getBody()).contains("no player with id 99999999");
    }

    /**
     * Before this phase there was no exception advice at all, so an unknown
     * profile id surfaced as a 500. It is a 404: the request was well-formed and
     * the thing it named does not exist.
     */
    @Test
    void returns404AsProblemJsonForAnUnknownScoringProfile() {
        ResponseEntity<String> response = rest.getForEntity(
                "/api/v1/rankings?profileId=999999&season=2025", String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getHeaders().getContentType())
                .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(response.getBody()).contains("no scoring profile with id 999999");
    }

    /** The two writers of an error, MVC and the filter chain, and one order for every row's fields. */
    @Test
    void errorsHaveOneShapeAndFieldsKeepTheirDeclaredOrder() {
        List<String> problem = List.of("title", "status", "detail");
        assertThat(rest.getForObject("/api/v1/players/99999999", JsonNode.class).propertyNames())
                .as("a controller's 404").containsExactlyElementsOf(problem);
        assertThat(anonymous.getForObject("/api/v1/players/99999999", JsonNode.class).propertyNames())
                .as("the chain's 401").containsExactlyElementsOf(problem);

        assertThat(rest.getForObject("/api/v1/players?size=1", JsonNode.class).path("content").get(0).propertyNames())
                .containsExactlyElementsOf(Stream.of(PlayerSummary.class.getRecordComponents())
                        .map(RecordComponent::getName).toList());
    }

    /** The fixture's Buffalo hosts Baltimore: no line, no stadium, and that is a 200 with nulls in it. */
    @Test
    void aWeekOfGamesIsReadBySeasonAndWeek() {
        JsonNode week = rest.getForObject("/api/v1/games?season=2025&week=1", JsonNode.class);

        assertThat(week.path("week").asInt(0)).isOne();
        assertThat(week.path("games")).hasSize(1);
        JsonNode game = week.path("games").get(0);
        assertThat(game.path("home").path("team").asString("")).isEqualTo("BUF");
        assertThat(game.path("away").path("team").asString("")).isEqualTo("BAL");
        assertThat(game.path("home").path("expected").isNull()).isTrue();
        assertThat(game.path("home").path("quarterback").isNull()).isTrue();
        assertThat(game.path("home").path("returningQuarterback").isNull()).isTrue();
        assertThat(game.path("forecast").isNull()).isTrue();

        for (String bad : List.of("week=0", "week=23", "season=2025&week=one", "season=99999")) {
            assertThat(rest.getForEntity("/api/v1/games?" + bad, String.class).getStatusCode()).as(bad)
                    .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    /** Nobody has a call in the fixture. A week, a season and a scoring profile are all optional. */
    @Test
    void aWeekOfInjuriesIsReadBySeasonWeekAndProfile() {
        for (String good : List.of("season=2025&week=1", "season=2025&week=1&profileId=1", "season=2025&week=22")) {
            JsonNode week = rest.getForObject("/api/v1/injuries?" + good, JsonNode.class);
            assertThat(week.path("season").asInt(0)).as(good).isEqualTo(2025);
            assertThat(week.path("players").isArray()).as(good).isTrue();
        }
        assertThat(rest.getForEntity("/api/v1/injuries", String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(rest.getForEntity("/api/v1/injuries?season=2025&week=1&profileId=999999", String.class)
                .getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        for (String bad : List.of("week=0", "week=23", "season=2025&week=one", "season=99999", "profileId=x")) {
            assertThat(rest.getForEntity("/api/v1/injuries?" + bad, String.class).getStatusCode()).as(bad)
                    .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    /** Nobody is projected in the fixture. A week, a season and a league are all optional. */
    @Test
    void aWeekOfStreamersIsReadBySeasonWeekAndLeague() {
        for (String good : List.of("season=2025&week=1", "season=2025&week=22", "season=2025")) {
            JsonNode week = rest.getForObject("/api/v1/streamers?" + good, JsonNode.class);
            assertThat(week.path("season").asInt(0)).as(good).isEqualTo(2025);
            assertThat(week.path("defenses").isArray()).as(good).isTrue();
            assertThat(week.path("league").isNull()).as(good).isTrue();
        }
        assertThat(rest.getForEntity("/api/v1/streamers", String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(rest.getForEntity("/api/v1/streamers?leagueId=999999", String.class).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        for (String bad : List.of("week=0", "week=23", "season=2025&week=one", "season=99999", "leagueId=x")) {
            assertThat(rest.getForEntity("/api/v1/streamers?" + bad, String.class).getStatusCode()).as(bad)
                    .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    @Test
    void requiresAProfileToRankAgainst() {
        assertThat(rest.getForEntity("/api/v1/rankings?season=2025", String.class).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    /**
     * 2026 has a loaded schedule and no published stat lines, so the default
     * season is legitimately empty. Empty is a 200 with no rows, not a failure --
     * and this is the case that would silently invalidate a k6 baseline aimed at
     * the default.
     */
    @Test
    void returnsAnEmptyPageRatherThanFailingForASeasonWithNoStats() {
        ResponseEntity<String> response = rest.getForEntity(
                "/api/v1/rankings?profileId=1&season=2026", String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).contains("\"content\":[]").contains("\"total\":0");
    }

    private PageResponse<PlayerSummary> players(String query) {
        return rest.exchange("/api/v1/players" + query, HttpMethod.GET, null, PLAYERS).getBody();
    }

    /**
     * Since 2026-09-29 the gate is the data's, not only the website's
     * (north-star §2): an anonymous caller is turned away from every read, with
     * the same RFC 7807 body the chain gives any other unauthenticated request.
     * The list is every GET the API has but one, {@code /api/v1/version}, which
     * {@link #theVersionIsTheOneReadWithoutAnAccount} holds open on purpose.
     */
    @Test
    void everyReadNeedsAnAccount() {
        long allen = seeded.allen();
        for (String path : List.of(
                "/api/v1/rankings?season=2025",
                "/api/v1/players?size=1",
                "/api/v1/players/" + allen,
                "/api/v1/players/" + allen + "/gamelog?season=2025",
                "/api/v1/players/" + allen + "/career?profileId=1",
                "/api/v1/projections?profileId=1",
                "/api/v1/games?season=2025&week=1",
                "/api/v1/injuries?season=2025&week=1",
                "/api/v1/streamers?season=2025&week=1",
                "/api/v1/players/" + allen + "/projection?profileId=1",
                "/api/v1/scoring-profiles")) {
            ResponseEntity<String> response = anonymous.getForEntity(path, String.class);
            assertThat(response.getStatusCode()).as(path).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(response.getHeaders().getContentType()).as(path)
                    .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        }
    }

    /**
     * The one read open without an account (SecurityConfig, since 2026-12-02): which build is
     * answering. GET and that path only, so a POST to it and the paths beside it are still turned
     * away. Its values are this build's own -- Maven wrote build-info before the tests ran -- so
     * the commit is the HEAD git reports here, in a linked worktree too (the git-commit-id plugin
     * reported the main checkout's), and the time is real, not the 1980 that Maven's
     * reproducible-build default would have written.
     */
    @Test
    void theVersionIsTheOneReadWithoutAnAccount() throws Exception {
        ResponseEntity<Map<String, Object>> response = anonymous.exchange(
                "/api/v1/version", HttpMethod.GET, null, new ParameterizedTypeReference<>() {});

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> body = response.getBody();
        assertThat(body).containsOnlyKeys("commit", "builtAt");
        Process git = new ProcessBuilder("git", "rev-parse", "--short", "HEAD").start();
        String head = new String(git.getInputStream().readAllBytes()).trim();
        assertThat(git.waitFor()).as("git rev-parse").isZero();
        assertThat(body.get("commit")).isEqualTo(head);
        assertThat(Instant.parse((String) body.get("builtAt")))
                .isAfter(Instant.parse("2026-12-01T00:00:00Z"));

        assertThat(anonymous.postForEntity("/api/v1/version", null, String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        for (String beside : List.of("/api/v1/versions", "/api/v1/version/1")) {
            assertThat(anonymous.getForEntity(beside, String.class).getStatusCode()).as(beside)
                    .isEqualTo(HttpStatus.UNAUTHORIZED);
        }
    }
}
