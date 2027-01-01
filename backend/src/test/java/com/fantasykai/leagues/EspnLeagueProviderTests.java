package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.fantasykai.scoring.RulesetValidator;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.ObjectMapper;

/** The real provider and the real client against a server on this machine that answers as ESPN does. */
class EspnLeagueProviderTests {

    private static final int CAP = 100_000;

    private final LeagueLimits limits = mock(LeagueLimits.class);
    private final List<String> asked = new CopyOnWriteArrayList<>();
    private HttpServer server;
    private EspnLeagueProvider espn;
    private volatile int status = 200;
    private volatile String body = EspnFixtures.league().toString();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            asked.add(exchange.getRequestURI() + " cookies=" + exchange.getRequestHeaders().get("Cookie"));
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        String base = "http://127.0.0.1:" + server.getAddress().getPort();
        LeagueProperties props = new LeagueProperties(base, 600, base, 120, CAP, Duration.ofMinutes(5),
                Duration.ofSeconds(2), 1024, false);
        espn = new EspnLeagueProvider(new LeagueHttp(new ObjectMapper(), props, Set.of("127.0.0.1"), false), limits,
                new EspnLeagueParser(new EspnScoringMapper(new RulesetValidator())), props);
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @ParameterizedTest
    @CsvSource(quoteCharacter = '`', textBlock = """
            1234567,1234567
            ` 1234567 `,1234567
            0001234567,1234567
            1,1
            2147483647,2147483647
            https://fantasy.espn.com/football/league?leagueId=1234567,1234567
            https://fantasy.espn.com/football/team?leagueId=1234567&teamId=4&seasonId=2026,1234567
            https://fantasy.espn.com/football/league?seasonId=2026&leagueId=1234567#top,1234567
            http://games.espn.com/ffl/leagueoffice?leagueId=1234567&seasonId=2018,1234567
            fantasy.espn.com/football/league?leagueId=1234567,1234567
            HTTPS://FANTASY.ESPN.COM/football/league?LEAGUEID=1234567,1234567
            https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/1234567?view=mTeam,1234567
            """)
    void aLinkOrANumberIsALeague(String typed, String id) {
        assertThat(EspnLeagueProvider.leagueId(typed)).isEqualTo(id);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " ", "0", "-5", "2147483648", "99999999999", "12e3", "1234567x", "12 34", "١٢٣", "0x1F",
        "my league", "https://fantasy.espn.com/football/league", "https://fantasy.espn.com/football/league?leagueId=",
        "https://fantasy.espn.com/football/league?leagueId=12x", "https://fantasy.espn.com/football/league?leagueId=2147483648",
        "https://fantasy.espn.com/football/league?teamId=4", "https://sleeper.com/leagues/1234567", "https://evil.com/?leagueId=1234567",
        "https://evil-espn.com/?leagueId=1234567", "https://espn.com.evil.com/?leagueId=1234567", "../../../state",
        "1234567'; DROP TABLE leagues; --", "1234567?view=kona", "1234567\n7654321"})
    void anythingElseIsRefusedBeforeEspnIsAsked(String typed) {
        assertThatThrownBy(() -> EspnLeagueProvider.leagueId(typed)).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("not an ESPN league").hasMessageNotContaining("DROP");
        assertThatThrownBy(() -> espn.read(typed, 2026)).isInstanceOf(IllegalArgumentException.class);
        assertThat(asked).isEmpty();
        verify(limits, never()).espnCall();
    }

    @Test
    void aLeagueIsOneCallOfTheSharedBudgetAndSendsNobodysCookies() {
        LeagueSnapshot league = espn.read(EspnFixtures.LEAGUE, 2026).snapshot();

        assertThat(league.name()).isEqualTo("Fixture Sunday League");
        assertThat(asked).containsExactly("/apis/v3/games/ffl/seasons/2026/segments/0/leagues/1234567"
                + "?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mStatus cookies=null");
        verify(limits, times(1)).espnCall();
    }

    @Test
    void a401IsAPrivateLeague() {
        status = 401;
        body = "{\"messages\":[\"You are not authorized to view this League.\"]}";

        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2026)).isInstanceOf(LeaguePrivateException.class)
                .hasMessage("This league is private.");
    }

    @Test
    void a404IsNoLeague() {
        status = 404;
        body = "{\"details\":[{\"type\":\"GENERAL_NOT_FOUND\"}]}";

        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2026)).isInstanceOf(LeagueNotFoundException.class)
                .hasMessageContaining("2026");
    }

    @Test
    void anyOtherAnswerIsNeitherOfThose() {
        status = 403;
        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2026)).isInstanceOf(LeagueStatusException.class);
        status = 429;
        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2026)).isInstanceOf(LeagueUnavailableException.class);
        status = 200;
        body = "<html>Sign in</html>";
        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2026)).isInstanceOf(LeagueDataException.class);
        body = "{}";
        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2026)).isInstanceOf(LeagueDataException.class);
    }

    /** ESPN has a cap of its own, larger than the others' and still one. */
    @Test
    void anAnswerPastTheCapIsRefused() {
        body = EspnFixtures.league().put("padding", " ".repeat(CAP / 2)).toString();
        assertThat(espn.read(EspnFixtures.LEAGUE, 2026).snapshot().numTeams()).as("under it, and past Sleeper's").isEqualTo(4);
        body = EspnFixtures.league().put("padding", " ".repeat(CAP)).toString();
        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2026)).isInstanceOf(LeagueDataException.class)
                .hasMessageContaining("too large");
    }

    @Test
    void anotherLeagueThanTheOneAskedForIsRefused() {
        assertThatThrownBy(() -> espn.read("7654321", 2026)).isInstanceOf(LeagueDataException.class).hasMessageContaining("another league");
        assertThatThrownBy(() -> espn.read(EspnFixtures.LEAGUE, 2025)).isInstanceOf(LeagueDataException.class);
    }
}
