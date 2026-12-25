package com.fantasykai.ingest;

import com.fantasykai.injuries.InjuryCallJob;
import com.fantasykai.projections.ProjectionJob;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.ProjectionRun;
import com.fantasykai.signals.WeekSignalJob;
import com.fantasykai.streamers.StreamerJob;
import java.time.Clock;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * The daily job: the current season's ingest, then next week's projections, then who is hurt, then what
 * moves each player off his usual numbers.
 *
 * <p>The one entrypoint {@link IngestScheduler} in the deployed JVM and {@link IngestOnceRunner}
 * for a one-shot run share, so they cannot drift into doing different things. The other
 * pulls do not project: they read injuries, lines, Sleeper and forecasts, and a projection is
 * made from stats and rosters. An injury designation reaches the board when it is read.
 * The injury calls are made from those, so they follow every pull that can change one. The week's signals
 * are made from all of it, the calls and the forecasts included, so they follow every pull. Kickers and defenses
 * come last in every pull: a line, a kicker who is hurt and the wind each move one.
 *
 * <p>The projection job runs <em>even when the ingest failed</em>. It reads only what is
 * stored, and the ingest is deliberately non-transactional ({@link IngestService}): a failed
 * pull leaves every row it wrote and the rest as they were, so projecting from that is
 * projecting from what the board shows, and tomorrow's run repairs both. The ingest's failure
 * is still the one thrown -- a projection failure rides along as suppressed -- so the process
 * exits non-zero and {@code ingest_runs} carries both.
 *
 * <p>The projection run gets its own {@code ingest_runs} row, {@value ProjectionJob#SOURCE}, so
 * {@code ingestFreshness} reports a failed run with no change of its own. The injury calls have
 * theirs too, {@value InjuryCallJob#SOURCE}, and so do the signals, {@value WeekSignalJob#SOURCE}, and the kickers and
 * defenses, {@value StreamerJob#SOURCE}. A job that stops running is not noticed by itself: only the pulls it follows
 * are. One switch turns all four off.
 */
@Component
public class DailyPull {

    private static final Logger log = LoggerFactory.getLogger(DailyPull.class);

    private final IngestService ingest;
    private final ProjectionJob projections;
    private final InjuryCallJob injuryCalls;
    private final WeekSignalJob signals;
    private final StreamerJob streamers;
    private final ProjectionProperties projectionProperties;
    private final IngestRunRecorder recorder;
    private final IngestProperties ingestProperties;
    private final Clock clock;

    public DailyPull(IngestService ingest, ProjectionJob projections, InjuryCallJob injuryCalls,
            WeekSignalJob signals, StreamerJob streamers, ProjectionProperties projectionProperties, IngestRunRecorder recorder,
            IngestProperties ingestProperties, Clock clock) {
        this.ingest = ingest;
        this.projections = projections;
        this.injuryCalls = injuryCalls;
        this.signals = signals;
        this.streamers = streamers;
        this.projectionProperties = projectionProperties;
        this.recorder = recorder;
        this.ingestProperties = ingestProperties;
        this.clock = clock;
    }

    /** 6:00 AM every day: nflverse, then the projections. */
    public void run() {
        inTurn(ingest::ingestCurrentSeason, this::project, this::callInjuries, this::findSignals, this::projectStreamers);
    }

    /** 8:00 PM Monday to Saturday. */
    public void evening() {
        inTurn(ingest::ingestEvening, this::callInjuries, this::findSignals, this::projectStreamers);
    }

    /** 11:45 AM Sunday. */
    public void sunday() {
        inTurn(ingest::ingestSleeper, this::callInjuries, this::findSignals, this::projectStreamers);
    }

    /** 6:00 AM, noon and 6:00 PM every day, and 10:00 AM Sunday. */
    public void forecasts() {
        inTurn(ingest::ingestForecasts, this::findSignals, this::projectStreamers);
    }

    /** Everything a day holds, by hand. Sleeper is left alone if today's call is spent. */
    public void once() {
        inTurn(ingest::ingestCurrentSeason, this::project, ingest::ingestSleeper, this::callInjuries,
                ingest::ingestForecasts, this::findSignals, this::projectStreamers);
    }

    /** Each step runs whatever happened to the one before it; the first failure is the one thrown. */
    private static void inTurn(Runnable... steps) {
        RuntimeException failure = null;
        for (Runnable step : steps) {
            try {
                step.run();
            } catch (RuntimeException e) {
                if (failure == null) {
                    failure = e;
                } else {
                    failure.addSuppressed(e);
                }
            }
        }
        if (failure != null) {
            throw failure;
        }
    }

    private void project() {
        int season = ingestProperties.currentSeason(clock);
        recorded(ProjectionJob.SOURCE, "no regular-season week left to project in " + season, () -> {
            ProjectionRun run = projections.run(season);
            return run.week().isEmpty() ? null
                    : IngestResult.of(ProjectionJob.SOURCE, run.candidates(), run.written());
        });
    }

    private void callInjuries() {
        int season = ingestProperties.currentSeason(clock);
        recorded(InjuryCallJob.SOURCE, "no week left to call in " + season, () -> {
            InjuryCallJob.Run run = injuryCalls.run(season);
            return run.week() == null ? null
                    : IngestResult.of(InjuryCallJob.SOURCE, run.rostered(), run.written());
        });
    }

    private void findSignals() {
        int season = ingestProperties.currentSeason(clock);
        recorded(WeekSignalJob.SOURCE, "no regular-season week left in " + season, () -> {
            WeekSignalJob.Run run = signals.run(season);
            return run.week() == null ? null
                    // A player has up to four, so what was written is not a share of what was read.
                    : new IngestResult(WeekSignalJob.SOURCE, run.projected(), run.written(), 0);
        });
    }

    private void projectStreamers() {
        int season = ingestProperties.currentSeason(clock);
        recorded(StreamerJob.SOURCE, "no regular-season week left to project in " + season, () -> {
            StreamerJob.Run run = streamers.run(season);
            return run.week() == null ? null
                    : IngestResult.of(StreamerJob.SOURCE, 2 * run.sides(), run.kickers() + run.defenses());
        });
    }

    /**
     * One run of a job, bookended in {@code ingest_runs} like every ingest source. Off, it is neither
     * run nor recorded.
     *
     * @param job null for nothing left to do, which is recorded as skipped and why
     */
    private void recorded(String source, String nothingLeft, Supplier<IngestResult> job) {
        if (!projectionProperties.jobEnabled()) {
            log.info("{} is off (fantasykai.projections.job-enabled=false); not run", source);
            return;
        }
        long runId = recorder.start(source);
        try {
            IngestResult result = job.get();
            if (result == null) {
                log.info("{}: {}", source, nothingLeft);
                recorder.skip(runId, nothingLeft);
            } else {
                recorder.succeed(runId, result);
            }
        } catch (RuntimeException e) {
            log.error("{} failed", source, e);
            recorder.fail(runId, e);
            throw e;
        }
    }
}
