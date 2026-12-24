package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fantasykai.projections.ProjectionDatabase;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import tools.jackson.databind.ObjectMapper;

/**
 * V13's forecasts: the real client against a local server holding recorded weather.gov responses
 * ({@code resources/forecast/README.md}), and the real database.
 */
@Timeout(60)
class ForecastTests {

    /** When the responses were recorded: just after midnight Eastern on Thursday, December 24. */
    private static final Instant NOW = Instant.parse("2026-12-24T05:15:00Z");
    /** HOU at PHI, Thursday 8:15 PM Eastern. */
    private static final Instant THURSDAY_NIGHT = Instant.parse("2026-12-25T01:15:00Z");
    /** TB at ATL, Sunday 1:00 PM Eastern. */
    private static final Instant SUNDAY = Instant.parse("2026-12-27T18:00:00Z");

    private static final String PHI_POINT = "/points/39.9008,-75.1675";
    private static final String PHI_HOURLY = "/gridpoints/PHI/50,76/forecast/hourly";
    private static final String ATL_POINT = "/points/33.7554,-84.4009";
    private static final String ATL_HOURLY = "/gridpoints/FFC/50,87/forecast/hourly";

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final Map<String, String> bodies = new ConcurrentHashMap<>();
    private final Map<String, Integer> statuses = new ConcurrentHashMap<>();
    private final List<String> asked = new CopyOnWriteArrayList<>();
    private final List<String> agents = new CopyOnWriteArrayList<>();
    private final CountDownLatch release = new CountDownLatch(1);
    private final ExecutorService handlers = Executors.newCachedThreadPool();
    private volatile String stalled = "";
    private volatile String failOnce = "";
    private HttpServer server;
    private String root;

    private int phi;
    private int atl;
    private int hou;

    @BeforeEach
    void seed() throws IOException {
        db.reset();
        db.jdbc.update("UPDATE venues SET forecast_url = NULL");
        phi = db.team("PHI");
        atl = db.team("ATL");
        hou = db.team("HOU");

        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(handlers);
        root = "http://127.0.0.1:" + server.getAddress().getPort();
        server.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            asked.add(path);
            agents.add(exchange.getRequestHeaders().getFirst("User-Agent"));
            byte[] body = bodies.getOrDefault(path, fixture("points-london.json")).getBytes(StandardCharsets.UTF_8);
            int status = statuses.getOrDefault(path, bodies.containsKey(path) ? 200 : 404);
            if (path.equals(failOnce)) {
                failOnce = "";
                status = 500;
            }
            if (status == 302) {
                exchange.getResponseHeaders().add("Location", root + "/elsewhere");
            }
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                if (path.equals(stalled)) {
                    out.write(body, 0, 10);
                    out.flush();
                    release.await();
                } else {
                    out.write(body);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        server.start();
        serve(PHI_POINT, "points-PHI00.json");
        serve(PHI_HOURLY, "hourly-PHI00.json");
        serve(ATL_POINT, "points-ATL97.json");
        serve(ATL_HOURLY, "hourly-ATL97.json");
    }

    @AfterEach
    void stop() {
        release.countDown();
        server.stop(0);
        handlers.shutdownNow();
    }

    // --- what a row holds -----------------------------------------------------------------

    /** 8 PM to midnight in the recording: 57, 55, 53, 50 degrees; 10, 15, 15, 15 mph; 99, 99, 98, 98%. */
    @Test
    void aGameGetsItsWorstHoursAndTheTextAtKickoff() {
        long game = game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");

        assertThat(pull(NOW)).isEqualTo(new IngestResult(ForecastIngestor.SOURCE, 1, 1, 0));

        assertThat(db.jdbc.queryForMap("SELECT * FROM game_forecast WHERE game_id = ?", game))
                .containsEntry("temp", 50).containsEntry("wind", 15).containsEntry("rain_chance", 99)
                .containsEntry("short_text", "Light Rain")
                .containsEntry("issued_at", Timestamp.from(Instant.parse("2026-12-23T23:18:39Z")))
                .containsEntry("kickoff_at", Timestamp.from(THURSDAY_NIGHT))
                .containsEntry("fetched_at", Timestamp.from(NOW));
    }

    /**
     * Atlanta's roof moves, so its forecast is saved. The hour before kickoff says 61% and "Rain
     * Showers Likely", so this also proves the window starts at kickoff.
     */
    @Test
    void aRetractableRoofIsSavedAndTheHourBeforeKickoffIsNotCounted() {
        long game = game(16, atl, hou, SUNDAY, "ATL97", "Home");

        pull(NOW);

        assertThat(db.jdbc.queryForMap("SELECT * FROM game_forecast WHERE game_id = ?", game))
                .containsEntry("temp", 46).containsEntry("wind", 10).containsEntry("rain_chance", 26)
                .containsEntry("short_text", "Chance Rain Showers");
    }

    /** Unknown is not zero, and one unknown hour makes the worst of them unknown. */
    @Test
    void aValueWeatherGovDoesNotGiveIsNull() {
        long game = game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        edit(PHI_HOURLY, "\"value\":98}", "\"value\":null}");

        pull(NOW);

        assertThat(db.jdbc.queryForMap("SELECT * FROM game_forecast WHERE game_id = ?", game))
                .containsEntry("rain_chance", null).containsEntry("temp", 50);
    }

    /** A renamed field must not be saved as "unknown" for a season, in rows nobody may correct. */
    @Test
    void aChangedFormatFailsAndSavesNothing() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        for (String[] change : List.of(new String[] {"windSpeed", "windSpeedMph"},
                new String[] {"\"temperatureUnit\":\"F\"", "\"temperatureUnit\":\"C\""},
                new String[] {"15 mph", "24 km/h"}, new String[] {"updateTime", "updated"},
                new String[] {"probabilityOfPrecipitation", "pop"})) {
            serve(PHI_HOURLY, "hourly-PHI00.json");
            edit(PHI_HOURLY, change[0], change[1]);
            assertThatThrownBy(() -> pull(NOW)).as(change[1]).isInstanceOf(IngestException.class);
        }
        assertThat(forecasts()).isZero();
    }

