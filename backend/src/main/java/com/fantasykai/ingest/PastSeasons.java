package com.fantasykai.ingest;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.IntFunction;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * For a source added after the games it is needed for: its first pull is its backfill. An earlier season with a hole in
 * it is read again until there is none, because {@code WeekSignalJob} needs every game a player has played.
 */
final class PastSeasons {

    private static final Logger log = LoggerFactory.getLogger(PastSeasons.class);

    private PastSeasons() {}

    /**
     * {@code season}, then every earlier one that is not all stored. One that fails costs the others nothing.
     *
     * @param missing a query for the seasons before its one parameter with a played game that is not stored
     * @throws IngestException when an earlier season could not be read. Its file has been out for months, so having none
     *                         is a failure too
     */
    static IngestResult ingest(JdbcTemplate jdbc, String source, String missing, int season,
            IntFunction<IngestResult> ingest) {
        List<Integer> seasons = new ArrayList<>(List.of(season));
        seasons.addAll(jdbc.queryForList(missing, Integer.class, season));
        if (seasons.size() > 1) {
            log.info("{}: {} not all stored, reading them too", source, seasons.subList(1, seasons.size()));
        }
        int read = 0;
        int stored = 0;
        Map<Integer, RuntimeException> failed = new TreeMap<>();
        for (int each : seasons) {
            try {
                IngestResult result = ingest.apply(each);
                read += result.rowsRead();
                stored += result.rowsUpserted();
            } catch (RuntimeException e) {
                failed.put(each, e);
            }
        }
        if (failed.keySet().equals(Set.of(season))) {
            throw failed.get(season);
        }
        if (!failed.isEmpty()) {
            throw new IngestException("could not read " + failed, failed.values().iterator().next());
        }
        return IngestResult.of(source, read, stored);
    }
}
