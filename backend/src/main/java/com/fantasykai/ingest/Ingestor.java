package com.fantasykai.ingest;

import java.util.Optional;

/**
 * One source, pulled for one season: what {@link IngestService} sequences and records.
 *
 * <p>Implementing this is also what puts a source under {@link IngestFreshnessHealthIndicator}:
 * in season, every ingestor must have run in the last 36 hours, or health is DOWN.
 */
public interface Ingestor {

    /** Its {@code ingest_runs.source}; at most 32 characters. */
    String source();

    /**
     * Pulls and stores. Idempotent. A source that covers every season in one file (teams, the
     * player master, Sleeper) ignores {@code season}.
     *
     * @throws AssetNotPublishedException the source has nothing yet; recorded as SKIPPED
     */
    IngestResult ingest(int season);

    /**
     * The source whose freshly pulled rows this one copies. If that source failed in the same
     * pull, this one does not run: it would save yesterday's rows under today's date.
     */
    default Optional<String> copiesFrom() {
        return Optional.empty();
    }

    /** True when today's allowance is used up. The source is then left alone, and no run is recorded. */
    default boolean spentToday() {
        return false;
    }
}
