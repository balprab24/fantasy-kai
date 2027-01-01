package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.fantasykai.auth.JwtService;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** An ESPN league end to end, by its link and from a file. Only ESPN itself is replaced, by {@link EspnFixtures}. */
@Testcontainers
@AutoConfigureTestRestTemplate
@ExtendWith(OutputCaptureExtension.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EspnLeagueApiTests {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

    /** ESPN's answers by league id, through the real reader. A league it has never heard of is a 404. */
    static class FakeEspn extends LeagueHttp {
        final Map<String, Object> leagues = new HashMap<>();
        final List<URI> requested = new ArrayList<>();

        FakeEspn(ObjectMapper json) {
            super(json, FixtureLeagueHttp.PROPS, Set.of("lm-api-reads.fantasy.espn.com"), true);
        }

        @Override
        public JsonNode get(URI uri, int maxBytes, BodyReader reader) {
            requested.add(uri);
            String path = uri.getPath();
            Object answer = leagues.get(path.substring(path.lastIndexOf('/') + 1));
            if (answer instanceof RuntimeException refused) {
                throw refused;
            }
            try {
                return reader.read(EspnFixtures.stream(answer == null ? "null" : answer));
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
    }

    @TestConfiguration
    static class Espn {
        @Bean
        @Primary
        FakeEspn fakeEspn(ObjectMapper json) {
            return new FakeEspn(json);
        }
    }

    private static final AtomicInteger MEMBERS = new AtomicInteger();
    private static final String LINK = "https://fantasy.espn.com/football/team?leagueId=1234567&teamId=4";
    private static final String ESPN = "/api/v1/leagues/espn";
    private static final String FILE = ESPN + "/file";

    @LocalServerPort private int port;
    @Autowired private TestRestTemplate rest;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private JwtService jwt;
    @Autowired private FakeEspn espn;
    @MockitoSpyBean private LeagueLimits limits;

    /** 9000012 is stored on one player and overridden to another. 9000013 is on two of ours, so on neither. */
    @BeforeAll
    static void seed(@Autowired JdbcTemplate jdbc) {
        String[][] players = {{"9000001", "Fixture Quarterback", "QB"}, {"9000002", "Fixture Back One", "RB"},
            {"9000009", "Fixture Kicker", "K"}, {"9000010", "Fixture Linebacker", "LB"}, {"9000012", "Fixture Wrong Man", "WR"},
            {"9000013", "Fixture Duplicate One", "WR"}, {"9000013", "Fixture Duplicate Two", "WR"}};
        for (String[] p : players) {
            jdbc.update("INSERT INTO players (full_name, position, external_ids) VALUES (?, ?, jsonb_build_object('espn', ?::text))",
                    p[1], p[2], p[0]);
        }
        // Another platform's id with the same digits is somebody else.
        jdbc.update("INSERT INTO players (full_name, position, external_ids) VALUES ('Fixture Sleeper Man', 'WR', jsonb_build_object('sleeper', '9000004'))");
        jdbc.update("INSERT INTO players (full_name, position) VALUES ('Fixture Renamed Receiver', 'WR')");
        jdbc.update("""
                INSERT INTO player_id_overrides (platform, external_id, player_id, reason)
                SELECT 'espn', '9000012', id, 'fixture' FROM players WHERE full_name = 'Fixture Renamed Receiver'
                """);
    }

    @BeforeEach
    void onePublicLeague() {
        espn.leagues.clear();
        espn.leagues.put(EspnFixtures.LEAGUE, EspnFixtures.league());
        espn.requested.clear();
    }

    // ---- By its link -------------------------------------------------------------------------------------------

    @Test
    void aPreviewShowsTheTeamsAndWritesNothing() {
        String member = member();
        long before = rows();

        ResponseEntity<JsonNode> preview = post(ESPN + "/preview", member, Map.of("league", LINK, "season", 2026));

        assertThat(preview.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(preview.getBody().path("name").asString()).isEqualTo("Fixture Sunday League");
        assertThat(preview.getBody().path("importedLeagueId").isNull()).isTrue();
        assertThat(preview.getBody().path("teams").findValuesAsString("name"))
                .containsExactly("Fixture Falcons", "Second Stringers", "Third Time Lucky", "Team Lanternhook");
        assertThat(preview.getBody().path("teams").get(2).toString())
                .isEqualTo("{\"externalTeamId\":\"3\",\"name\":\"Third Time Lucky\",\"wins\":5,\"losses\":5,\"ties\":1}");
        assertThat(rows()).as("nothing stored").isEqualTo(before);

        long id = importLink(member, "3").getBody().path("id").asLong();
        assertThat(post(ESPN + "/preview", member, Map.of("league", "1234567", "season", 2026)).getBody()
                .path("importedLeagueId").asLong()).isEqualTo(id);
    }

    @Test
    void anImportIsALeagueLikeAnyOther() {
        String member = member();

        ResponseEntity<JsonNode> imported = importLink(member, "1");

        assertThat(imported.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        JsonNode league = imported.getBody();
        assertThat(league.path("platform").asString()).isEqualTo("espn");
        assertThat(league.path("fromFile").asBoolean()).isFalse();
        assertThat(league.path("myTeamExternalId").asString()).isEqualTo("1");
        assertThat(league.path("rosterSlots").toString()).isEqualTo(
                "{\"QB\":1,\"RB\":2,\"WR\":2,\"TE\":1,\"FLEX_RWT\":1,\"SUPERFLEX\":1,\"K\":1,\"DST\":1,\"BENCH\":5,\"IR\":1}");
        assertThat(league.path("schedule").findValuesAsString("week")).containsExactly("12", "13", "14");
        assertThat(league.path("schedule").findValuesAsString("opponentName"))
                .containsExactly("Third Time Lucky", "Team Lanternhook", "Team Lanternhook");

        JsonNode mine = league.path("teams").get(0);
        assertThat(spot(mine, "9000001").path("name").asString()).isEqualTo("Fixture Quarterback");
        assertThat(spot(mine, "9000012").path("name").asString()).as("the override, not the stored id")
                .isEqualTo("Fixture Renamed Receiver");
        assertThat(spot(mine, "9000012").path("slot").asString()).isEqualTo("IR");
        assertThat(spot(mine, "LA").path("kind").asString()).isEqualTo("TEAM_DEFENSE");
        assertThat(spot(mine, "9000004").path("kind").asString()).as("a Sleeper id is not ESPN's").isEqualTo("UNMATCHED");
        assertThat(spot(league.path("teams").get(1), "9000013").path("kind").asString()).as("two of ours").isEqualTo("UNMATCHED");
        assertThat(spot(league.path("teams").get(1), "WAS").path("kind").asString()).isEqualTo("TEAM_DEFENSE");

        assertThat(league.path("unmodeled").findValuesAsString("key"))
                .contains("espn_15", "espn_63", "espn_108", "LB")
                .as("scored").doesNotContain("pts_allow_14_17", "fgm_50_59", "def_td");
        long profile = league.path("scoringProfileId").asLong();
        assertThat(get("/api/v1/scoring-profiles", member).getBody().toString()).contains("Fixture Sunday League (ESPN)");
        assertThat(get("/api/v1/rankings?season=2026&profileId=" + profile, member).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(get("/api/v1/leagues", member).getBody().get(0).path("myTeamName").asString()).isEqualTo("Fixture Falcons");
        assertThat(league.toString()).doesNotContain(EspnFixtures.PRIVATE);
        assertThat(stored()).doesNotContain(EspnFixtures.PRIVATE);
    }

    @Test
    void theMemberSaysWhichTeamIsTheirs() {
        String member = member();
        long before = rows();

        assertThat(importLink(member, "77").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(importLink(member, "1'; DROP TABLE leagues; --").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(post(ESPN, member, Map.of("league", LINK, "season", 2026)).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postFile(member, upload(EspnFixtures.league(), null)).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postFile(member, upload(EspnFixtures.league(), "77")).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(rows()).isEqualTo(before);
    }

    @Test
    void privateMissingAndMisspelledLeaguesAreDifferentAnswers() {
        String member = member();
        long before = rows();
        espn.leagues.put("55", new LeagueStatusException(401));

        for (String path : List.of(ESPN + "/preview", ESPN)) {
            ResponseEntity<JsonNode> refused = post(path, member, Map.of("league", "55", "season", 2026, "myTeamExternalId", "1"));
            assertThat(refused.getStatusCode()).as("never 401, which our site takes for its own").isEqualTo(HttpStatus.FORBIDDEN);
            assertThat(refused.getBody().path("title").asString()).isEqualTo("This league is private");
            assertThat(post(path, member, Map.of("league", "56", "season", 2026, "myTeamExternalId", "1")).getStatusCode())
                    .isEqualTo(HttpStatus.NOT_FOUND);
            espn.requested.clear();
            for (String wrong : List.of("nope", "0", "2147483648", "https://evil.com/?leagueId=5", "5'; DROP TABLE leagues; --", "../5")) {
                assertThat(post(path, member, Map.of("league", wrong, "season", 2026, "myTeamExternalId", "1")).getStatusCode())
                        .as(wrong).isEqualTo(HttpStatus.BAD_REQUEST);
            }
            assertThat(post(path, member, Map.of("league", "5", "season", 1999, "myTeamExternalId", "1")).getStatusCode())
                    .isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(espn.requested).as("none of them reached ESPN").isEmpty();
        }
        assertThat(rows()).isEqualTo(before);
    }

    @Test
    void theSameLeagueTwiceByItsLinkIsAConflict() {
        String member = member();
        importLink(member, "1");
        assertThat(importLink(member, "2").getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    /** Unlike Sleeper's, a stored week is written again: ESPN's commissioners move games. */
    @Test
    void aSyncReadsEspnAgainAndTheScheduleWithIt() {
        String member = member();
        JsonNode league = importLink(member, "1").getBody();
        ObjectNode changed = EspnFixtures.league();
        changed.put("scoringPeriodId", 13);
        for (JsonNode game : changed.path("schedule")) {
            if (game.path("matchupPeriodId").asInt() == 12) {
                int away = game.path("home").path("teamId").asInt() == 1 ? 2 : 3;
                ((ObjectNode) game.path("home")).put("teamId", away == 2 ? 1 : 4);
                ((ObjectNode) game.path("away")).put("teamId", away);
            }
        }
        espn.leagues.put(EspnFixtures.LEAGUE, changed);

        JsonNode synced = post("/api/v1/leagues/" + league.path("id").asLong() + "/sync", member, null).getBody();

        assertThat(synced.path("schedule").findValuesAsString("opponentName"))
                .as("week 12 is over and stays as it was").containsExactly("Third Time Lucky", "Second Stringers", "Second Stringers");
        assertThat(synced.path("scoringProfileId").asLong()).isEqualTo(league.path("scoringProfileId").asLong());
        assertThat(synced.path("fromFile").asBoolean()).isFalse();
    }

    // ---- From a file -------------------------------------------------------------------------------------------

    @Test
    void aFilePreviewWritesNothingAndNeverAsksEspn() {
        String member = member();
        long before = rows();

        ResponseEntity<JsonNode> preview = post(FILE + "/preview", member, upload(EspnFixtures.league(), null));

        assertThat(preview.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(preview.getBody().path("externalLeagueId").asString()).isEqualTo("1234567");
        assertThat(preview.getBody().path("teams")).hasSize(4);
        assertThat(rows()).isEqualTo(before);
        assertThat(espn.requested).isEmpty();
    }

    @Test
    void uploadingAgainRefreshesThatLeague() {
        String member = member();
        JsonNode first = postFile(member, upload(EspnFixtures.league(), "2")).getBody();
        assertThat(first.path("fromFile").asBoolean()).isTrue();
        long id = first.path("id").asLong();
        long leagues = count("leagues");
        ObjectNode later = EspnFixtures.league();
        ((ObjectNode) later.path("teams").get(1)).putObject("roster").putArray("entries").addObject()
                .put("playerId", 9000001).put("lineupSlotId", 0);
        ((ArrayNode) later.path("teams").get(0).path("roster").path("entries")).remove(0);

        ResponseEntity<JsonNode> again = postFile(member, upload(later, null));

        assertThat(again.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(again.getBody().path("id").asLong()).isEqualTo(id);
        assertThat(again.getBody().path("myTeamExternalId").asString()).as("no need to say it again").isEqualTo("2");
        assertThat(again.getBody().path("teams").get(1).path("roster").findValuesAsString("externalPlayerId")).containsExactly("9000001");
        assertThat(again.getBody().path("scoringProfileId").asLong()).isEqualTo(first.path("scoringProfileId").asLong());
        assertThat(count("leagues")).isEqualTo(leagues);
        assertThat(postFile(member, upload(later, "3")).getBody().path("myTeamExternalId").asString()).as("said again").isEqualTo("3");
        assertThat(espn.requested).isEmpty();
    }

    @Test
    void aSyncOfAFileLeagueAsksForANewFile() {
        String member = member();
        long id = postFile(member, upload(EspnFixtures.league(), "1")).getBody().path("id").asLong();

        ResponseEntity<JsonNode> refused = post("/api/v1/leagues/" + id + "/sync", member, null);

        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(refused.getBody().path("title").asString()).isEqualTo("Upload a new file");
        verify(limits, never()).sync(anyLong());
        assertThat(espn.requested).isEmpty();
    }

    /** A league that went private is refreshed by file and keeps its page, its team and its scoring. */
    @Test
    void aFileTakesOverALeagueThatCameByItsLink() {
        String member = member();
        JsonNode linked = importLink(member, "4").getBody();
        long connections = count("league_connections");

        JsonNode uploaded = postFile(member, upload(EspnFixtures.league(), null)).getBody();

        assertThat(uploaded.path("id").asLong()).isEqualTo(linked.path("id").asLong());
        assertThat(uploaded.path("fromFile").asBoolean()).isTrue();
        assertThat(uploaded.path("myTeamExternalId").asString()).isEqualTo("4");
        assertThat(count("league_connections")).as("the idle one is gone").isEqualTo(connections);
    }

    // ---- Whose it is -------------------------------------------------------------------------------------------

    @Test
    void anotherMembersLeagueIsNotFoundOnEveryRoute() {
        String alice = member();
        String bob = member();
        long id = postFile(alice, upload(EspnFixtures.league(), "1")).getBody().path("id").asLong();
        String path = "/api/v1/leagues/" + id;
        String before = get(path, alice).getBody().toString();

        assertThat(get(path, bob).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(get(path + "/needs", bob).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(post(path + "/sync", bob, null).getStatusCode()).as("not the 409, which would say it exists")
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(exchange(path + "/my-team", HttpMethod.PUT, bob, Map.of("externalTeamId", "2")).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(exchange(path, HttpMethod.DELETE, bob, null).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        ObjectNode bobs = EspnFixtures.league();
        ((ObjectNode) bobs.path("settings")).put("name", "Somebody Else's Words");
        assertThat(post(FILE + "/preview", bob, upload(bobs, null)).getBody().path("importedLeagueId").isNull())
                .as("nor that Alice has it").isTrue();
        assertThat(postFile(bob, upload(bobs, "2")).getBody().path("id").asLong()).as("a copy of their own").isNotEqualTo(id);
        assertThat(get(path, alice).getBody().toString()).as("Alice's is as it was").isEqualTo(before);
    }

    @Test
    void everyRouteNeedsAnAccount() {
        long before = rows();
        for (String path : List.of(ESPN + "/preview", ESPN)) {
            assertThat(post(path, null, Map.of("league", LINK, "season", 2026, "myTeamExternalId", "1")).getStatusCode())
                    .isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        for (String path : List.of(FILE + "/preview", FILE)) {
            assertThat(post(path, null, upload(EspnFixtures.league(), "1")).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        assertThat(rows()).isEqualTo(before);
        assertThat(espn.requested).isEmpty();
    }

    // ---- Files that mean harm ----------------------------------------------------------------------------------

    @Test
    void aFilePastTheCapIsRefusedHoweverItArrives() throws Exception {
        String member = member();
        long before = rows();
        ObjectNode big = EspnFixtures.league();
        int room = EspnUpload.MAX_BYTES - EspnFixtures.bytes(upload(big, "1")).length - "\"padding\":\"\",".length();
        big.put("padding", "x".repeat(room));
        byte[] exactly = EspnFixtures.bytes(upload(big, "1"));
        assertThat(exactly).hasSize(EspnUpload.MAX_BYTES);
        byte[] oneMore = EspnFixtures.bytes(upload(big.put("padding", "x".repeat(room + 1)), "1"));

        for (String path : List.of(FILE + "/preview", FILE)) {
            assertThat(send(path, member, HttpRequest.BodyPublishers.ofByteArray(oneMore))).as("it says how long it is").isEqualTo(413);
            assertThat(send(path, member, HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(oneMore))))
                    .as("it does not say").isEqualTo(413);
        }
        assertThat(rows()).isEqualTo(before);
        assertThat(send(FILE, member, HttpRequest.BodyPublishers.ofByteArray(exactly))).as("the cap itself fits").isEqualTo(200);
    }

    @Test
    void aBrokenFileIsRefusedAndChangesNothing() throws Exception {
        String member = member();
        long id = postFile(member, upload(EspnFixtures.league(), "1")).getBody().path("id").asLong();
        String stored = get("/api/v1/leagues/" + id, member).getBody().toString();
        long before = rows();
        String whole = upload(EspnFixtures.league(), "1").toString();
        List<String> broken = List.of("", "null", "[]", "{}", "{\"league\":null}", "{\"league\":[]}", "{\"league\":{}}",
                "not json", "<html>Sign in</html>", "PK\u0003\u0004", whole.substring(0, whole.length() / 2), whole + whole,
                EspnFixtures.league().toString(), "{\"league\":" + "[".repeat(200_000), "{\"league\":" + "{\"teams\":".repeat(50_000),
                whole.replace("\"seasonId\":2026", "\"seasonId\":\"2026'; DROP TABLE leagues; --\""),
                whole.replace("\"points\":0.04", "\"points\":1e999"), whole.replace("\"wins\":8", "\"wins\":99999999999999999999"));

        for (String path : List.of(FILE + "/preview", FILE)) {
            for (String file : broken) {
                assertThat(send(path, member, HttpRequest.BodyPublishers.ofString(file)))
                        .as("%s with %.60s", path, file).isEqualTo(400);
            }
        }
        assertThat(rows()).isEqualTo(before);
        assertThat(get("/api/v1/leagues/" + id, member).getBody().toString()).isEqualTo(stored);
    }

    /** ESPN's answer for a real league of 12 was 11,008,219 bytes, and it has leagues with more teams and more on each. */
    @Test
    void theAppReadsAnAnswerThreeTimesTheSizeOfARealOne(@Autowired LeagueProperties props) {
        assertThat(props.espnMaxBodyBytes()).isGreaterThan(3 * 11_008_219);
    }

    /** A made-up league costs its maker nothing. A full member can still refresh, and bring in one ESPN vouches for. */
    @Test
    void aMemberCanOnlyStoreSoManyLeaguesFromFiles() {
        String member = member();
        ObjectNode league = EspnFixtures.league();
        for (int i = 1; i <= LeagueService.MAX_FILE_LEAGUES; i++) {
            assertThat(postFile(member, upload(league.put("id", i), "1")).getStatusCode()).as("league %d", i).isEqualTo(HttpStatus.OK);
        }
        long before = rows();

        ResponseEntity<JsonNode> refused = postFile(member, upload(league.put("id", 1_000), "1"));

        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(refused.getBody().path("detail").asString()).contains("50", "Remove one");
        assertThat(rows()).isEqualTo(before);
        assertThat(postFile(member, upload(league.put("id", 7), null)).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(importLink(member, "1").getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(postFile(member(), upload(league.put("id", 1_000), "1")).getStatusCode()).as("somebody else")
                .isEqualTo(HttpStatus.OK);
    }

    /** The ruleset is named after the league in 64 characters, which can end in the middle of one. */
    @Test
    void aNameOfNothingButEmojiIsStored() {
        ObjectNode league = EspnFixtures.league();
        ((ObjectNode) league.path("settings")).put("name", "a" + "\uD83C\uDFC8".repeat(200));

        ResponseEntity<JsonNode> stored = postFile(member(), upload(league, "1"));

        assertThat(stored.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(stored.getBody().path("scoringProfileId").isNull()).isFalse();
        assertThat(stored.getBody().path("name").asString()).startsWith("a\uD83C\uDFC8").hasSize(255);
    }

    /** What a file calls things is text: it comes back as it was sent, and does nothing on the way. */
    @Test
    void namesThatAreAttacksAreOnlyNames() {
        ObjectNode league = EspnFixtures.league();
        String attack = "'); DROP TABLE leagues; -- <img src=x onerror=alert(1)>";
        ((ObjectNode) league.path("settings")).put("name", attack);
        ((ObjectNode) league.path("teams").get(0)).put("name", "\u0000" + attack);

        JsonNode stored = postFile(member(), upload(league, "1")).getBody();

        assertThat(stored.path("name").asString()).isEqualTo(attack);
        assertThat(stored.path("teams").get(0).path("name").asString()).isEqualTo(attack);
        assertThat(count("leagues")).isPositive();
    }

    // ---- What the logs keep ------------------------------------------------------------------------------------

    /** Every way in, right and wrong, and a row the database itself refuses. Then look for the league in what was printed. */
    @Test
    void nothingAboutTheLeagueIsLogged(CapturedOutput output) throws Exception {
        String member = member();
        int start = output.getAll().length();
        espn.leagues.put("7654321", new LeagueStatusException(401));

        post(ESPN + "/preview", member, Map.of("league", LINK, "season", 2026));
        post(ESPN + "/preview", member, Map.of("league", "7654321", "season", 2026));
        post(ESPN + "/preview", member, Map.of("league", "76543210", "season", 2026));
        post(ESPN, member, Map.of("league", "Fixture Sunday League", "season", 2026, "myTeamExternalId", "1"));
        long id = importLink(member, "1").getBody().path("id").asLong();
        importLink(member, "1");
        post("/api/v1/leagues/" + id + "/sync", member, null);
        post(FILE + "/preview", member, upload(EspnFixtures.league(), null));
        postFile(member, upload(EspnFixtures.league(), "77"));
        String whole = upload(EspnFixtures.league(), "1").toString();
        send(FILE, member, HttpRequest.BodyPublishers.ofString(whole.substring(0, whole.length() - 500)));
        send(FILE, member, HttpRequest.BodyPublishers.ofString(whole.replace("\"wins\":8", "\"wins\":\"Fixture Falcons\"")));
        send(FILE, member, HttpRequest.BodyPublishers.ofString(whole + " ".repeat(EspnUpload.MAX_BYTES)));
        jdbc.execute("ALTER TABLE league_teams ADD CONSTRAINT refuse_one CHECK (name <> 'Third Time Lucky') NOT VALID");
        try {
            assertThat(postFile(member, upload(EspnFixtures.league(), "1")).getStatusCode())
                    .as("a row Postgres refuses, and quotes in its message").isEqualTo(HttpStatus.BAD_REQUEST);
        } finally {
            jdbc.execute("ALTER TABLE league_teams DROP CONSTRAINT refuse_one");
        }
        postFile(member, upload(EspnFixtures.league(), "1"));
        post("/api/v1/leagues/" + id + "/sync", member, null);
        exchange("/api/v1/leagues/" + id, HttpMethod.DELETE, member, null);

        assertThat(output.getAll().substring(start)).doesNotContain(EspnFixtures.PRIVATE)
                .doesNotContain("Fixture Sunday League", "Fixture Falcons", "Second Stringers", "Third Time Lucky", "Lanternhook",
                        "1234567", "7654321", "leagueId", "9000001");
    }

    // ---- Helpers -----------------------------------------------------------------------------------------------

    /** What our site sends: the league, and the team the member chose. */
    private static ObjectNode upload(JsonNode league, String myTeam) {
        ObjectNode body = JsonMapper.shared().createObjectNode();
        body.put("myTeamExternalId", myTeam);
        body.set("league", league);
        return body;
    }

    private ResponseEntity<JsonNode> importLink(String member, String team) {
        return post(ESPN, member, Map.of("league", LINK, "season", 2026, "myTeamExternalId", team));
    }

    private ResponseEntity<JsonNode> postFile(String member, Object body) {
        return post(FILE, member, body);
    }

    /** The bytes as they are: {@code TestRestTemplate} would always say how many. */
    private int send(String path, String token, HttpRequest.BodyPublisher body) throws Exception {
        try (HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            return client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                    .header("Authorization", "Bearer " + token).header("Content-Type", "application/json").POST(body).build(),
                    HttpResponse.BodyHandlers.ofString()).statusCode();
        }
    }

    private static JsonNode spot(JsonNode team, String playerId) {
        for (JsonNode spot : team.path("roster")) {
            if (spot.path("externalPlayerId").asString().equals(playerId)) {
                return spot;
            }
        }
        throw new AssertionError("no roster spot " + playerId);
    }

    private static final List<String> TABLES = List.of("league_connections", "leagues", "league_teams", "league_rosters",
            "league_matchups", "scoring_profiles");

    private long rows() {
        return TABLES.stream().mapToLong(this::count).sum();
    }

    private long count(String table) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table, Long.class);
    }

    /** Every league table as text. */
    private String stored() {
        StringBuilder all = new StringBuilder();
        for (String table : TABLES) {
            jdbc.queryForList("SELECT t::text FROM " + table + " t", String.class).forEach(row -> all.append(row).append('\n'));
        }
        return all.toString();
    }

    private String member() {
        Long id = jdbc.queryForObject("INSERT INTO users (email, password_hash) VALUES (?, 'not-a-hash') RETURNING id",
                Long.class, "espn-member-" + MEMBERS.incrementAndGet() + "@example.com");
        return jwt.issue(id);
    }

    private ResponseEntity<JsonNode> get(String path, String token) {
        return exchange(path, HttpMethod.GET, token, null);
    }

    private ResponseEntity<JsonNode> post(String path, String token, Object body) {
        return exchange(path, HttpMethod.POST, token, body);
    }

    private ResponseEntity<JsonNode> exchange(String path, HttpMethod method, String token, Object body) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        headers.setContentType(MediaType.APPLICATION_JSON);
        return rest.exchange(path, method, new HttpEntity<>(body, headers), JsonNode.class);
    }
}
