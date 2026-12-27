package com.fantasykai.api;

import com.fantasykai.leagues.LeagueRosters.Owned;
import com.fantasykai.leagues.LeagueRosters.Owner;
import com.fantasykai.leagues.LeagueStreamerRules;
import com.fantasykai.query.StreamerQueryRepository.DefenseFacts;
import com.fantasykai.query.StreamerQueryRepository.DefenseRow;
import com.fantasykai.query.StreamerQueryRepository.KickerFacts;
import com.fantasykai.query.StreamerQueryRepository.KickerRow;
import com.fantasykai.query.StreamerQueryRepository.Projected;
import com.fantasykai.query.StreamerQueryRepository.Step;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StreamerScore;
import com.fantasykai.streamers.StreamerModel;
import com.fantasykai.streamers.StreamerModel.Reason;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.Function;
import java.util.stream.IntStream;
import java.util.stream.Stream;

/**
 * One week's defenses and kickers, best first.
 *
 * <p>What the order is worth was measured (docs/perf/streamers.md). For defenses it predicted scores better than recent
 * points did, in 2018 to 2025 and in 2026. For kickers it is close to a coin flip. Neither beat the ones that were
 * drafted in 2026. The lead defenses had from 2018 to 2025 may only be given next to that, and no such claim may be
 * made for kickers.
 *
 * @param week      null when the season has no week left to show. Empty lists are the playoffs, a week from before
 *                  there were any projections, or a job that has not run
 * @param updatedAt when the newest of them was made
 * @param league    null without a league: then the points are Sleeper's default scoring, and nobody has an owner
 */
