package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.LeagueNow.Plan;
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
import java.util.stream.Stream;

/**
 * What one team gets from picking somebody up. A pickup is worth the best lineup after it, with whoever has to go gone,
 * less the best lineup before it. So the number shown is the number a member gets.
 */
final class Pickups {

    /** A move for less than this a week is not worth making. */
    static final double WORTH_DOING = 0.2;
    static final int BEST = 3;

    private static final double SAME = 1e-9;

    /**
     * @param drop  who goes; null when there is an open spot
     * @param after the plan with the move made
     * @param gain  points a week
     */
    record Pick(Outlook add, Outlook drop, Plan after, double gain) {}

    private final LeagueNow league;
    private final List<Held> roster;
    private final Set<Long> justAdded;
    private final boolean openSpot;
    private final Plan before;

    /**
     * @param size      how many the league lets a team have, injured reserve apart
     * @param unmatched how many on the team we could not match to anybody. They take a spot too
     * @param justAdded tried on already, so nobody is told to drop them again
     */
    Pickups(LeagueNow league, List<Held> roster, int size, int unmatched, Set<Long> justAdded) {
        this.league = league;
        this.roster = roster;
        this.justAdded = justAdded;
        this.openSpot = roster.stream().filter(man -> !man.reserve() && !man.dropped()).count() + unmatched < size;
        this.before = league.plan(roster);
    }

    Plan before() {
        return before;
    }

    boolean openSpot() {
        return openSpot;
    }

    /** Empty when somebody has to go and nobody can. */
    Optional<Pick> of(Outlook add) {
        return openSpot ? Optional.of(pick(add, null))
                : droppable().map(man -> pick(add, man)).min(Comparator
                        // Two that cost the lineup the same: the one who is worth less himself.
                        .comparingDouble((Pick pick) -> -Math.round(pick.gain() / SAME) * SAME)
                        .thenComparingDouble(pick -> heldFor(pick.drop()))
                        .thenComparingLong(pick -> pick.drop().id()));
    }

    /** The one move that adds most at each position, best first, and only what is worth doing. */
    List<Pick> best(Collection<Outlook> free) {
        Map<String, List<Outlook>> byPosition = new HashMap<>();
        for (Outlook player : free) {
            byPosition.computeIfAbsent(player.position(), position -> new ArrayList<>()).add(player);
        }
        List<Pick> best = new ArrayList<>();
        byPosition.values().forEach(players -> best(players).ifPresent(best::add));
        return best.stream().filter(pick -> pick.gain() >= WORTH_DOING)
                .sorted(Comparator.comparingDouble(Pick::gain).reversed().thenComparingLong(pick -> pick.add().id()))
                .limit(BEST).toList();
    }

    private Optional<Pick> best(List<Outlook> players) {
        // With nobody dropped, a player adds at least what he does with somebody dropped. So once the best move found
        // is better than what the next can add at most, there is no need to try who he would replace.
        record Ceiling(Outlook player, double gain) {}
        List<Ceiling> ceilings = notWorse(players).stream()
                .map(player -> new Ceiling(player, league.plan(with(player, null)).total() - before.total()))
                .filter(ceiling -> ceiling.gain() >= WORTH_DOING)
                .sorted(Comparator.comparingDouble(Ceiling::gain).reversed()
                        .thenComparingLong(ceiling -> ceiling.player().id()))
                .toList();
        Pick best = null;
        for (Ceiling ceiling : ceilings) {
            if (best != null && ceiling.gain() <= best.gain()) {
                break;
            }
            Pick pick = of(ceiling.player()).orElse(null);
            if (pick != null && (best == null || pick.gain() > best.gain())) {
                best = pick;
            }
        }
        return Optional.ofNullable(best);
    }

    /** Everybody but the ones who are no better than another at his position in any week: he adds no more. */
    private List<Outlook> notWorse(List<Outlook> players) {
        List<Outlook> kept = new ArrayList<>();
        players.stream().sorted(Comparator.comparingDouble(this::sum).reversed()
                .thenComparing(Comparator.comparingDouble(Outlook::points).reversed())
                .thenComparingLong(Outlook::id)).forEach(player -> {
                    if (kept.stream().noneMatch(other -> league.weeks().left().stream()
                            .allMatch(week -> worth(other, week) >= worth(player, week)))) {
                        kept.add(player);
                    }
                });
        return kept;
    }

    private double sum(Outlook player) {
        return league.weeks().left().stream().mapToDouble(week -> worth(player, week)).sum();
    }

    /** To a team that picks him up now: nothing this week once his game has begun. */
    private double worth(Outlook player, int week) {
        boolean tooLate = league.weeks().week() != null && week == league.weeks().week() && league.started(player);
        return tooLate ? 0 : player.week(week);
    }

    private Pick pick(Outlook add, Outlook drop) {
        Plan after = league.plan(with(add, drop));
        return new Pick(add, drop, after, after.total() - before.total());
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
