package com.fantasykai.api;

import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.query.InjuryCallRow;
import com.fantasykai.query.InjuryQueryRepository;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringProfiles;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// No @Validated: see RankingsController.

/**
 * Who is hurt, the odds each one plays, and who gets his work (roadmap P5). Read only: the calls are
 * made after a pull, by {@code InjuryCallJob}.
 */
@RestController
@RequestMapping("/api/v1/injuries")
class InjuryController {

    private static final int LAST_REGULAR_WEEK = 18;

    private final InjuryQueryRepository injuries;
    private final ScoringProfiles profiles;
    private final ProjectionProperties projections;
    private final CurrentWeek currentWeek;

    InjuryController(InjuryQueryRepository injuries, ScoringProfiles profiles, ProjectionProperties projections,
            CurrentWeek currentWeek) {
        this.injuries = injuries;
        this.profiles = profiles;
        this.projections = projections;
        this.currentWeek = currentWeek;
    }

    /** Without a week, the one being played. Without a profile, points are Half PPR. */
    @GetMapping
    InjuryWeek week(
            @RequestParam(required = false) @Min(1999) @Max(2100) Integer season,
            @RequestParam(required = false) @Min(1) @Max(22) Integer week,
            @RequestParam(required = false) Long profileId,
            @AuthenticationPrincipal Long userId) {
        ResolvedRuleset rules = profileId == null ? profiles.preset("Half PPR") : profiles.byId(profileId, userId);
        int of = season == null ? currentWeek.season() : season;
        Integer shown = week == null ? currentWeek.of(of) : week;
        if (shown == null) {
            return new InjuryWeek(of, null, null, List.of());
        }
        var practice = injuries.practice(of, shown);
        var rostered = injuries.rostered(of, shown);
        String report = reportUrl(of, shown);
        List<InjuryCallRow> calls = injuries.calls(of, shown, projections.provider());
        Instant updated = calls.stream().map(InjuryCallRow::generatedAt).max(Comparator.naturalOrder()).orElse(null);
        return new InjuryWeek(of, shown, updated, calls.stream()
                .map(row -> InjuryWeek.hurt(row, practice.getOrDefault(row.player().id(), List.of()), rostered, rules,
                        report))
                .toList());
    }

    /** 2026's reg16 and 2025's reg18 and post1 to post4 each had a report on 2026-12-24. */
    static String reportUrl(int season, int week) {
        return "https://www.nfl.com/injuries/league/" + season
                + (week <= LAST_REGULAR_WEEK ? "/reg" + week : "/post" + (week - LAST_REGULAR_WEEK));
    }
}