public record StreamerWeek(int season, Integer week, Instant updatedAt, League league, List<Defense> defenses,
        List<Kicker> kickers) {

    /**
     * @param ownDefenseScoring false when the league pays nothing for defenses, and the points are Sleeper's defaults
     * @param ownKickerScoring  the same for kickers
     * @param unmatched         roster spots we could not match, one of whom may be a kicker listed as free
     */
    public record League(long id, boolean ownDefenseScoring, boolean ownKickerScoring, int unmatched) {}

    /**
     * @param opponentPoints      what the betting line says the opponent scores; null while there is no line, and then
     *                            the projection assumes an average game
     * @param sacksGivenUp        what the opponent has allowed a game lately, the newest games counting most
     * @param interceptionsThrown the same
     * @param pressureAllowed     the share of the opponent's dropbacks lately where its quarterback was hit or sacked. This
     *                            and everything down to {@code startersOut} is null when it is not known, never 0
     * @param opponentPace        seconds of clock between the opponent's snaps lately, in close games
     * @param ownPace             the same for the defense's own offense
     * @param indoors             a dome, or a moving roof that is closed or that nobody has called yet
     * @param wind                the highest in the forecast, in miles an hour; null indoors, as are the next two
     * @param temp                Fahrenheit
     * @param rainChance          percent
     * @param startersOut         its own starters listed Out or Doubtful, or on a reserve list
     * @param notCounted          true, and in none of the points above or in {@code why}
     * @param owner               null when he is free, or no league was asked about
     */
    public record Defense(int rank, String team, Game game, double points, Double opponentPoints, double sacksGivenUp,
            double interceptionsThrown, Double pressureAllowed, Double opponentPace, Double ownPace, Boolean indoors,
            Double wind, Double temp, Double rainChance, Integer startersOut, DefenseFacts notCounted, Why why, List<StreamerScore.Part> parts,
            Owner owner) {}

    /**
     * @param rosteredPct percent of Sleeper's leagues that have him. Null is that Sleeper did not list him, never 0.
     *                    Sleeper's number for a defense is not stored yet, so defenses have none
     * @param teamPoints  what the betting line says his team scores; null while there is no line
     * @param indoors     a dome, or a moving roof that is closed or that nobody has called yet
     * @param wind        the highest in the forecast, in miles an hour; null indoors and without a forecast
     * @param notCounted  true, and in none of the points above or in {@code why}. Whether he kicks indoors is counted, in
     *                    WEATHER, so it is not in here
     */
    public record Kicker(int rank, long playerId, String name, String team, BigDecimal rosteredPct, Game game,
            double points, Double teamPoints, boolean indoors, Double wind, KickerFacts notCounted, Why why, List<StreamerScore.Part> parts,
            Owner owner) {}

    /**
     * @param kickoff  what says whether the game has started
     * @param lockedAt the kickoff, set by the first pull after it, so it can be null for hours after the game began. A
     *                 locked projection is what we said before the game and never changes
     */
    public record Game(String opponent, boolean home, Instant kickoff, Instant lockedAt) {}

    /**
     * How the points came to be: the average one, and what each thing moved it by. Rounded one by one, so they can miss
     * the total by a hundredth or two.
     *
     * @param average what an average defense, or kicker, is projected for under the same scoring
     */
    public record Why(double average, List<Moved> moved) {}

    public record Moved(Reason reason, double points) {}

    static StreamerWeek of(int season, Integer week, List<DefenseRow> defenses, List<KickerRow> kickers, Owned league) {
        LeagueStreamerRules rules = league == null ? LeagueStreamerRules.DEFAULT : league.rules();
        List<Scored<DefenseRow>> d = ranked(defenses, DefenseRow::projected, row -> line -> StreamerModel
                .load(row.projected().provider()).scoreDefense(rules.defenses(), line));
        List<Scored<KickerRow>> k = ranked(kickers, KickerRow::projected, row -> rules.kickers()::kicker);
        Instant updated = Stream.concat(defenses.stream().map(DefenseRow::projected), kickers.stream().map(KickerRow::projected))
                .map(Projected::generatedAt).max(Comparator.naturalOrder()).orElse(null);
        return new StreamerWeek(season, week, updated,
                league == null ? null : new League(league.leagueId(), rules.defensesOwn(), rules.kickersOwn(),
                        league.unmatched()),
                IntStream.range(0, d.size()).mapToObj(i -> {
                    DefenseRow row = d.get(i).row();
                    return new Defense(i + 1, row.projected().team(), game(row.projected()), d.get(i).points(),
                            row.opponentPoints(), row.sacksGivenUp(), row.interceptionsThrown(), row.pressureAllowed(),
                            row.opponentPace(), row.ownPace(), row.indoors(), row.wind(), row.temp(), row.rainChance(),
                            row.startersOut(), row.facts(), d.get(i).why(), d.get(i).score().parts(),
                            league == null ? null : league.defenses().get(row.projected().teamId()));
                }).toList(),
                IntStream.range(0, k.size()).mapToObj(i -> {
                    KickerRow row = k.get(i).row();
                    return new Kicker(i + 1, row.playerId(), row.name(), row.projected().team(), row.rosteredPct(),
                            game(row.projected()), k.get(i).points(), row.teamPoints(), row.indoors(), row.wind(),
                            row.facts(), k.get(i).why(), k.get(i).score().parts(),
                            league == null ? null : league.players().get(row.playerId()));
                }).toList());
    }

    private record Scored<T>(T row, Projected projected, StreamerScore score, Why why) {

        /** Once, here, at the boundary. */
        double points() {
            return ScoringEngine.roundForDisplay(score.total());
        }
    }

    /** By unrounded points; two that are level go by team, so the order is the same every time. */
    private static <T> List<Scored<T>> ranked(List<T> rows, Function<T, Projected> projected,
            Function<T, Function<double[], StreamerScore>> scorer) {
        return rows.stream().map(row -> {
            Projected p = projected.apply(row);
            Function<double[], StreamerScore> score = scorer.apply(row);
            StreamerScore total = score.apply(p.line());
            return new Scored<>(row, p, total, why(p.steps(), total.total(), score));
        }).sorted(Comparator.comparingDouble((Scored<T> s) -> -s.score().total()).thenComparing(s -> s.projected().team()))
                .toList();
    }

    /** Each step's points less the one before it. The last step, recent form, ends at the projection itself. */
    private static Why why(List<Step> steps, double total, Function<double[], StreamerScore> score) {
        double average = score.apply(steps.getFirst().line()).total();
        double before = average;
        List<Moved> moved = new ArrayList<>();
        for (Step step : steps.subList(1, steps.size())) {
            double after = score.apply(step.line()).total();
            moved.add(new Moved(Reason.valueOf(step.reason()), ScoringEngine.roundForDisplay(after - before)));
            before = after;
        }
        moved.add(new Moved(Reason.FORM, ScoringEngine.roundForDisplay(total - before)));
        return new Why(ScoringEngine.roundForDisplay(average), moved);
    }

    private static Game game(Projected p) {
        return new Game(p.opponent(), p.home(), p.kickoff(), p.lockedAt());
    }
}
