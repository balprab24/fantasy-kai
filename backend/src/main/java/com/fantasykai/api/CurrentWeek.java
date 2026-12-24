package com.fantasykai.api;

import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.projections.CurrentTargetWeek;
import com.fantasykai.query.GameQueryRepository;
import java.time.Clock;
import java.time.Instant;
import org.springframework.stereotype.Component;

/** The week being played, for an endpoint asked without one: the one {@code /projections} is on, then the playoffs. */
@Component
class CurrentWeek {

    private final CurrentTargetWeek targetWeek;
    private final GameQueryRepository games;
    private final IngestProperties ingest;
    private final Clock clock;

    CurrentWeek(CurrentTargetWeek targetWeek, GameQueryRepository games, IngestProperties ingest, Clock clock) {
        this.targetWeek = targetWeek;
        this.games = games;
        this.ingest = ingest;
        this.clock = clock;
    }

    int season() {
        return ingest.currentSeason(clock);
    }

    /** Null when the season has no week left. */
    Integer of(int season) {
        Instant now = clock.instant();
        return targetWeek.resolve(season, now).map(target -> target.week().week())
                .or(() -> games.playoffWeek(season, now))
                .orElse(null);
    }
}
