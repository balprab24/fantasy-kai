package com.fantasykai.ingest;

import java.time.Clock;
import java.time.LocalDate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * The in-season schedule, in US Eastern ({@link DailyPull} says what each pull reads):
 *
 * <ul>
 *   <li><strong>6:00 AM daily</strong> -- nflverse, then the projections. Daily rather than weekly
 *       because nflverse revises the current week as corrections land.</li>
 *   <li><strong>8:00 PM Monday to Saturday</strong> -- injuries, lines and Sleeper. Practice reports
 *       come out in the afternoon.</li>
 *   <li><strong>11:45 AM Sunday</strong> -- Sleeper's one call, after the inactives for the 1:00
 *       games and before kickoff, instead of the evening.</li>
 *   <li><strong>6:00 AM, noon and 6:00 PM daily, and 10:00 AM Sunday</strong> -- weather.gov.</li>
 * </ul>
 *
 * <p>The scheduler has two threads ({@code spring.task.scheduling.pool.size}), so the 6:00 AM
 * forecasts and the 6:00 AM nflverse pull run side by side and a slow weather.gov delays nobody.
 */
@Component
@ConditionalOnProperty(prefix = "fantasykai.ingest", name = "scheduled-enabled", havingValue = "true")
public class IngestScheduler {

    private static final Logger log = LoggerFactory.getLogger(IngestScheduler.class);

    private final DailyPull dailyPull;
    private final Clock clock;

    public IngestScheduler(DailyPull dailyPull, Clock clock) {
        this.dailyPull = dailyPull;
        this.clock = clock;
    }

    @Scheduled(cron = "${fantasykai.ingest.cron}", zone = "America/New_York")
    public void pullCurrentSeason() {
        inSeason("daily", dailyPull::run);
    }

    @Scheduled(cron = "${fantasykai.ingest.evening-cron}", zone = "America/New_York")
    public void pullEvening() {
        inSeason("evening", dailyPull::evening);
    }

    @Scheduled(cron = "${fantasykai.ingest.sunday-cron}", zone = "America/New_York")
    public void pullSunday() {
        inSeason("Sunday", dailyPull::sunday);
    }

    @Scheduled(cron = "${fantasykai.ingest.forecast-cron}", zone = "America/New_York")
    @Scheduled(cron = "${fantasykai.ingest.forecast-sunday-cron}", zone = "America/New_York")
    public void pullForecasts() {
        inSeason("forecast", dailyPull::forecasts);
    }

    private void inSeason(String name, Runnable pull) {
        LocalDate today = IngestProperties.today(clock);
        if (!IngestProperties.inSeason(today)) {
            log.debug("out of season on {}, skipping the {} pull", today, name);
            return;
        }
        pull.run();
    }
}
