package com.fantasykai.leagues;

import com.fantasykai.leagues.LeaguePageDtos.Matchup;
import com.fantasykai.leagues.LeaguePageDtos.RosterPage;
import com.fantasykai.leagues.LeaguePageDtos.Table;
import com.fantasykai.leagues.LeaguePageDtos.Waivers;
import com.fantasykai.leagues.LeaguePages.Trial;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The four pages of a member's league. They read what we have stored and never ask the platform, and nothing they are
 * asked changes anything. Another member's league is a 404, as on {@link LeagueController}.
 */
@RestController
@RequestMapping("/api/v1/leagues/{id}")
class LeaguePageController {

    private final LeaguePages pages;

    LeaguePageController(LeaguePages pages) {
        this.pages = pages;
    }

    /** Every team, by what its best lineup should score. */
    @GetMapping("/table")
    Table table(@PathVariable long id, @AuthenticationPrincipal Long userId) {
        return pages.table(userId, id);
    }

    /** The member's team against this week's opponent. */
    @GetMapping("/matchup")
    Matchup matchup(@PathVariable long id, @AuthenticationPrincipal Long userId) {
        return pages.matchup(userId, id);
    }

    /** The member's best lineup, and what to do next. */
    @GetMapping("/roster")
    RosterPage roster(@PathVariable long id, @AuthenticationPrincipal Long userId) {
        return pages.roster(userId, id);
    }

    /**
     * Who is free, and what the lineup would be with some of them on the team.
     *
     * @param moves pickups being tried, in order: {@code 12:34} adds player 12 and drops 34, and {@code 12} drops
     *              whoever costs the lineup least
     */
    @GetMapping("/waivers")
    Waivers waivers(@PathVariable long id,
            @RequestParam(name = "try", defaultValue = "") @Size(max = Trial.MOST) List<String> moves,
            @AuthenticationPrincipal Long userId) {
        return pages.waivers(userId, id, moves.stream().map(Trial::of).toList());
    }
}
