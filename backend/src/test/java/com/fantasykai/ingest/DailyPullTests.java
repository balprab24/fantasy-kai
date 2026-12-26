package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.fantasykai.injuries.InjuryCallJob;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.projections.ProjectionJob;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.ProjectionRun;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.signals.WeekSignalJob;
import com.fantasykai.streamers.StreamerJob;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/**
 * The daily job's order and its record: ingest, then projections -- even after a failed ingest
 * -- each step in {@code ingest_runs}, and nothing at all while the job is switched off.
 *
 * <p>The ingest and the projection job are mocks; the recorder is real, on a real
 * {@code ingest_runs}, because the row it leaves is what {@code ingestFreshness} reads.
 */
class DailyPullTests {

    private static final Clock OCTOBER =
            Clock.fixed(Instant.parse("2026-10-12T10:00:00Z"), ZoneId.of("America/New_York"));

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final IngestService ingest = mock(IngestService.class);
    private final ProjectionJob job = mock(ProjectionJob.class);
    private final InjuryCallJob calls = mock(InjuryCallJob.class);
    private final WeekSignalJob signals = mock(WeekSignalJob.class);
    private final StreamerJob streamers = mock(StreamerJob.class);

    @BeforeEach
    void clear() {
        db.reset();
        when(calls.run(anyInt())).thenReturn(new InjuryCallJob.Run(2026, 6, 700, 40, 0));
        when(signals.run(anyInt())).thenReturn(new WeekSignalJob.Run(2026, 6, 455, 900, 0));
        when(streamers.run(anyInt())).thenReturn(new StreamerJob.Run(2026, 6, 400, 390, 400, 0));
    }

    @Test
    void ingestsThenProjectsAndRecordsTheProjectionRun() {
        when(job.run(2026)).thenReturn(new ProjectionRun(2026, Optional.of(new SeasonWeek(2026, 6)), 480, 455, 12, 0));

        pull(true, OCTOBER).run();

        InOrder order = inOrder(ingest, job);
        order.verify(ingest).ingestCurrentSeason();
        order.verify(job).run(2026);
        assertThat(projectionRuns()).singleElement().satisfies(run -> assertThat(run)
                .containsEntry("status", "SUCCESS")
                .containsEntry("rows_read", 480)
                .containsEntry("rows_upserted", 455));
    }

    /** After week 18 the job has nothing to do. That is not a failure, and it still ran. */
    @Test
    void noWeekLeftToProjectIsRecordedAsSkipped() {
        when(job.run(2026)).thenReturn(new ProjectionRun(2026, Optional.empty(), 0, 0, 0, 0));

        pull(true, OCTOBER).run();

        assertThat(projectionRuns()).singleElement().satisfies(run -> {
            assertThat(run).containsEntry("status", "SKIPPED");
            assertThat((String) run.get("error")).contains("no regular-season week left", "2026");
        });
    }

    /** Off until Slice 4 (owner decision 2026-10-12): not run, not recorded, the ingest unchanged. */
    @Test
    void switchedOffTheJobIsNeverRunAndLeavesNoRow() {
        pull(false, OCTOBER).run();

        verify(ingest).ingestCurrentSeason();
        verifyNoInteractions(job, calls, signals);
        assertThat(db.jdbc.queryForList("SELECT * FROM ingest_runs")).isEmpty();
    }

    /**
     * The projection reads only what is stored, so it runs after a failed ingest too -- and the
     * ingest's failure is still the one the process exits on.
     */
    @Test
    void projectsEvenWhenTheIngestFailedAndStillThrowsTheIngestFailure() {
        IngestException ingestFailure = new IngestException("snap_counts header changed");
        doThrow(ingestFailure).when(ingest).ingestCurrentSeason();
        when(job.run(2026)).thenReturn(new ProjectionRun(2026, Optional.of(new SeasonWeek(2026, 6)), 480, 455, 0, 0));

        assertThatThrownBy(() -> pull(true, OCTOBER).run()).isSameAs(ingestFailure);

        verify(job).run(2026);
        assertThat(projectionRuns()).singleElement().satisfies(run -> assertThat(run)
                .containsEntry("status", "SUCCESS"));
    }

