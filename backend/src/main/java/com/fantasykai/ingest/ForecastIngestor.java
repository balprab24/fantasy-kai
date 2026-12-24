package com.fantasykai.ingest;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Saves weather.gov's forecast for the coming week's games into {@code game_forecast} (V13): one
 * row per forecast issued, added and never changed. A forecast not reissued since the last pull
 * adds nothing.
 *
 * <p>Only stadiums in the United States without a fixed roof. Three kinds of game have no forecast
 * and that is not a failure: under a dome, abroad, and further ahead than the hourly forecast
 * reaches (six and a half days). A stadium weather.gov fails on twice costs only itself; the rest are
 * saved, and the run is then recorded FAILED, because a forecast it replaces cannot be read later.
 */
@Component
public class ForecastIngestor implements Ingestor {

    static final String SOURCE = "weather.gov.hourly";

    private static final Logger log = LoggerFactory.getLogger(ForecastIngestor.class);

    private static final Duration AHEAD = Duration.ofDays(7);

    /**
     * nflverse files some games abroad under the home team's own stadium, marked Neutral. A team
     * is only at a neutral site in its own stadium in a Super Bowl, so anything else is abroad.
     * Checked on every Neutral game at one of these stadiums since 2010: 8 abroad, 8 moved
     * within the country, and the Super Bowls, all told apart.
     */
    private static final String UPCOMING = """
            SELECT g.id, g.nflverse_game_id, g.kickoff_at, v.stadium_id, v.lat, v.lon, v.forecast_url
              FROM games g
              JOIN venues v ON v.stadium_id = g.stadium_id
             WHERE g.delisted_at IS NULL AND g.kickoff_at > ? AND g.kickoff_at <= ?
               AND v.roof <> 'dome'
               AND NOT (g.location = 'Neutral' AND g.season_type IS DISTINCT FROM 'SB'
                        AND EXISTS (SELECT 1 FROM games h
                                     WHERE h.season = g.season AND h.home_team_id = g.home_team_id
                                       AND h.stadium_id = g.stadium_id AND h.location = 'Home'))
             ORDER BY g.kickoff_at, g.id
            """;

    /** A home game somewhere we have never heard of is a new stadium, not a game abroad. */
    private static final String UNPLACED = """
            SELECT g.nflverse_game_id || ' at ' || coalesce(g.stadium_id, 'no stadium')
              FROM games g
             WHERE g.delisted_at IS NULL AND g.kickoff_at > ? AND g.kickoff_at <= ?
               AND (g.stadium_id IS NULL OR g.location IS NULL
                    OR (g.location = 'Home' AND NOT EXISTS (
                            SELECT 1 FROM venues v WHERE v.stadium_id = g.stadium_id)))
             ORDER BY g.kickoff_at, g.id
            """;

    private static final String SAVE = """
            INSERT INTO game_forecast (game_id, issued_at, kickoff_at, temp, wind, rain_chance, short_text, fetched_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (game_id, kickoff_at, issued_at) DO NOTHING
            """;

    private record Venue(String id, BigDecimal lat, BigDecimal lon, String forecastUrl) {}

    private record Game(long id, String name, Instant kickoff) {}

