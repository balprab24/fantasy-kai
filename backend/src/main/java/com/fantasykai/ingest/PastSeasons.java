package com.fantasykai.ingest;

import java.util.List;
import java.util.function.IntFunction;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * For a source added after the games it is needed for: the first pull is its backfill, and so is the next one after a
 * season that failed.
 */
final class PastSeasons {

    private static final Logger log = LoggerFactory.getLogger(PastSeasons.class);

    private static final String BEFORE = "SELECT DISTINCT season FROM games WHERE season < ? ORDER BY season";

    private PastSeasons() {}

    /**
     * Every earlier season with games and nothing stored, then {@code season}.
     *
     * @param seasonsStored a query for the seasons that something is stored for
     */
    static IngestResult ingest(JdbcTemplate jdbc, String source, String seasonsStored, int season,
            IntFunction<IngestResult> ingest) {
        int read = 0;
        int stored = 0;
        List<Integer> missing = jdbc.queryForList(BEFORE, Integer.class, season);
        missing.removeAll(jdbc.queryForList(seasonsStored, Integer.class));
        for (int past : missing) {
            log.info("{}: nothing stored for {}, reading it too", source, past);
            try {
                IngestResult result = ingest.apply(past);
                read += result.rowsRead();
                stored += result.rowsUpserted();
            } catch (AssetNotPublishedException e) {
                // Left to fail the run, it would cost the season being played every day.
                log.error("{}: {} has no file: {}", source, past, e.getMessage());
            }
        }
        IngestResult result = ingest.apply(season);
        return IngestResult.of(source, read + result.rowsRead(), stored + result.rowsUpserted());
    }
}