    @Test
    void whenBothFailTheIngestFailureCarriesTheProjectionFailure() {
        IngestException ingestFailure = new IngestException("stats file 500");
        IllegalArgumentException projectionFailure = new IllegalArgumentException("two games in 2026 week 4");
        doThrow(ingestFailure).when(ingest).ingestCurrentSeason();
        when(job.run(anyInt())).thenThrow(projectionFailure);

        assertThatThrownBy(() -> pull(true, OCTOBER).run())
                .isSameAs(ingestFailure)
                .satisfies(e -> assertThat(e.getSuppressed()).containsExactly(projectionFailure));
        assertThat(projectionRuns()).singleElement().satisfies(run -> {
            assertThat(run).containsEntry("status", "FAILED");
            assertThat((String) run.get("error")).contains("two games in 2026 week 4");
        });
    }

    @Test
    void aProjectionFailureAloneIsThrownAndRecorded() {
        IllegalStateException projectionFailure = new IllegalStateException("database went away");
        when(job.run(anyInt())).thenThrow(projectionFailure);

        assertThatThrownBy(() -> pull(true, OCTOBER).run()).isSameAs(projectionFailure);
        assertThat(projectionRuns()).singleElement().satisfies(run -> assertThat(run)
                .containsEntry("status", "FAILED"));
    }

    /** A season is named for the year it starts in: February 2027 is still the 2026 season. */
    @Test
    void theSeasonProjectedIsTheCurrentOneByTheClock() {
        when(job.run(anyInt())).thenReturn(new ProjectionRun(2026, Optional.empty(), 0, 0, 0, 0));

        pull(true, Clock.fixed(Instant.parse("2027-02-03T11:00:00Z"), ZoneId.of("America/New_York"))).run();

        verify(job).run(2026);
    }

    /** Only the 6:00 AM pull projects: the others read nothing a projection is made from. */
    @Test
    void theOtherPullsReadTheirSourcesAndDoNotProject() {
        pull(true, OCTOBER).evening();
        verify(ingest).ingestEvening();
        pull(true, OCTOBER).sunday();
        verify(ingest).ingestSleeper();
        pull(true, OCTOBER).forecasts();
        verify(ingest).ingestForecasts();

        verifyNoInteractions(job);
    }

    /** After every pull that reads injuries, stats or Sleeper, and never before it. Weather changes no call. */
    @Test
    void theInjuryCallsFollowEveryPullThatCanChangeOne() {
        when(job.run(2026)).thenReturn(new ProjectionRun(2026, Optional.empty(), 0, 0, 0, 0));
        InOrder order = inOrder(ingest, job, calls);

        pull(true, OCTOBER).run();
        order.verify(ingest).ingestCurrentSeason();
        order.verify(job).run(2026);
        order.verify(calls).run(2026);
        pull(true, OCTOBER).evening();
        order.verify(ingest).ingestEvening();
        order.verify(calls).run(2026);
        pull(true, OCTOBER).sunday();
        order.verify(ingest).ingestSleeper();
        order.verify(calls).run(2026);
        pull(true, OCTOBER).forecasts();
        order.verify(ingest).ingestForecasts();
        order.verifyNoMoreInteractions();

        assertThat(runs(InjuryCallJob.SOURCE)).hasSize(3).allSatisfy(run -> assertThat(run)
                .containsEntry("status", "SUCCESS").containsEntry("rows_read", 700).containsEntry("rows_upserted", 40));
    }

    /** Sleeper can fail on an evening the injury file came in. Both are said, and the calls are made. */
    @Test
    void theInjuryCallsAreMadeAfterAFailedPullAndTheirOwnFailureIsRecorded() {
        IngestException pullFailure = new IngestException("sleeper 500");
        IllegalStateException callFailure = new IllegalStateException("database went away");
        doThrow(pullFailure).when(ingest).ingestEvening();
        when(calls.run(anyInt())).thenThrow(callFailure);

        assertThatThrownBy(() -> pull(true, OCTOBER).evening()).isSameAs(pullFailure)
                .satisfies(e -> assertThat(e.getSuppressed()).containsExactly(callFailure));
        assertThat(runs(InjuryCallJob.SOURCE)).singleElement().satisfies(run -> assertThat(run)
                .containsEntry("status", "FAILED")
                .containsEntry("error", "java.lang.IllegalStateException: database went away"));
    }

