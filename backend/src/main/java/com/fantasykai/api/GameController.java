package com.fantasykai.api;

import com.fantasykai.projections.StartingQuarterbacks;
import com.fantasykai.query.GameQueryRepository;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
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

    private final GameQueryRepository games;
    private final StartingQuarterbacks quarterbacks;
    private final CurrentWeek currentWeek;

    GameController(GameQueryRepository games, StartingQuarterbacks quarterbacks, CurrentWeek currentWeek) {
        this.games = games;
        this.quarterbacks = quarterbacks;
        this.currentWeek = currentWeek;
    }

    /** Without a week, the one being played. */
    @GetMapping
    GameWeek week(
            @RequestParam(required = false) @Min(1999) @Max(2100) Integer season,
            @RequestParam(required = false) @Min(1) @Max(22) Integer week) {
        int of = season == null ? currentWeek.season() : season;
        Integer shown = week == null ? currentWeek.of(of) : week;
        if (shown == null) {
            return new GameWeek(of, null, List.of());
        }
        var starters = quarterbacks.forWeek(of, shown);
        return new GameWeek(of, shown,
                games.week(of, shown).stream().map(row -> GameWeek.game(row, starters)).toList());
    }
}
