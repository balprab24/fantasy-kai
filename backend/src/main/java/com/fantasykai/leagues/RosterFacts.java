package com.fantasykai.leagues;

import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.projections.CorruptHistoryException;
import com.fantasykai.projections.HistoricalGame;
import com.fantasykai.projections.JdbcProjectionInputs;
import com.fantasykai.projections.PlayerHistory;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.query.InjuryQueryRepository;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.streamers.StreamerResults;
import com.fantasykai.streamers.StreamerResults.Result;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.ToDoubleFunction;
import java.util.stream.DoubleStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** What a list shows beside a player's points: one team's roster, or who is free. */
@Component
class RosterFacts {

    private static final Logger log = LoggerFactory.getLogger(RosterFacts.class);
    private static final int LAST = 3;

    /**
     * @param lastThree points a game over the last three he played before this week. This season's only for a kicker or
     *                  a defense. One with no games is absent
     * @param odds      the injury list's chance that he plays, for the ones it gives one. A man who is out has none
     */
    record Facts(Map<Long, Double> lastThree, Map<Long, Double> odds) {}

    private final JdbcProjectionInputs inputs;
    private final StreamerResults streamers;
    private final InjuryQueryRepository injuries;
    private final ProjectionProperties projections;

    RosterFacts(JdbcProjectionInputs inputs, StreamerResults streamers, InjuryQueryRepository injuries,
            ProjectionProperties projections) {
        this.inputs = inputs;
        this.streamers = streamers;
        this.injuries = injuries;
        this.projections = projections;
    }

    Facts of(LeagueNow league, List<Outlook> players, ResolvedRuleset rules, LeagueStreamerRules kdst) {
        Map<Long, Double> odds = new HashMap<>();
        if (league.weeks().playing()) {
            injuries.calls(league.league().season(), league.weeks().week(), projections.provider()).stream()
                    .filter(call -> call.odds() != null && call.odds() > 0)
                    .forEach(call -> odds.put(call.player().id(), call.odds()));
        }
        return new Facts(lastThree(league, players, rules, kdst), odds);
    }

    /** {@link Facts#lastThree} alone. */
    Map<Long, Double> lastThree(LeagueNow league, List<Outlook> players, ResolvedRuleset rules, LeagueStreamerRules kdst) {
        int season = league.league().season();
        Integer week = league.weeks().week();
        Map<Long, Double> lastThree = new HashMap<>();

        Map<Long, String> skill = new HashMap<>();
        players.stream().filter(player -> ScoringPosition.ALL.contains(player.position()))
                .forEach(player -> skill.put(player.id(), player.position()));
        try {
            histories(season, week, skill).forEach((id, history) -> {
                List<HistoricalGame> games = history.games();
                lastThree.put(id, mean(games.subList(Math.max(0, games.size() - LAST), games.size()),
                        game -> ScoringEngine.score(new StatLine(skill.get(id), game.stats()), rules)));
            });
        } catch (CorruptHistoryException fault) {
            log.warn("league pages: nobody's last three games are known: {}", fault.getMessage());
        }

        if (week == null || week > 1) {
            StreamerResults.Results results = streamers.of(season, 1, week == null ? 18 : week - 1);
            for (Outlook player : players) {
                List<Result> games = TeamDefense.playerId(player.id()) == null ? results.defenses().get(player.teamId())
                        : "K".equals(player.position()) ? results.kickers().get(player.id()) : null;
                if (games != null) {
                    lastThree.put(player.id(), mean(games.subList(Math.max(0, games.size() - LAST), games.size()),
                            game -> (TeamDefense.playerId(player.id()) == null ? kdst.defenses().defense(game.line())
                                    : kdst.kickers().kicker(game.line())).total()));
                }
            }
        }
        return lastThree;
    }

    private Map<Long, PlayerHistory> histories(int season, Integer week, Map<Long, String> players) {
        // Before next season's first week is after this one's last.
        return inputs.histories(week == null ? new SeasonWeek(season + 1, 1) : new SeasonWeek(season, week),
                players.keySet());
    }

    private static <T> double mean(List<T> games, ToDoubleFunction<T> score) {
        return games.stream().mapToDouble(score).average().orElse(0);
    }
}