    // --- one row per issued forecast ------------------------------------------------------

    @Test
    void theSameForecastReadTwiceIsOneRowAndANewOneIsAnother() {
        long game = game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        pull(NOW);
        // Same updateTime, other numbers: whatever that is, the first row stands.
        edit(PHI_HOURLY, "\"temperature\":50,", "\"temperature\":20,");
        assertThat(pull(NOW.plusSeconds(3600)).rowsUpserted()).isZero();

        edit(PHI_HOURLY, "2026-12-23T23:18:39+00:00", "2026-12-24T14:02:00+00:00");
        pull(NOW.plusSeconds(12 * 3600));

        assertThat(db.jdbc.queryForList("SELECT temp FROM game_forecast WHERE game_id = ? ORDER BY issued_at",
                Integer.class, game)).containsExactly(50, 20);
    }

    /** The same issue, read for the new time: the old row must not stand in its way. */
    @Test
    void aGameThatMovesGetsAForecastForItsNewTimeFromTheSameIssue() {
        long game = game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        pull(NOW);
        Instant earlier = Instant.parse("2026-12-24T18:00:00Z");
        db.jdbc.update("UPDATE games SET kickoff_at = ? WHERE id = ?", Timestamp.from(earlier), game);

        assertThat(pull(NOW.plusSeconds(3600)).rowsUpserted()).isOne();
        assertThat(db.jdbc.queryForList("SELECT kickoff_at FROM game_forecast WHERE game_id = ? ORDER BY 1",
                Timestamp.class, game)).containsExactly(Timestamp.from(earlier), Timestamp.from(THURSDAY_NIGHT));
    }

    @Test
    void theDatabaseRefusesToChangeOrDeleteAForecast() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        pull(NOW);