    private final WeatherClient client;
    private final ForecastProperties props;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public ForecastIngestor(WeatherClient client, ForecastProperties props, JdbcTemplate jdbc, Clock clock) {
        this.client = client;
        this.props = props;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public String source() {
        return SOURCE;
    }

    /** {@code rowsRead} is the games to forecast; {@code rowsUpserted} the forecasts that were new. */
    @Override
    public IngestResult ingest(int season) {
        Instant now = Instant.now(clock);
        Timestamp from = Timestamp.from(now);
        Timestamp to = Timestamp.from(now.plus(AHEAD));

        Map<Venue, List<Game>> games = new LinkedHashMap<>();
        jdbc.query(UPCOMING, rs -> {
            Venue venue = new Venue(rs.getString("stadium_id"), rs.getBigDecimal("lat"), rs.getBigDecimal("lon"),
                    rs.getString("forecast_url"));
            games.computeIfAbsent(venue, v -> new ArrayList<>()).add(new Game(rs.getLong("id"),
                    rs.getString("nflverse_game_id"), rs.getTimestamp("kickoff_at").toInstant()));
        }, from, to);

        // What went wrong without costing the other stadiums. Thrown once they have had their turn.
        List<RuntimeException> problems = new ArrayList<>();
        List<String> unplaced = jdbc.queryForList(UNPLACED, String.class, from, to);
        if (!unplaced.isEmpty()) {
            problems.add(new IngestException("no venue for " + String.join(", ", unplaced)
                    + " (pull the schedule, or add the stadium to venues)"));
        }

        int saved = 0;
        for (Map.Entry<Venue, List<Game>> entry : games.entrySet()) {
            try {
                saved += save(entry.getKey(), entry.getValue(), from);
            } catch (RuntimeException e) {
                log.warn("{}: no forecast for {}: {}", SOURCE, entry.getKey().id(), e.toString());
                problems.add(e);
            }
        }

        int asked = games.values().stream().mapToInt(List::size).sum();
        log.info("{}: {} games in the next {} days, {} new forecasts", SOURCE, asked, AHEAD.toDays(), saved);
        if (!problems.isEmpty()) {
            IngestException failure = new IngestException("saved " + saved + " new forecasts, but: "
                    + problems.stream().map(Throwable::getMessage).collect(Collectors.joining("; ")),
                    problems.getFirst());
            problems.stream().skip(1).forEach(failure::addSuppressed);
            throw failure;
        }
        return IngestResult.of(SOURCE, asked, saved);
    }

    /** Asks twice: one bad answer from weather.gov should not cost a forecast or fail the run. */
    private int save(Venue venue, List<Game> games, Timestamp now) {
        JsonNode hourly;
        try {
            hourly = hourly(venue);
        } catch (IngestException e) {
            log.info("{}: asking again for {}: {}", SOURCE, venue.id(), e.getMessage());
            hourly = hourly(venue);
        }
        int saved = 0;
        for (Game game : games) {
            saved += save(game, hourly, now);
        }
        return saved;
    }

    /** The saved address, or a new one if there is none or weather.gov has since redrawn its grid. */
    private JsonNode hourly(Venue venue) {
        if (venue.forecastUrl() != null) {
            Optional<JsonNode> hourly = client.get(venue.forecastUrl());
            if (hourly.isPresent()) {
                return hourly.get();
            }
            log.warn("{}: {} is gone, asking where {} is now", SOURCE, venue.forecastUrl(), venue.id());
        }
        String point = "%s/points/%s,%s".formatted(props.baseUrl(), venue.lat().toPlainString(),
                venue.lon().toPlainString());
        String url = client.get(point)
                .map(found -> found.path("properties").path("forecastHourly").asText(""))
                .filter(found -> !found.isBlank())
                .orElseThrow(() -> new IngestException("weather.gov has no hourly forecast for " + venue.id()));
        JsonNode hourly = client.get(url).orElseThrow(() -> new IngestException("GET " + url + " returned 404"));
        jdbc.update("UPDATE venues SET forecast_url = ? WHERE stadium_id = ?", url, venue.id());
        return hourly;
    }

    private int save(Game game, JsonNode hourly, Timestamp now) {
        Optional<GameWindowForecast> read = GameWindowForecast.read(hourly, game.kickoff());
        if (read.isEmpty()) {
            log.info("{}: {} is further ahead than the hourly forecast", SOURCE, game.name());
            return 0;
        }
        GameWindowForecast forecast = read.get();
        return jdbc.update(SAVE, game.id(), Timestamp.from(forecast.issuedAt()), Timestamp.from(game.kickoff()),
                forecast.temp(), forecast.wind(), forecast.rainChance(), forecast.shortText(), now);
    }
}