    @Test
    void noWeekLeftToCallIsSkipped() {
        when(calls.run(anyInt())).thenReturn(new InjuryCallJob.Run(2026, null, 0, 0, 0));
        pull(true, OCTOBER).evening();
        assertThat(runs(InjuryCallJob.SOURCE)).singleElement().satisfies(run -> assertThat(run)
                .containsEntry("status", "SKIPPED").containsEntry("error", "no week left to call in 2026"));
    }

    /** By hand it is one pass: the calls come after Sleeper, the signals after everything, and each once. */
    @Test
    void aOneShotMakesTheInjuryCallsOnceAfterSleeperAndTheSignalsLast() {
        when(job.run(2026)).thenReturn(new ProjectionRun(2026, Optional.empty(), 0, 0, 0, 0));
        pull(true, OCTOBER).once();
        InOrder order = inOrder(ingest, calls, signals);
        order.verify(ingest).ingestSleeper();
        order.verify(calls).run(2026);
        order.verify(ingest).ingestForecasts();
        order.verify(signals).run(2026);
        order.verifyNoMoreInteractions();
        verify(calls).run(2026);
        verify(signals).run(2026);
    }

    /** They are made from the projections, the calls, the lines and the forecasts, so they follow every pull. */
    @Test
    void theWeeksSignalsFollowEveryPull() {
        when(job.run(2026)).thenReturn(new ProjectionRun(2026, Optional.empty(), 0, 0, 0, 0));
        InOrder order = inOrder(ingest, job, calls, signals);

        pull(true, OCTOBER).run();
        order.verify(calls).run(2026);
        order.verify(signals).run(2026);
        pull(true, OCTOBER).evening();
        order.verify(calls).run(2026);
        order.verify(signals).run(2026);
        pull(true, OCTOBER).sunday();
        order.verify(calls).run(2026);
        order.verify(signals).run(2026);
        pull(true, OCTOBER).forecasts();
        order.verify(ingest).ingestForecasts();
        order.verify(signals).run(2026);
        order.verifyNoMoreInteractions();

        assertThat(runs(WeekSignalJob.SOURCE)).hasSize(4).allSatisfy(run -> assertThat(run)
                .containsEntry("status", "SUCCESS").containsEntry("rows_read", 455)
                .containsEntry("rows_upserted", 900));
    }

    /** A stadium weather.gov fails on costs that forecast, not the signals of everybody else. */
    @Test
    void theSignalsAreMadeAfterAFailedPullAndTheirOwnFailureIsRecorded() {
        IngestException pullFailure = new IngestException("weather.gov 500");
        IllegalStateException signalFailure = new IllegalStateException("database went away");
        doThrow(pullFailure).when(ingest).ingestForecasts();
        when(signals.run(anyInt())).thenThrow(signalFailure);

        assertThatThrownBy(() -> pull(true, OCTOBER).forecasts()).isSameAs(pullFailure)
                .satisfies(e -> assertThat(e.getSuppressed()).containsExactly(signalFailure));
        assertThat(runs(WeekSignalJob.SOURCE)).singleElement().satisfies(run -> assertThat(run)
                .containsEntry("status", "FAILED")
                .containsEntry("error", "java.lang.IllegalStateException: database went away"));
    }

    @Test
    void noWeekLeftForSignalsIsSkipped() {
        when(signals.run(anyInt())).thenReturn(new WeekSignalJob.Run(2026, null, 0, 0, 0));
        pull(true, OCTOBER).forecasts();
        assertThat(runs(WeekSignalJob.SOURCE)).singleElement().satisfies(run -> assertThat(run)
                .containsEntry("status", "SKIPPED").containsEntry("error", "no regular-season week left in 2026"));
    }