        assertThatThrownBy(() -> db.jdbc.update("UPDATE game_forecast SET wind = 0"))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("never changed");
        assertThatThrownBy(() -> db.jdbc.update("DELETE FROM game_forecast"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    // --- which games ----------------------------------------------------------------------

    @Test
    void aDomeIsNeverAskedAbout() {
        game(16, db.team("DET"), hou, THURSDAY_NIGHT, "DET00", "Home");

        assertThat(pull(NOW)).isEqualTo(new IngestResult(ForecastIngestor.SOURCE, 0, 0, 0));
        assertThat(asked).isEmpty();
    }

    /** Wembley under its own id: not one of ours, and not a mistake either. */
    @Test
    void aGameInLondonIsNeverAskedAbout() {
        game(6, db.team("JAX"), hou, THURSDAY_NIGHT, "LON00", "Neutral");

        assertThat(pull(NOW).rowsRead()).isZero();
        assertThat(asked).isEmpty();
    }

    /** 2026_05_PHI_JAX was in London, and nflverse says JAX00. Jacksonville's weather is not its weather. */
    @Test
    void aGameInLondonFiledUnderTheHomeTeamsStadiumIsNeverAskedAboutEither() {
        game(3, phi, hou, NOW.minusSeconds(90L * 86400), "PHI00", "Home");
        game(5, phi, hou, THURSDAY_NIGHT, "PHI00", "Neutral");

        assertThat(pull(NOW).rowsRead()).isZero();
        assertThat(asked).isEmpty();
    }

    /** Neutral and still at home, or in someone else's stadium: both are where they say they are. */
    @Test
    void aSuperBowlAndAGameMovedWithinTheCountryAreForecast() {
        game(3, phi, hou, NOW.minusSeconds(90L * 86400), "PHI00", "Home");
        long superBowl = db.game(2026, 22, "SB", phi, hou, THURSDAY_NIGHT);
        place(superBowl, "PHI00", "Neutral");
        game(16, hou, atl, THURSDAY_NIGHT, "PHI00", "Neutral");

        assertThat(pull(NOW).rowsUpserted()).isEqualTo(2);
    }

    @Test
    void onlyTheNextSevenDaysAndNothingPlayedOrDropped() {
        game(1, phi, hou, NOW.minusSeconds(60), "PHI00", "Home");
        game(2, phi, hou, NOW.plus(Duration.ofDays(7)).plusSeconds(60), "PHI00", "Home");
        db.delist(game(3, phi, hou, THURSDAY_NIGHT, "PHI00", "Home"));

        assertThat(pull(NOW).rowsRead()).isZero();
        assertThat(asked).isEmpty();
    }

    /** The hourly forecast stops at six and a half days. Not out yet, and not half a game's worth. */
    @Test
    void aGameTheForecastDoesNotReachIsLeftForLater() {
        // The recording was cut at 6:00 AM on the 25th; this game would end at 6:15.
        game(16, phi, hou, Instant.parse("2026-12-25T08:15:00Z"), "PHI00", "Home");

        assertThat(pull(NOW)).isEqualTo(new IngestResult(ForecastIngestor.SOURCE, 1, 0, 1));
        assertThat(forecasts()).isZero();
    }

    /** A new stadium, or a schedule not pulled since V13, must not look like a week of domes. */
    @Test
    void aHomeGameWithNoVenueIsReported() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        game(16, atl, hou, SUNDAY, "ATL27", "Home");
        db.game(2026, 16, db.team("NYG"), db.team("DAL"), SUNDAY);

        assertThatThrownBy(() -> pull(NOW)).hasMessageContaining("at ATL27").hasMessageContaining("at no stadium");
        assertThat(forecasts()).as("the game with a venue is still saved").isOne();
    }

    // --- weather.gov ----------------------------------------------------------------------

    @Test
    void theAddressIsAskedForOnceAndSaved() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        pull(NOW);
        pull(NOW.plusSeconds(3600));

        assertThat(asked).containsExactly(PHI_POINT, PHI_HOURLY, PHI_HOURLY);
        assertThat(savedAddress()).isEqualTo(root + PHI_HOURLY);
        assertThat(agents).containsOnly("FantasyKai (https://site.example, contact@site.example)");
    }

    @Test
    void anAddressThatIsGoneIsAskedForAgain() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        db.jdbc.update("UPDATE venues SET forecast_url = ? WHERE stadium_id = 'PHI00'",
                root + "/gridpoints/PHI/1,1/forecast/hourly");

