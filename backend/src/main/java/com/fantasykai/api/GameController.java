package com.fantasykai.api;

import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.projections.CurrentTargetWeek;
import com.fantasykai.projections.StartingQuarterbacks;
import com.fantasykai.query.GameQueryRepository;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// No @Validated: see RankingsController.

/**
 * A week's games: what each team should score, its quarterback, the line and the latest forecast (roadmap P8).
 * The players a game changes most join it with their signals (P7).
 */
@RestController
@RequestMapping("/api/v1/games")
class GameController {

    /** A playoff week is over this long after its last kickoff. */
    private static final Duration PLAYOFF_GAME_OVER = Duration.ofHours(12);

    private final GameQueryRepository games;
    private final StartingQuarterbacks quarterbacks;
    private final CurrentTargetWeek targetWeek;
    private final IngestProperties ingest;
    private final Clock clock;

    GameController(GameQueryRepository games, StartingQuarterbacks quarterbacks, CurrentTargetWeek targetWeek,
            IngestProperties ingest, Clock clock) {
        this.games = games;
        this.quarterbacks = quarterbacks;
        this.targetWeek = targetWeek;
        this.ingest = ingest;
        this.clock = clock;
    }

    /** Without a week, the one being played: the week {@code /projections} is on, then the playoffs. */
    @GetMapping
    GameWeek week(
            @RequestParam(required = false) @Min(1999) @Max(2100) Integer season,
            @RequestParam(required = false) @Min(1) @Max(22) Integer week) {
        int of = season == null ? ingest.currentSeason(clock) : season;
        Integer shown = week == null ? currentWeek(of) : week;
        if (shown == null) {
            return new GameWeek(of, null, List.of());
        }
        var starters = quarterbacks.forWeek(of, shown);
        return new GameWeek(of, shown,
                games.week(of, shown).stream().map(row -> GameWeek.game(row, starters)).toList());
    }

    private Integer currentWeek(int season) {
        Instant now = clock.instant();
        return targetWeek.resolve(season, now).map(target -> target.week().week())
                .or(() -> games.playoffWeek(season, now.minus(PLAYOFF_GAME_OVER)))
                .orElse(null);
    }
}
