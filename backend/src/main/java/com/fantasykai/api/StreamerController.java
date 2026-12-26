package com.fantasykai.api;

import com.fantasykai.leagues.LeagueRosters;
import com.fantasykai.leagues.LeagueRosters.Owned;
import com.fantasykai.query.InvalidQueryParameterException;
import com.fantasykai.query.StreamerQueryRepository;
import com.fantasykai.streamers.StreamerModel;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// No @Validated: see RankingsController.

/**
 * Kickers and defenses for a week (roadmap P9). Read only: the lines are made after a pull, by {@code StreamerJob}, and
 * scored here under the league that asks.
 */
@RestController
@RequestMapping("/api/v1/streamers")
class StreamerController {

    private final StreamerQueryRepository streamers;
    private final LeagueRosters leagues;
    private final CurrentWeek currentWeek;

    StreamerController(StreamerQueryRepository streamers, LeagueRosters leagues, CurrentWeek currentWeek) {
        this.streamers = streamers;
        this.leagues = leagues;
        this.currentWeek = currentWeek;
    }

    /** Without a week, the one being played. Without a league, Sleeper's default scoring and no owners. */
    @GetMapping
    StreamerWeek week(
            @RequestParam(required = false) @Min(1999) @Max(2100) Integer season,
            @RequestParam(required = false) @Min(1) @Max(22) Integer week,
            @RequestParam(required = false) Long leagueId,
            @AuthenticationPrincipal Long userId) {
        Owned league = leagueId == null ? null : leagues.of(userId, leagueId);
        int of = season != null ? season : league != null ? league.season() : currentWeek.season();
        if (league != null && league.season() != of) {
            // Its rosters are that season's, so "free" would be about somebody else's year.
            throw new InvalidQueryParameterException(
                    "League " + leagueId + " is a " + league.season() + " league, not " + of + ".");
        }
        Integer shown = week == null ? currentWeek.of(of) : week;
        if (shown == null) {
            return StreamerWeek.of(of, null, List.of(), List.of(), league);
        }
        return StreamerWeek.of(of, shown, streamers.defenses(of, shown, StreamerModel.CURRENT),
                streamers.kickers(of, shown, StreamerModel.CURRENT), league);
    }
}
