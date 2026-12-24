package com.fantasykai.ingest;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Saves today's spread and total into {@code line_day} (V12): one row a day per game, never
 * deleted. Only games that have not kicked off and have a line, so a game's last row is the last
 * line we saw before it started; {@code games} keeps the closing one.
 */
@Component
public class LineDayIngestor implements Ingestor {

    static final String SOURCE = "history.line_day";

    private static final String COPY = """
            INSERT INTO line_day (game_id, seen_on, spread_line, total_line, seen_at)
            SELECT g.id, ?, g.spread_line, g.total_line, ?
              FROM games g
             WHERE g.season = ? AND g.delisted_at IS NULL AND g.kickoff_at > ?
               AND (g.spread_line IS NOT NULL OR g.total_line IS NOT NULL)
            ON CONFLICT (game_id, seen_on) DO UPDATE
               SET spread_line = EXCLUDED.spread_line,
                   total_line = EXCLUDED.total_line,
                   seen_at = EXCLUDED.seen_at
            """;

    private final JdbcTemplate jdbc;
    private final Clock clock;

    public LineDayIngestor(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public String source() {
        return SOURCE;
    }

    @Override
    public Optional<String> copiesFrom() {
        return Optional.of(GameIngestor.SOURCE);
    }

    @Override
    public IngestResult ingest(int season) {
        Timestamp now = Timestamp.from(Instant.now(clock));
        int saved = jdbc.update(COPY, IngestProperties.today(clock), now, season, now);
        return IngestResult.of(SOURCE, saved, saved);
    }
}
