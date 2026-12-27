package com.fantasykai.api;

import com.fantasykai.leagues.RankedPlayers;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.query.RankingScope;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.signals.SignalInputs;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Component;

/** The board's numbers, handed to a league's pages. Nothing is worked out here. */
@Component
class LeagueRankings implements RankedPlayers {

    private final ProjectionsService projections;
    private final RankingsService rankings;

    LeagueRankings(ProjectionsService projections, RankingsService rankings) {
        this.projections = projections;
        this.rankings = rankings;
    }

    @Override
    public List<Line> week(SeasonWeek week, long profileId, long userId) {
        ProjectionsService.WeekRows board = projections.week(profileId, userId);
        if (!week.equals(board.target())) {
            return List.of();
        }
        return board.rows().stream().map(row -> new Line(row.playerId(), row.rawPoints(), row.ranked(),
                new StatLine(row.position(), row.usualStats()), snapShare(row),
                row.starter() == null ? null : row.starter().name(), row.outOnSleeper())).toList();
    }

    @Override
    public List<SeasonLine> season(int season, long profileId, long userId) {
        Map<String, Integer> ranks = new HashMap<>();
        return rankings.rank(profileId, userId, null, season, RankingScope.SEASON, 0, Integer.MAX_VALUE).content()
                .stream().map(row -> new SeasonLine(row.playerId(), row.name(), row.position(), row.team(),
                        row.gamesPlayed(), row.rawPoints(), ranks.merge(row.position(), 1, Integer::sum)))
                .toList();
    }

    private static Double snapShare(ProjectionRow row) {
        return row.reasons().stream()
                .map(reason -> reason.inputs() instanceof SignalInputs.Role role ? role.snapShare() : null)
                .filter(Objects::nonNull).findFirst().orElse(null);
    }
}
