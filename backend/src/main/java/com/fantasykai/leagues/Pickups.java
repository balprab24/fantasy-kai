package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.projections.AvailabilityStatus;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.IntFunction;
import java.util.function.ToDoubleFunction;
import java.util.stream.Stream;

/**
 * What one team gets from picking somebody up. A pickup is worth the best lineup after it, with whoever has to go gone,
 * less the best lineup before it, in one week: the first he can still play for the team. So the number shown is the number
 * a member gets, and a week that is nearly over takes nothing from it.
 */
final class Pickups {

    /** A move for less than this in its week is not worth making. */
    static final double WORTH_DOING = 0.2;
    static final int BEST = 3;

    private static final double SAME = 1e-9;

    /**
     * @param drop   who goes; null when there is an open spot
     * @param week   the first he can play for the team; null for never
     * @param before the best lineup that week without him
     * @param after  the same with the move made
     */
    record Pick(Outlook add, Outlook drop, Integer week, double before, double after) {

        double gain() {
            return after - before;
        }
    }

    /** @param later what it does to points a week over all the weeks that are left */
    private record Drop(Outlook man, double later) {}

    private final LeagueNow league;
    private final List<Held> roster;
    private final IntFunction<ToDoubleFunction<Outlook>> worth;
    private final Set<Long> justAdded;
    private final boolean openSpot;
    private final double before;
    /** From the first week a pickup is for: the positions still open, and the best lineup as it is. */
    private final Map<Integer, Set<String>> open = new TreeMap<>();
    private final Map<Integer, Double> totals = new HashMap<>();

    /**
     * @param worth     what everybody is worth in a week, as the pages show it
     * @param from      no pickup is for a week before this one
     * @param size      how many the league lets a team have, injured reserve apart
     * @param unmatched how many on the team we could not match to anybody. They take a spot too
     * @param justAdded tried on already, so nobody is told to drop them again
     */
    Pickups(LeagueNow league, List<Held> roster, IntFunction<ToDoubleFunction<Outlook>> worth, int from, int size, int unmatched,
            Set<Long> justAdded) {
        this.league = league;
        this.roster = roster;
        this.worth = worth;
        this.justAdded = justAdded;
        this.openSpot = roster.stream().filter(man -> !man.reserve() && !man.dropped()).count() + unmatched < size;
        this.before = league.plan(roster).total();
        for (int week : league.weeks().left()) {
            if (week >= from) {
                open.put(week, league.open(league.mine(), roster, week));
                totals.put(week, total(roster, week));
            }
        }
    }

    boolean openSpot() {
        return openSpot;
    }

    /**
     * The first week he can still play for the team: he has points in it, his game has not begun, and a spot he can fill is
     * not taken by a man whose game has. Null for never.
     */
    Integer weekOf(Outlook add) {
        return open.entrySet().stream().filter(week -> points(add, week.getKey()) > 0 && week.getValue().contains(add.position()))
                .map(Map.Entry::getKey).findFirst().orElse(null);
    }

    /** Who goes for him: whoever costs the team least over all the weeks that are left. Empty when nobody can. */
    Optional<Outlook> dropFor(Outlook add) {
        return cheapest(add).map(Drop::man);
    }

    /** The one move that adds most at each position, best first, and only what is worth doing. */
    List<Pick> best(Collection<Outlook> free) {
        record Kind(String position, int week) {}
        Map<Kind, List<Outlook>> kinds = new HashMap<>();
        for (Outlook player : free) {
            Integer week = weekOf(player);
            if (week != null) {
                kinds.computeIfAbsent(new Kind(player.position(), week), kind -> new ArrayList<>()).add(player);
            }
        }
        Map<String, Pick> best = new HashMap<>();
        kinds.forEach((kind, players) -> best(players, kind.week()).ifPresent(pick ->
                best.merge(kind.position(), pick, (one, other) -> BETTER.compare(one, other) <= 0 ? one : other)));
        return best.values().stream().sorted(BETTER).limit(BEST).toList();
    }