        assertThat(pull(NOW).rowsUpserted()).isOne();
        assertThat(savedAddress()).isEqualTo(root + PHI_HOURLY);
    }

    @Test
    void anAddressOffWeatherGovIsNotFollowed() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        bodies.put(PHI_POINT, "{\"properties\":{\"forecastHourly\":\"http://169.254.169.254/latest\"}}");

        assertThatThrownBy(() -> pull(NOW)).hasMessageContaining("not a weather.gov address");
        assertThat(savedAddress()).isNull();
    }

    @Test
    void aWeatherGov500CostsOnlyThatStadium() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        long sunday = game(16, atl, hou, SUNDAY, "ATL97", "Home");
        statuses.put(PHI_HOURLY, 500);

        assertThatThrownBy(() -> pull(NOW)).isInstanceOf(IngestException.class)
                .hasMessageContaining("saved 1 new forecasts").hasMessageContaining("returned 500");

        assertThat(db.jdbc.queryForList("SELECT game_id FROM game_forecast", Long.class)).containsExactly(sunday);
    }

    @Test
    void oneBadAnswerIsAskedAgain() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        failOnce = PHI_HOURLY;

        assertThat(pull(NOW).rowsUpserted()).isOne();
    }

    /** Only an IngestException is asked again, and only that names the address. */
    @Test
    void anAnswerThatIsNotJsonIsAskedAgainAndNamed() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        bodies.put(PHI_HOURLY, "<html>busy</html>");

        assertThatThrownBy(() -> pull(NOW)).isInstanceOf(IngestException.class)
                .hasMessageContaining("failed parsing " + root + PHI_HOURLY);
        assertThat(asked).filteredOn(PHI_HOURLY::equals).hasSize(2);
    }

    @Test
    void aRedirectIsNotFollowed() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        statuses.put(PHI_POINT, 302);

        assertThatThrownBy(() -> pull(NOW)).hasMessageContaining("returned 302");
        assertThat(asked).containsOnly(PHI_POINT);
    }

    /** Headers, ten bytes, then silence. */
    @Test
    void aWeatherGovThatStallsMidBodyIsGivenUpOn() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        stalled = PHI_HOURLY;

        assertThatThrownBy(() -> ingestor(NOW, Duration.ofSeconds(1)).ingest(2026)).hasMessageContaining("timed out");
    }

    // --- the seed -------------------------------------------------------------------------

    /** Every stadium in the csv, with its five moving roofs called that. */
    @Test
    void venuesAreTheCsv() throws IOException {
        List<String> csv = Files.readAllLines(Path.of("../docs/kai/data/venues.csv")).stream().skip(1)
                .map(line -> line.split(","))
                .map(f -> "%s|%s|%.4f|%.4f|%s".formatted(f[0], f[1], Double.valueOf(f[2]), Double.valueOf(f[3]),
                        List.of("open", "closed").contains(f[4]) ? "retractable" : f[4]))
                .sorted().toList();

        assertThat(csv).hasSize(30);
        assertThat(db.jdbc.queryForList("SELECT concat_ws('|', stadium_id, name, lat, lon, roof) FROM venues",
                String.class).stream().sorted().toList()).isEqualTo(csv);
        assertThat(db.jdbc.queryForList("SELECT stadium_id FROM venues WHERE roof = 'retractable' ORDER BY 1",
                String.class)).containsExactly("ATL97", "DAL00", "HOU00", "IND00", "PHO00");
    }

    // --- helpers --------------------------------------------------------------------------

    private long game(int week, int home, int away, Instant kickoff, String stadium, String location) {
        long id = db.game(2026, week, home, away, kickoff);
        place(id, stadium, location);
        return id;
    }

    private void place(long game, String stadium, String location) {
        db.jdbc.update("UPDATE games SET stadium_id = ?, location = ? WHERE id = ?", stadium, location, game);
    }

    private IngestResult pull(Instant now) {
        return ingestor(now, Duration.ofSeconds(20)).ingest(2026);
    }

    private ForecastIngestor ingestor(Instant now, Duration timeout) {
        ForecastProperties props =
                new ForecastProperties(root, "https://site.example", "contact@site.example", timeout);
        return new ForecastIngestor(new WeatherClient(new ObjectMapper(), props), props, db.jdbc,
                Clock.fixed(now, ZoneOffset.UTC));
    }

    private long forecasts() {
        return db.jdbc.queryForObject("SELECT count(*) FROM game_forecast", Long.class);
    }

    private String savedAddress() {
        return db.jdbc.queryForObject("SELECT forecast_url FROM venues WHERE stadium_id = 'PHI00'", String.class);
    }

    private void serve(String path, String fixture) {
        bodies.put(path, fixture(fixture).replace("https://api.weather.gov", root));
    }

    private void edit(String path, String from, String to) {
        assertThat(bodies.get(path)).contains(from);
        bodies.computeIfPresent(path, (p, body) -> body.replace(from, to));
    }

    private static String fixture(String name) {
        try {
            return new String(new ClassPathResource("forecast/" + name).getInputStream().readAllBytes(),
                    StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
