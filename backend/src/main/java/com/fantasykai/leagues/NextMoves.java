package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueNow.Doing;
import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.LeaguePageDtos.Change;
import com.fantasykai.leagues.LeaguePageDtos.NextMove;
import com.fantasykai.leagues.LeaguePageDtos.PlayerLine;
import com.fantasykai.leagues.LineupOptimizer.Candidate;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.RestOfSeason.Status;
import com.fantasykai.scoring.ScoringEngine;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.ToDoubleFunction;
import java.util.stream.Stream;

/**
 * "Do these next": what a member can still change, most pressing first. Worked out from the lineup set on the platform.
 *
 * <ol>
 *   <li>a starter who will not play, and who to use instead;</li>
 *   <li>every man on the bench who is better than one who starts, and who sits for him, the one that adds most first;</li>
 *   <li>a starter who may not play, and who to have ready. The last place is his when there are too many of the others;</li>
 *   <li>the best pickup there is, and who to drop.</li>
 * </ol>
 *
 * Each is worked out with the ones before it done, so following all of them is never worse than following some. After each,
 * everybody who starts has a spot he can start in: nobody is started without saying who sits, unless a spot is empty.
 */
final class NextMoves {

    private static final int MOST = 3;
    /** Under this, the injury list itself says to have a backup ready. */
    private static final double MAY_NOT_PLAY = 0.9;

    private final LeagueNow league;
    private final int week;
    private final ToDoubleFunction<Outlook> worth;
    private final Function<Outlook, PlayerLine> line;
    /** The counted starting spots that anybody we know can be in. */
    private final Map<RosterSlot, Integer> spots = new EnumMap<>(RosterSlot.class);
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
        spots.putAll(league.slots());
        // Somebody we could not match is still in his spot, so it is not empty.
        league.rosters().getOrDefault(league.mine(), List.of()).stream()
                .filter(row -> row.candidate() == null || !league.players().containsKey(row.candidate()))
                .forEach(row -> spots.computeIfPresent(new Held(0, row.slot(), false).starting(), (slot, count) -> count - 1));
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
            moves.backup(next, moves.start(next, odds), odds);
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
        movable().filter(man -> player(man).status() == Status.PROJECTED && worth(man) == 0)
                .sorted(Comparator.comparingDouble((Held man) -> -player(man).usual()).thenComparingLong(Held::id))
                .toList().forEach(man -> {
                    double before = total();
                    Held use = instead(man);
                    // With nobody to use he stays where he is, so his spot is not taken for an empty one.
                    if (use != null) {
                        make(new Swap(man, use));
                    }
                    next.add(new NextMove("REPLACE", line.apply(player(man)), use == null ? null : line.apply(player(use)),
                            null, week, change(before, total())));
                });
    }

    /** @param sit null when there is an empty spot */
    private record Swap(Held sit, Held use) {}

    /** @return whoever starts once every swap worth making is made, shown or not */
    private List<Held> start(List<NextMove> next, Map<Long, Double> odds) {
        List<Held> set = List.copyOf(starters);
        List<Held> spare = List.copyOf(bench);
        List<Swap> swaps = new ArrayList<>();
        for (Swap swap = best(); swap != null; swap = best()) {
            make(swap);
            swaps.add(swap);
        }
        List<Held> staying = List.copyOf(starters);
        starters.clear();
        starters.addAll(set);
        bench.clear();
        bench.addAll(spare);
        for (Swap swap : swaps) {
            if (next.size() >= (doubtful(staying, odds).isPresent() ? MOST - 1 : MOST)) {
                break;
            }
            double before = total();
            make(swap);
            next.add(new NextMove("START", line.apply(player(swap.use())),
                    swap.sit() == null ? null : line.apply(player(swap.sit())), null, week, change(before, total())));
        }
        return staying;
    }

    /** The one change that adds most and leaves everybody a spot. Null when none is worth making. */
    private Swap best() {
        Swap best = null;
        double most = Pickups.WORTH_DOING;
        for (Held sit : Stream.concat(Stream.of((Held) null), movable()).toList()) {
            for (Held use : bench) {
                double gain = worth(use) - (sit == null ? 0 : worth(sit));
                if (gain >= most + 1e-9 && fits(sit, use)) {
                    most = gain;
                    best = new Swap(sit, use);
                }
            }
        }
        return best;
    }

    /** @param staying nobody a swap sits needs a backup, even one there was no room to show */
    private void backup(List<NextMove> next, List<Held> staying, Map<Long, Double> odds) {
        doubtful(staying, odds).ifPresent(man -> {
            Held use = instead(man);
            next.add(new NextMove("BACKUP", line.apply(player(man)), use == null ? null : line.apply(player(use)),
                    odds.get(man.id()), week, null));
        });
    }

    /** The starter likeliest to miss his game, of those who may. */
    private Optional<Held> doubtful(List<Held> staying, Map<Long, Double> odds) {
        return movable().filter(staying::contains).filter(man -> worth(man) > 0 && odds.getOrDefault(man.id(), 1.0) < MAY_NOT_PLAY)
                .min(Comparator.comparingDouble((Held man) -> odds.get(man.id())).thenComparingLong(Held::id));
    }

    /** The best man on the bench who can have the spot {@code man} leaves; null when none is worth starting. */
    private Held instead(Held man) {
        return bench.stream().filter(use -> worth(use) > Pickups.WORTH_DOING && fits(man, use))
                .min(Comparator.comparingDouble((Held use) -> -worth(use)).thenComparingLong(Held::id)).orElse(null);
    }

    /** Whether everybody has a spot he can start in, with {@code sit} out and {@code use} in. */
    private boolean fits(Held sit, Held use) {
        Map<RosterSlot, Integer> open = new EnumMap<>(spots);
        List<Candidate> men = new ArrayList<>();
        for (Held man : Stream.concat(starters.stream().filter(man -> !man.equals(sit)), Stream.of(use)).toList()) {
            RosterSlot his = man.starting();
            // He stays in his spot: his game has begun, or it is one only the platform says he can be in.
            if (his != null && (league.started(player(man)) || !his.eligible().contains(player(man).position()))) {
                open.merge(his, -1, Integer::sum);
            } else {
                men.add(new Candidate(man.id(), player(man).position(), 1));
            }
        }
        return LineupOptimizer.solve(open, men).total() == men.size();
    }

    private Stream<Held> movable() {
        return starters.stream().filter(man -> !league.started(player(man)));
    }

    private void make(Swap swap) {
        starters.remove(swap.sit());
        starters.add(swap.use());
        bench.remove(swap.use());
    }

    /** Of the lineup as it is set: everybody in it has a spot, so it is their sum. */
    private double total() {
        return starters.stream().mapToDouble(this::worth).sum();
    }

    private double worth(Held man) {
        return worth.applyAsDouble(player(man));
    }

    private Outlook player(Held man) {
        return league.players().get(man.id());
    }

    private static Change change(double before, double after) {
        return new Change(ScoringEngine.roundForDisplay(before), ScoringEngine.roundForDisplay(after));
    }
}