    /** The three jobs together: each runs once, in one order, and one that fails costs the ones after it nothing. */
    @Test
    void callsThenSignalsThenKickersAndDefenses_whateverFails() {
        IllegalStateException callFailure = new IllegalStateException("calls");
        IllegalStateException signalFailure = new IllegalStateException("signals");
        when(calls.run(2026)).thenThrow(callFailure);
        when(signals.run(2026)).thenThrow(signalFailure);

        assertThatThrownBy(() -> pull(true, OCTOBER).evening()).isSameAs(callFailure)
                .satisfies(e -> assertThat(e.getSuppressed()).containsExactly(signalFailure));

        InOrder order = inOrder(ingest, calls, signals, streamers);
        order.verify(ingest).ingestEvening();
        order.verify(calls).run(2026);
        order.verify(signals).run(2026);
        order.verify(streamers).run(2026);
        order.verifyNoMoreInteractions();
        assertThat(runs(InjuryCallJob.SOURCE)).singleElement().satisfies(r -> assertThat(r).containsEntry("status", "FAILED"));
        assertThat(runs(WeekSignalJob.SOURCE)).singleElement().satisfies(r -> assertThat(r).containsEntry("status", "FAILED"));
        assertThat(runs(StreamerJob.SOURCE)).singleElement().satisfies(r -> assertThat(r).containsEntry("status", "SUCCESS"));
    }

    /** Every pull can move a line, a kicker or the wind, so kickers and defenses come last after each of them. */
    @Test
    void everyPullEndsWithKickersAndDefenses() {
        DailyPull pull = pull(true, OCTOBER);
        when(job.run(2026)).thenReturn(new ProjectionRun(2026, Optional.empty(), 0, 0, 0, 0));
        List<Runnable> pulls = List.of(pull::run, pull::evening, pull::sunday, pull::forecasts, pull::once);
        for (Runnable each : pulls) {
            org.mockito.Mockito.clearInvocations(ingest, calls, streamers);
            each.run();
            InOrder order = inOrder(ingest, calls, streamers);
            order.verify(streamers).run(2026);
            order.verifyNoMoreInteractions();
        }
        assertThat(runs(StreamerJob.SOURCE)).hasSize(5).first().satisfies(run -> assertThat(run)
                .containsEntry("status", "SUCCESS").containsEntry("rows_read", 800).containsEntry("rows_upserted", 790));
    }

    @Test
    void aFailedStreamerRunIsRecordedAndCostsNothingElse() {
        when(streamers.run(2026)).thenThrow(new IllegalStateException("no such team"));
        assertThatThrownBy(() -> pull(true, OCTOBER).forecasts()).hasMessage("no such team");
        verify(ingest).ingestForecasts();
        assertThat(runs(StreamerJob.SOURCE)).singleElement()
                .satisfies(run -> assertThat(run).containsEntry("status", "FAILED"));

        pull(false, OCTOBER).forecasts();
        assertThat(runs(StreamerJob.SOURCE)).as("the switch is off").hasSize(1);
    }

    /** A one-shot is a whole day by hand, and neither failure before them costs it the forecasts. */
    @Test
    void aOneShotPullsSleeperAndForecastsEvenAfterFailures() {
        IngestException ingestFailure = new IngestException("stats file 500");
        IngestException sleeperFailure = new IngestException("sleeper 500");
        doThrow(ingestFailure).when(ingest).ingestCurrentSeason();
        doThrow(sleeperFailure).when(ingest).ingestSleeper();

        assertThatThrownBy(() -> pull(false, OCTOBER).once()).isSameAs(ingestFailure)
                .satisfies(e -> assertThat(e.getSuppressed()).containsExactly(sleeperFailure));
        verify(ingest).ingestForecasts();
    }

    private DailyPull pull(boolean jobEnabled, Clock clock) {
        return new DailyPull(ingest, job, calls, signals, streamers, new ProjectionProperties("weighted-average-v1", jobEnabled),
                new IngestRunRecorder(db.jdbc),
                new IngestProperties("https://example.invalid", "https://example.invalid", null, 2020,
                        "0 0 6 * * *", false, false, false, Duration.ofMinutes(3)),
                clock);
    }

    private List<Map<String, Object>> projectionRuns() {
        return runs(ProjectionJob.SOURCE);
    }

    private List<Map<String, Object>> runs(String source) {
        return db.jdbc.queryForList("SELECT * FROM ingest_runs WHERE source = ? ORDER BY id", source);
    }
}
