package com.fantasykai.query;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** The schedule, with each game's line and forecast. */
@Repository
public class GameQueryRepository {

    /**
     * The forecast is the newest issued for the kickoff the game has now: one that moved keeps the
     * rows made for its old time. Ordered by when weather.gov issued it, never by when we read it --
     * its caches can hand over an older one after a newer one.
     */
    private static final String WEEK = """
            SELECT g.id, g.kickoff_at, away.abbr AS away_team, home.abbr AS home_team,
                   g.spread_line, g.total_line, g.away_score, g.home_score, g.location, g.roof,
                   v.stadium_id, v.name AS stadium_name, v.roof AS venue_roof,
                   f.temp, f.wind, f.rain_chance, f.short_text, f.issued_at
              FROM games g
              JOIN teams away ON away.id = g.away_team_id
              JOIN teams home ON home.id = g.home_team_id
              LEFT JOIN venues v ON v.stadium_id = g.stadium_id AND NOT %s
              LEFT JOIN LATERAL (
                    SELECT temp, wind, rain_chance, short_text, issued_at
                      FROM game_forecast
                     WHERE game_id = g.id AND kickoff_at = g.kickoff_at
                     ORDER BY issued_at DESC
                     LIMIT 1) f ON TRUE
             WHERE g.season = ? AND g.week = ? AND g.delisted_at IS NULL
             ORDER BY g.kickoff_at NULLS LAST, g.id
            """.formatted(VenueSql.FILED_AT_HOME_BUT_ABROAD);

    /** A playoff week is over this long after its last kickoff. */
    private static final Duration PLAYOFF_GAME_OVER = Duration.ofHours(12);

    private static final String NEXT_PLAYOFF_WEEK = """
            SELECT min(week) FROM games
             WHERE season = ? AND season_type <> 'REG' AND delisted_at IS NULL AND kickoff_at > ?
            """;

    private final JdbcTemplate jdbc;

    public GameQueryRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<GameRow> week(int season, int week) {
        return jdbc.query(WEEK, (rs, n) -> new GameRow(rs.getLong("id"), instant(rs, "kickoff_at"),
                rs.getString("away_team"), rs.getString("home_team"),
                rs.getBigDecimal("spread_line"), rs.getBigDecimal("total_line"),
                rs.getObject("away_score", Integer.class), rs.getObject("home_score", Integer.class),
                rs.getString("location"), rs.getString("roof"),
                rs.getString("stadium_id"), rs.getString("stadium_name"), rs.getString("venue_roof"),
                forecast(rs)), season, week);
    }

    /** The first playoff week that is not over at {@code now}. */
    public Optional<Integer> playoffWeek(int season, Instant now) {
        return Optional.ofNullable(jdbc.queryForObject(NEXT_PLAYOFF_WEEK, Integer.class, season,
                now.minus(PLAYOFF_GAME_OVER).atOffset(ZoneOffset.UTC)));
    }

    private static GameRow.Forecast forecast(ResultSet rs) throws SQLException {
        Instant issuedAt = instant(rs, "issued_at");
        return issuedAt == null ? null : new GameRow.Forecast(rs.getObject("temp", Integer.class),
                rs.getObject("wind", Integer.class), rs.getObject("rain_chance", Integer.class),
                rs.getString("short_text"), issuedAt);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime at = rs.getObject(column, OffsetDateTime.class);
        return at == null ? null : at.toInstant();
    }
}
