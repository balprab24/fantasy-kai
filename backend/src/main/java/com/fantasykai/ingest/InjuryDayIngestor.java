package com.fantasykai.ingest;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Saves today's {@code injury_report} into {@code injury_day} (V12): one row a day per player and
 * week, never deleted. {@link InjuryReportIngestor} rewrites the week on every pull, so this copy
 * is the only place Wednesday's practice survives Thursday.
 *
 * <p>A week is saved until the day after its last game. The file still carries every earlier week,
 * and copying those too would add thousands of rows a day that say nothing new. The extra day is
 * for a file that catches up late.
 *
 * <p>Only rows read today are saved. {@link InjuryReportIngestor} succeeds on a file that lacks a
 * week and leaves that week as it was, so without this an empty file on Thursday would save
 * Wednesday's report as Thursday's.
 */
@Component
public class InjuryDayIngestor implements Ingestor {

    static final String SOURCE = "history.injury_day";

    private static final String COPY = """
            INSERT INTO injury_day (season, week, player_id, seen_on, practice_status, report_status,
                                    practice_injury, report_injury, seen_at)
            SELECT r.season, r.week, r.player_id, ?, r.practice_status, r.report_status,
                   r.practice_injury, r.report_injury, r.ingested_at
              FROM injury_report r
             WHERE r.season = ? AND r.ingested_at >= ?
               AND r.week IN (SELECT g.week FROM games g
                               WHERE g.season = ? AND g.delisted_at IS NULL
                               GROUP BY g.week HAVING max(g.kickoff_at) >= ?)
            ON CONFLICT (season, week, player_id, seen_on) DO UPDATE
               SET practice_status = EXCLUDED.practice_status,
                   report_status = EXCLUDED.report_status,
                   practice_injury = EXCLUDED.practice_injury,
                   report_injury = EXCLUDED.report_injury,
                   seen_at = EXCLUDED.seen_at
            """;

    private final JdbcTemplate jdbc;
    private final Clock clock;

    public InjuryDayIngestor(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public String source() {
        return SOURCE;
    }

    @Override
    public Optional<String> copiesFrom() {
        return Optional.of(InjuryReportIngestor.SOURCE);
    }

    @Override
    public IngestResult ingest(int season) {
        LocalDate today = IngestProperties.today(clock);
        int saved = jdbc.update(COPY, today, season, startOf(today), season, startOf(today.minusDays(1)));
        return IngestResult.of(SOURCE, saved, saved);
    }

    private static Timestamp startOf(LocalDate day) {
        return Timestamp.from(day.atStartOfDay(IngestProperties.EASTERN).toInstant());
    }
}