    private static final Comparator<Pick> BETTER =
            Comparator.comparingDouble(Pick::gain).reversed().thenComparing(Pick::week).thenComparingLong(pick -> pick.add().id());

    /** @param players at one position, all for the same week */
    private Optional<Pick> best(List<Outlook> players, int week) {
        Pick best = null;
        // Best that week first. One worth less adds no more, and nobody adds more than he does with nobody dropped: once
        // that is no better than what we have, neither is anybody after him.
        for (Outlook player : players.stream().sorted(Comparator.comparingDouble((Outlook player) -> points(player, week))
                .thenComparingDouble(Outlook::points).reversed().thenComparingLong(Outlook::id)).toList()) {
            double most = total(with(player, null), week) - totals.get(week);
            if (most < WORTH_DOING || best != null && most <= best.gain()) {
                break;
            }
            Drop drop = openSpot ? new Drop(null, 0) : cheapest(player).orElse(null);
            // Not one that is paid for in the weeks after.
            if (drop == null || drop.later() < -SAME) {
                continue;
            }
            Pick pick = new Pick(player, drop.man(), week, totals.get(week), total(with(player, drop.man()), week));
            if (pick.gain() >= WORTH_DOING && (best == null || pick.gain() > best.gain())) {
                best = pick;
            }
        }
        return Optional.ofNullable(best);
    }

    private Optional<Drop> cheapest(Outlook add) {
        return droppable().map(man -> new Drop(man, league.plan(with(add, man)).total() - before))
                .min(Comparator
                        // Two that cost the lineup the same: the one who is worth less himself.
                        .comparingDouble((Drop drop) -> -Math.round(drop.later() / SAME) * SAME)
                        .thenComparingDouble(drop -> heldFor(drop.man()))
                        .thenComparingLong(drop -> drop.man().id()));
    }

    private double total(List<Held> held, int week) {
        return league.lineup(held, week, worth.apply(week)).total();
    }

    /** To a team that picks him up now: nothing this week once his game has begun. */
    private double points(Outlook player, int week) {
        boolean tooLate = league.weeks().week() != null && week == league.weeks().week() && league.started(player);
        return tooLate ? 0 : player.week(week);
    }

    /**
     * Who can go. Never somebody on injured reserve, the league's or the NFL's: dropping him opens no ordinary spot, or
     * throws away what he is held for. Nor one we have no number for, or whose position is not in the total: we could
     * not say what losing him costs.
     */
    private Stream<Outlook> droppable() {
        return roster.stream().filter(man -> !man.reserve() && !man.dropped() && !justAdded.contains(man.id()))
                .map(man -> league.players().get(man.id()))
                .filter(player -> player.status() == RestOfSeason.Status.PROJECTED
                        && player.availability() != AvailabilityStatus.RESERVE
                        && league.slots().keySet().stream().anyMatch(slot -> slot.eligible().contains(player.position())));
    }

    /**
     * What a man on the bench is there for: his usual points. One who is out for a game or has a bye keeps them. One
     * who does not play in any week that is left, like a backup quarterback, has none.
     */
    private double heldFor(Outlook player) {
        boolean back = league.game(player) == null || player.availability() == AvailabilityStatus.OUT
                || player.availability() == AvailabilityStatus.DOUBTFUL;
        return player.points() > 0 || back ? player.usual() : 0;
    }

    List<Held> with(Outlook add, Outlook drop) {
        return with(roster, add, drop);
    }

    static List<Held> with(List<Held> roster, Outlook add, Outlook drop) {
        List<Held> after = new ArrayList<>();
        for (Held man : roster) {
            after.add(drop != null && man.id() == drop.id() ? new Held(man.id(), man.slot(), true) : man);
        }
        after.add(new Held(add.id(), null, false));
        return after;
    }
}
