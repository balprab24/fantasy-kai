package com.fantasykai.ingest;

import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Availability is current information: the roster and the injury report are read for the season
 * being played only -- by the daily pull and by a backfill of every season alike -- and after the
 * player master their rows are tied to. Plain JUnit with mocks; nothing is fetched.
 */
class IngestServiceAvailabilityTests {

    /** October 2026: the 2026 season. */
    private static final Clock OCTOBER =
            Clock.fixed(Instant.parse("2026-10-12T10:00:00Z"), ZoneId.of("America/New_York"));

    private final TeamIngestor teams = mock(TeamIngestor.class);
    private final PlayerIngestor players = mock(PlayerIngestor.class);
    private final GameIngestor games = mock(GameIngestor.class);
    private final StatIngestor stats = mock(StatIngestor.class);
    private final KickingDefenseIngestor kickingDefense = mock(KickingDefenseIngestor.class);
    private final DefenseFactorIngestor defenseFactors = mock(DefenseFactorIngestor.class);
    private final SnapCountIngestor snaps = mock(SnapCountIngestor.class);
    private final PlayerRoleIngestor roles = mock(PlayerRoleIngestor.class);
    private final ExpectedStatsIngestor expected = mock(ExpectedStatsIngestor.class);
    private final RosterWeekIngestor rosters = mock(RosterWeekIngestor.class);
    private final InjuryReportIngestor injuries = mock(InjuryReportIngestor.class);
    private final InjuryDayIngestor injuryDay = mock(InjuryDayIngestor.class);
    private final LineDayIngestor lineDay = mock(LineDayIngestor.class);
    private final SleeperIngestor sleeper = mock(SleeperIngestor.class);
    private final ForecastIngestor forecasts = mock(ForecastIngestor.class);

    private IngestService service;

    @BeforeEach
    void wire() {
        IngestResult nothing = new IngestResult("test", 0, 0, 0);
        for (Ingestor source : List.of(teams, players, games, stats, kickingDefense, defenseFactors, snaps, roles, expected,
                rosters, injuries, injuryDay, lineDay, sleeper, forecasts)) {
            when(source.source()).thenReturn("test");
            when(source.copiesFrom()).thenReturn(Optional.empty());
            when(source.ingest(anyInt())).thenReturn(nothing);
        }
        when(games.ingest(anyList())).thenReturn(nothing);
        service = new IngestService(teams, players, games, stats, kickingDefense, defenseFactors, snaps, roles, expected,
                rosters, injuries, injuryDay, lineDay, sleeper, forecasts,
                mock(IntegrityChecks.class), mock(IngestRunRecorder.class),
                new IngestProperties("https://example.invalid", "https://example.invalid", null, 2020,
                        "0 0 6 * * *", false, false, false, Duration.ofMinutes(3)),
                OCTOBER);
    }

    @Test
    void aBackfillOfEverySeasonReadsAvailabilityForTheCurrentOneOnly() {
        service.backfill();

        for (Ingestor everySeason : List.of(stats, snaps, roles, expected)) {
            verify(everySeason, times(7)).ingest(anyInt());
        }
        verify(rosters, times(1)).ingest(2026);
        verify(injuries, times(1)).ingest(2026);
        verify(rosters, never()).ingest(2025);
    }

    @Test
    void theDailyPullReadsTheCurrentSeasonsAvailability() {
        service.ingestCurrentSeason();

        verify(rosters).ingest(2026);
        verify(injuries).ingest(2026);
    }

    /** ffopportunity makes its file again after the morning pull has read it. nflverse's snaps and plays are in by then. */
    @Test
    void expectedStatsAreReadInTheEveningToo() {
        service.ingestCurrentSeason();
        verify(roles).ingest(2026);
        verify(expected).ingest(2026);

        service.ingestEvening();
        verify(roles, times(1)).ingest(anyInt());
        verify(expected, times(2)).ingest(2026);
    }

    /** weather.gov is read by its own pull, so no other pull can wait for it or fail with it. */
    @Test
    void onlyTheForecastPullReadsForecasts() {
        service.ingestCurrentSeason();
        service.ingestEvening();
        service.ingestSleeper();
        verify(forecasts, never()).ingest(anyInt());

        service.ingestForecasts();
        verify(forecasts).ingest(2026);
    }
}
