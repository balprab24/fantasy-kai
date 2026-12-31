package com.fantasykai.ingest;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Orchestrates a pull-parse-upsert cycle and records every step in ingest_runs.
 *
 * <p>Each source gets its own run row, so "how many rows did the pipeline move"
 * is answerable per source rather than as one opaque total.
 *
 * <p>Deliberately not transactional. Upserts are idempotent, so a mid-run
 * failure leaves the rows already written in place and a FAILED row in
 * ingest_runs -- degraded rather than down, and a re-run repairs it.
 *
 * <p><strong>One source failing stops no other.</strong> Every source gets its turn, reading
 * what is stored if the one before it failed, and the first failure is thrown at the end with
 * the rest suppressed. Until V12 the first failure ended the pull, which cost nothing while a
 * re-run could repair everything. A day of injuries or lines cannot be re-run: a renamed column
 * in the snap file must not lose one. The exception is a source that copies another's rows
 * ({@link Ingestor#copiesFrom}), which has nothing to copy when that one failed.
 */
@Service
public class IngestService {

    private static final Logger log = LoggerFactory.getLogger(IngestService.class);

    private final TeamIngestor teams;
    private final PlayerIngestor players;
    private final GameIngestor games;
    private final StatIngestor stats;
    private final KickingDefenseIngestor kickingDefense;
    private final DefenseFactorIngestor defenseFactors;
    private final SnapCountIngestor snaps;
    private final PlayerRoleIngestor roles;
    private final ExpectedStatsIngestor expected;
    private final RosterWeekIngestor rosters;
    private final InjuryReportIngestor injuries;
    private final InjuryDayIngestor injuryDay;
    private final LineDayIngestor lineDay;
    private final SleeperIngestor sleeper;
    private final ForecastIngestor forecasts;
    private final IntegrityChecks integrity;
    private final IngestRunRecorder recorder;
    private final IngestProperties props;
    private final Clock clock;

    public IngestService(TeamIngestor teams, PlayerIngestor players, GameIngestor games,
            StatIngestor stats, KickingDefenseIngestor kickingDefense, DefenseFactorIngestor defenseFactors,
            SnapCountIngestor snaps, PlayerRoleIngestor roles, ExpectedStatsIngestor expected,
            RosterWeekIngestor rosters,
            InjuryReportIngestor injuries, InjuryDayIngestor injuryDay, LineDayIngestor lineDay,
            SleeperIngestor sleeper, ForecastIngestor forecasts, IntegrityChecks integrity,
            IngestRunRecorder recorder, IngestProperties props, Clock clock) {
        this.teams = teams;
        this.players = players;
        this.games = games;
        this.stats = stats;
        this.kickingDefense = kickingDefense;
        this.defenseFactors = defenseFactors;
        this.snaps = snaps;
        this.roles = roles;
        this.expected = expected;
        this.rosters = rosters;
        this.injuries = injuries;
        this.injuryDay = injuryDay;
        this.lineDay = lineDay;
        this.sleeper = sleeper;
        this.forecasts = forecasts;
        this.integrity = integrity;
        this.recorder = recorder;
        this.props = props;
        this.clock = clock;
    }

    /** Every season from the configured first season through the current one, and Sleeper. */
    public List<IngestResult> backfill() {
        int current = props.currentSeason(clock);
        List<Integer> seasons = IntStream.rangeClosed(props.firstSeason(), current).boxed().toList();
        log.info("backfilling seasons {}", seasons);
        Pull pull = new Pull();
        pull.run(teams, current);
        pull.run(players, current);
        pull.run(games, () -> games.ingest(seasons)); // one file holds every season
        for (int season : seasons) {
            pull.run(stats, season);
            pull.run(kickingDefense, season);
            pull.run(snaps, season);
            pull.run(roles, season);
            pull.run(expected, season);
        }
        pull.run(defenseFactors, current); // and the two seasons before it
        // Availability is current information: who is on which roster, and this week's injury
        // report. Only the season being played is read -- by the daily pull and by a backfill
        // alike -- because nothing in production needs another (architecture section 6). After
        // the player master, which the rows are tied to, and before DailyPull projects.
        for (Ingestor source : List.of(rosters, injuries, injuryDay, lineDay, sleeper)) {
            pull.run(source, current);
        }
        integrity.verifyAfterIngest();
        return pull.finish();
    }

    /** 6:00 AM: everything nflverse has for the current season. Not Sleeper, whose one call is later. */
    public List<IngestResult> ingestCurrentSeason() {
        Pull pull = pull(teams, players, games, stats, kickingDefense, defenseFactors, snaps, roles, expected, rosters,
                injuries, injuryDay, lineDay);
        integrity.verifyAfterIngest();
        return pull.finish();
    }

    /** 8:00 PM Monday to Saturday: the day's practice reports, the lines, Sleeper and that morning's expected stats. */
    public List<IngestResult> ingestEvening() {
        return pull(games, injuries, injuryDay, lineDay, sleeper, expected).finish();
    }

    /** 11:45 AM Sunday, once the 1:00 games' inactives are in, and part of a one-shot pull. */
    public List<IngestResult> ingestSleeper() {
        return pull(sleeper).finish();
    }

    /** weather.gov, on a schedule of its own: nothing else waits for it, and it waits for nothing. */
    public List<IngestResult> ingestForecasts() {
        return pull(forecasts).finish();
    }

    private Pull pull(Ingestor... sources) {
        int season = props.currentSeason(clock);
        Pull pull = new Pull();
        for (Ingestor source : sources) {
            pull.run(source, season);
        }
        return pull;
    }

    private enum Outcome { STORED, NOTHING_YET, FAILED }

    /** One pass over some sources, in order: what each did, and what went wrong. */
    private final class Pull {

        private final List<IngestResult> results = new ArrayList<>();
        private final Map<String, Outcome> outcomes = new HashMap<>();
        private RuntimeException failure;

        void run(Ingestor ingestor, int season) {
            run(ingestor, () -> ingestor.ingest(season));
        }

        void run(Ingestor ingestor, Supplier<IngestResult> work) {
            String source = ingestor.source();
            try {
                if (ingestor.spentToday()) {
                    // No row: a SKIPPED one would become the source's latest and hide a failure.
                    log.info("{} already had today's pull; left alone", source);
                    return;
                }
                Outcome original = ingestor.copiesFrom().map(outcomes::get).orElse(Outcome.STORED);
                if (original == Outcome.FAILED) {
                    log.warn("{} not run: {} failed, so there is nothing new to copy", source,
                            ingestor.copiesFrom().orElseThrow());
                    return;
                }
                record(source, original == Outcome.NOTHING_YET ? () -> {
                    throw new AssetNotPublishedException(ingestor.copiesFrom().orElseThrow() + " has nothing yet");
                } : work);
            } catch (RuntimeException e) {
                outcomes.put(source, Outcome.FAILED);
                if (failure == null) {
                    failure = e;
                } else if (failure != e) {
                    failure.addSuppressed(e);
                }
            }
        }

        private void record(String source, Supplier<IngestResult> work) {
            long runId = recorder.start(source);
            try {
                IngestResult result = work.get();
                recorder.succeed(runId, result);
                results.add(result);
                outcomes.put(source, Outcome.STORED);
                log.info("ingested {}: read={} upserted={} skipped={}",
                        source, result.rowsRead(), result.rowsUpserted(), result.rowsSkipped());
            } catch (AssetNotPublishedException e) {
                // The season has not started, or this week is not out yet. Carry on.
                log.info("{} has nothing to ingest yet: {}", source, e.getMessage());
                recorder.skip(runId, e.getMessage());
                results.add(new IngestResult(source, 0, 0, 0));
                outcomes.put(source, Outcome.NOTHING_YET);
            } catch (RuntimeException e) {
                log.error("ingest failed for {}", source, e);
                recorder.fail(runId, e);
                throw e;
            }
        }

        /** @throws RuntimeException the first failure, once every source has had its turn */
        List<IngestResult> finish() {
            if (failure != null) {
                throw failure;
            }
            return results;
        }
    }
}
