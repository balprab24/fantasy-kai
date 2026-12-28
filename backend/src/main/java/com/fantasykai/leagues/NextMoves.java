package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueNow.Doing;
import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.LeaguePageDtos.Change;
import com.fantasykai.leagues.LeaguePageDtos.NextMove;
import com.fantasykai.leagues.LeaguePageDtos.PlayerLine;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.RestOfSeason.Status;
import com.fantasykai.scoring.ScoringEngine;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.function.ToDoubleFunction;
import java.util.stream.Stream;

/**
 * "Do these next": what a member can still change, most pressing first. Worked out from the lineup set on the platform.
 *
 * <ol>
 *   <li>a starter who will not play, and who to use instead;</li>
 *   <li>a man on the bench who is better than one who starts;</li>
 *   <li>a starter who may not play, and who to have ready;</li>
 *   <li>the best pickup there is, and who to drop.</li>
 * </ol>
 *
 * Each is worked out with the ones before it done, so following all of them is never worse than following some.
 */
final class NextMoves {

    private static final int MOST = 3;
    /** Under this, the injury list itself says to have a backup ready. */
    private static final double MAY_NOT_PLAY = 0.9;

    private final LeagueNow league;
    private final int week;
    private final ToDoubleFunction<Outlook> worth;
    private final Function<Outlook, PlayerLine> line;
    private final List<Held> starters = new ArrayList<>();
    private final List<Held> bench = new ArrayList<>();

    private NextMoves(LeagueNow league, List<Held> held, ToDoubleFunction<Outlook> worth,
            Function<Outlook, PlayerLine> line) {
        this.league = league;
        this.week = league.weeks().week();
        this.worth = worth;
        this.line = line;
        for (Held man : held) {
            if (!man.reserve()) {
                (league.slots().containsKey(man.starting()) ? starters : bench).add(man);
            }
        }
        bench.removeIf(man -> league.started(player(man)));
    }

    /**
     * @param worth what each is worth this week: scored, or projected
     * @param odds  the chance he plays, for a man on the injury list
     * @param free  everybody on no team in the league
     */
    static List<NextMove> of(LeagueNow league, List<Held> held, ToDoubleFunction<Outlook> worth, Map<Long, Double> odds,
            Pickups pickups, Collection<Outlook> free, Function<Outlook, PlayerLine> line) {
        NextMoves moves = new NextMoves(league, held, worth, line);
        Doing doing = league.doing(league.mine(), league.weeks().week());
        boolean hasGame = doing == Doing.PLAYING || doing == Doing.NOT_LOADED
                || league.matchup(league.mine(), league.weeks().week()) != null;
        List<NextMove> next = new ArrayList<>();
        if (hasGame) {
            moves.replace(next);
            moves.start(next);
            moves.backup(next, odds);
        }
        if (doing != Doing.OUT && next.size() < MOST) {
            pickups.best(free).stream().findFirst().ifPresent(pick -> next.add(new NextMove("PICKUP",
                    line.apply(pick.add()), pick.drop() == null ? null : line.apply(pick.drop()), null, pick.week(),
                    change(pick.before(), pick.after()))));
        }
        return next.stream().limit(MOST).toList();
    }

    /** Whoever is worth most in an ordinary week first: his spot costs most empty. */
    private void replace(List<NextMove> next) {
        movable().filter(man -> player(man).status() == Status.PROJECTED && worth.applyAsDouble(player(man)) == 0)
                .sorted(Comparator.comparingDouble((Held man) -> -player(man).usual()).thenComparingLong(Held::id))
                .toList().forEach(man -> {
                    double before = total(starters);
                    Held use = instead(man, before);
                    swap(man, use);
                    next.add(new NextMove("REPLACE", line.apply(player(man)), use == null ? null : line.apply(player(use)),
                            null, week, change(before, total(starters))));
                });
    }

    /** The one change that adds most, an empty spot included. */
    private void start(List<NextMove> next) {
        double before = total(starters);
        Held sit = null;
        Held use = null;
        double most = Pickups.WORTH_DOING;
        for (Held man : Stream.concat(Stream.of((Held) null), movable()).toList()) {
            for (Held other : bench) {
                double gain = total(swapped(man, other)) - before;
                if (gain >= most + 1e-9) {
                    most = gain;
                    sit = man;
                    use = other;
                }
            }
        }
        if (use != null) {
            swap(sit, use);
            next.add(new NextMove("START", line.apply(player(use)), sit == null ? null : line.apply(player(sit)), null, week,
                    change(before, total(starters))));
        }
    }

    private void backup(List<NextMove> next, Map<Long, Double> odds) {
        movable().filter(man -> worth.applyAsDouble(player(man)) > 0 && odds.getOrDefault(man.id(), 1.0) < MAY_NOT_PLAY)
                .min(Comparator.comparingDouble((Held man) -> odds.get(man.id())).thenComparingLong(Held::id))
                .ifPresent(man -> {
                    Held use = instead(man, total(swapped(man, null)));
                    next.add(new NextMove("BACKUP", line.apply(player(man)), use == null ? null : line.apply(player(use)),
                            odds.get(man.id()), week, null));
                });
    }

    /** The man on the bench who makes the best lineup without {@code man}; null when none is worth starting. */
    private Held instead(Held man, double without) {
        Held best = null;
        double most = without + Pickups.WORTH_DOING;
        for (Held other : bench) {
            double total = total(swapped(man, other));
            if (total > most) {
                most = total;
                best = other;
            }
        }
        return best;
    }

    private Stream<Held> movable() {
        return starters.stream().filter(man -> !league.started(player(man)));
    }

    private List<Held> swapped(Held out, Held in) {
        List<Held> after = new ArrayList<>(starters);
        after.remove(out);
        if (in != null) {
            after.add(in);
        }
        return after;
    }

    private void swap(Held out, Held in) {
        starters.remove(out);
        if (in != null) {
            starters.add(in);
            bench.remove(in);
        }
    }

    private double total(List<Held> men) {
        return league.lineup(men, week, worth).total();
    }

    private Outlook player(Held man) {
        return league.players().get(man.id());
    }

    private static Change change(double before, double after) {
        return new Change(ScoringEngine.roundForDisplay(before), ScoringEngine.roundForDisplay(after));
    }
}
