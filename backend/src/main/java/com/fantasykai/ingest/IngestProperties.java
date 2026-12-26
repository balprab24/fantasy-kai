package com.fantasykai.ingest;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.Month;
import java.time.ZoneId;
import java.util.EnumSet;
import java.util.Set;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Ingestion configuration; defaults live in application.yml.
 *
 * @param baseUrl           nflverse release download root
 * @param sleeperBaseUrl    Sleeper API root
 * @param ffopportunityBaseUrl ffverse's release download root, for {@link ExpectedStatsIngestor}
 * @param firstSeason       earliest season a backfill reaches
 * @param cron              schedule for the 6:00 AM pull; {@link IngestScheduler} reads the others
 *                          ({@code evening-cron}, {@code sunday-cron}, {@code forecast-cron},
 *                          {@code forecast-sunday-cron}) straight from the environment
 * @param scheduledEnabled  master switch for the scheduled job (off in tests)
 * @param backfillOnStartup runs a full backfill once at boot, for the initial load
 * @param once              pulls the current season once, then exits; the daily launchd job
 * @param fetchTimeout      bounds one nflverse or Sleeper download end to end -- headers AND body. Measured
 *                          on the monotonic clock, so time the Mac spends asleep does not count;
 *                          see {@code NflverseClient#read}
 */
@ConfigurationProperties(prefix = "fantasykai.ingest")
public record IngestProperties(
        String baseUrl,
        String sleeperBaseUrl,
        String ffopportunityBaseUrl,
        int firstSeason,
        String cron,
        boolean scheduledEnabled,
        boolean backfillOnStartup,
        boolean once,
        Duration fetchTimeout) {

    /** The league's clock. Every schedule and every saved day is in it, whatever the server's zone. */
    public static final ZoneId EASTERN = ZoneId.of("America/New_York");

    /** September through February. Outside this the scheduled pull is a no-op. */
    private static final Set<Month> IN_SEASON = EnumSet.of(
            Month.SEPTEMBER, Month.OCTOBER, Month.NOVEMBER, Month.DECEMBER,
            Month.JANUARY, Month.FEBRUARY);

    /**
     * The NFL season a date belongs to. A season is named for the calendar year it
     * starts in, so January and February belong to the previous season -- the 2025
     * season's playoffs are played in 2026.
     */
    public static int seasonFor(LocalDate date) {
        return date.getMonthValue() >= 3 ? date.getYear() : date.getYear() - 1;
    }

    /** Today in US Eastern. At the 8:00 PM pull it is already tomorrow in UTC, the server's zone. */
    public static LocalDate today(Clock clock) {
        return LocalDate.ofInstant(clock.instant(), EASTERN);
    }

    public static boolean inSeason(LocalDate date) {
        return IN_SEASON.contains(date.getMonth());
    }

    public int currentSeason(Clock clock) {
        return seasonFor(today(clock));
    }
}
