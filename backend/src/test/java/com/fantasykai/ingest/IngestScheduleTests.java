package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.io.IOException;
import java.lang.reflect.Method;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.support.CronExpression;

/** The shipped schedule: the crons in application.yml, read the way {@code @Scheduled} reads them. */
class IngestScheduleTests {

    @Test
    void theWeekIsSixAmDailyEightPmMondayToSaturdayAndSundayBeforeKickoff() throws Exception {
        // Monday, December 28, 2026 through Sunday, January 3, 2027.
        assertThat(firings("pullCurrentSeason")).containsExactly("MONDAY 06:00", "TUESDAY 06:00",
                "WEDNESDAY 06:00", "THURSDAY 06:00", "FRIDAY 06:00", "SATURDAY 06:00", "SUNDAY 06:00");
        assertThat(firings("pullEvening")).containsExactly("MONDAY 20:00", "TUESDAY 20:00", "WEDNESDAY 20:00",
                "THURSDAY 20:00", "FRIDAY 20:00", "SATURDAY 20:00");
        assertThat(firings("pullSunday")).containsExactly("SUNDAY 11:45");
    }

    @Test
    void forecastsAreReadThreeTimesADayAndBeforeSundaysGames() throws Exception {
        assertThat(firings("pullForecasts")).hasSize(22)
                .contains("MONDAY 06:00", "MONDAY 12:00", "MONDAY 18:00", "SATURDAY 18:00")
                .contains("SUNDAY 06:00", "SUNDAY 10:00", "SUNDAY 12:00", "SUNDAY 18:00")
                .doesNotContain("MONDAY 10:00");
    }

    /** On the default single thread, a slow weather.gov at 6:00 AM would hold up the nflverse pull. */
    @Test
    void forecastsHaveAThreadToThemselves() throws Exception {
        assertThat(yml().getProperty("spring.task.scheduling.pool.size")).isEqualTo(2);
    }

    /** Sleeper is in the evening and Sunday pulls, and allows one player call a day. */
    @Test
    void theTwoPullsThatReadSleeperNeverShareADay() throws Exception {
        List<String> days = new ArrayList<>();
        firings("pullEvening").forEach(firing -> days.add(firing.split(" ")[0]));
        firings("pullSunday").forEach(firing -> days.add(firing.split(" ")[0]));

        assertThat(days).hasSize(7).doesNotHaveDuplicates();
    }

    @Test
    void eachScheduleRunsItsOwnPull() {
        DailyPull pull = mock(DailyPull.class);
        IngestScheduler scheduler = at("2026-12-23T11:00:00Z", pull);

        scheduler.pullCurrentSeason();
        verify(pull).run();
        scheduler.pullEvening();
        verify(pull).evening();
        scheduler.pullSunday();
        verify(pull).sunday();
        scheduler.pullForecasts();
        verify(pull).forecasts();
    }

    @Test
    void nothingRunsOutOfSeason() {
        DailyPull pull = mock(DailyPull.class);
        IngestScheduler scheduler = at("2027-05-05T11:00:00Z", pull);

        scheduler.pullCurrentSeason();
        scheduler.pullEvening();
        scheduler.pullSunday();
        scheduler.pullForecasts();

        verifyNoInteractions(pull);
    }

    /** 8:00 PM Eastern on the last day of February is already March in UTC, the server's zone. */
    @Test
    void theLastEveningOfTheSeasonIsStillInIt() {
        Clock clock = Clock.fixed(Instant.parse("2027-03-01T01:00:00Z"), ZoneOffset.UTC);
        assertThat(IngestProperties.today(clock)).isEqualTo(LocalDate.of(2027, 2, 28));

        DailyPull pull = mock(DailyPull.class);
        at("2027-03-01T01:00:00Z", pull).pullEvening();

        verify(pull).evening();
    }

    private static IngestScheduler at(String now, DailyPull pull) {
        return new IngestScheduler(pull, Clock.fixed(Instant.parse(now), ZoneOffset.UTC));
    }

    private static Set<String> firings(String method) throws Exception {
        Method scheduled = IngestScheduler.class.getMethod(method);
        ZonedDateTime monday = LocalDate.of(2026, 12, 28).atStartOfDay(IngestProperties.EASTERN);
        Set<String> firings = new LinkedHashSet<>();
        for (Scheduled annotation : scheduled.getAnnotationsByType(Scheduled.class)) {
            assertThat(annotation.zone()).isEqualTo("America/New_York");
            String key = annotation.cron().replace("${", "").replace("}", "");
            CronExpression cron = CronExpression.parse((String) yml().getProperty(key));
            for (ZonedDateTime next = cron.next(monday.minusSeconds(1)); next.isBefore(monday.plusDays(7));
                    next = cron.next(next)) {
                firings.add(next.getDayOfWeek() + " " + next.toLocalTime());
            }
        }
        return firings;
    }

    private static PropertySource<?> yml() throws IOException {
        return new YamlPropertySourceLoader()
                .load("application", new ClassPathResource("application.yml")).getFirst();
    }
}
