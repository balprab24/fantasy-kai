package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.leagues.LeagueRepository.RosterRow;
import com.fantasykai.leagues.LineupOptimizer.Lineup;
import com.fantasykai.leagues.LineupOptimizer.Spot;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.scoring.ExplainedScore;
import com.fantasykai.scoring.ScoringEngine;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * "Weak at QB, RB or WR", answered from the league itself (plan S2): every team's best lineup
 * for every remaining week, each starting slot averaged over those weeks, and the member's team
 * against the league median of the same slot.
 *
 * <p>Slots are named by strength within their kind -- WR1 is whichever of a team's starting
 * receivers projects highest that week -- so "your WR2 against the league's median WR2" compares
 * like with like whoever happens to be listed first.
 *
 * <p>Nothing is stored. Points travel unrounded until {@link #view}, which rounds each once.
 */
@Service
public class TeamNeeds {

    /**
     * @param modeled false for a slot nobody projects, and for K and D/ST until their first projections
     * @param mine    the member's average expected points in this slot; null when not modelled
     * @param median  the league median of the same slot
     * @param diff    {@code mine - median}
     * @param starterPlayerId who fills it most often over the remaining weeks; null if no one does, and for a
     *                defense, which has a name and no player id
     */
    public record SlotNeed(String slot, String label, boolean modeled, Double mine, Double median,
            Double diff, Long starterPlayerId, String starterName) {}

    public record WeekPoints(int week, double points) {}

    /**
     * One player on the member's roster over the remaining weeks.
     *
     * @param status       PROJECTED, NO_PROJECTION or NOT_MODELED
     * @param availability what is known about the first remaining week
     * @param perWeek      the mean over the remaining weeks, byes and absences counted as 0
     * @param perGame      his projected line scored, when he plays; for a kicker or a defense, its average week
     * @param parts        what {@code perGame} is made of. Empty for a kicker or a defense, whose line changes
     *                     every week: {@code /streamers} has each one's
     */
    public record PlayerOutlookView(String externalPlayerId, Long playerId, String status,
            String availability, Double perWeek, Double perGame, List<WeekPoints> weeks,
            List<ExplainedScore.Part> parts, Double bonusPoints) {}

    /**
     * @param weeks        the weeks left, the league's playoffs included; empty once its season is over
     * @param slots        empty until the member has picked a team
     * @param noProjection rostered skill players with no game to project from, league-wide
     */
    public record View(int season, List<Integer> weeks, String myTeamExternalId, List<SlotNeed> slots,
            List<PlayerOutlookView> players, int noProjection) {}

    private final LeagueLoader loader;

    TeamNeeds(LeagueLoader loader) {
        this.loader = loader;
    }

    public View view(long userId, long leagueId) {
        LeagueNow now = loader.load(userId, leagueId).league();
        LeagueRow league = now.league();
        if (!now.weeks().playing()) {
            return new View(league.season(), List.of(), league.myTeamExternalId(), List.of(), List.of(), 0);
        }
        List<Integer> weeks = now.weeks().left();
        Map<RosterSlot, Integer> slots = loader.slots(league.rosterSlots());

        // team -> instance key -> points per week; and who filled it each week
        Map<String, Map<String, List<Double>>> points = new LinkedHashMap<>();
        Map<String, Map<String, Map<Long, Filled>>> fillers = new HashMap<>();
        for (String team : now.rosters().keySet()) {
            for (int week : weeks) {
                instances(now.lineup(now.held(team), week)).forEach((key, spot) -> {
                    points.computeIfAbsent(team, t -> new LinkedHashMap<>())
                            .computeIfAbsent(key, k -> new ArrayList<>()).add(spot.points());
                    if (spot.playerId() != null) {
                        fillers.computeIfAbsent(team, t -> new HashMap<>())
                                .computeIfAbsent(key, k -> new HashMap<>())
                                .merge(spot.playerId(), new Filled(1, spot.points()), Filled::plus);
                    }
                });
            }
        }

        String mine = league.myTeamExternalId();
        List<SlotNeed> needs = new ArrayList<>();
        if (mine != null) {
            for (String key : instanceKeys(slots)) {
                RosterSlot slot = RosterSlot.valueOf(key.substring(0, key.indexOf('#')));
                String label = label(slot, key, slots.get(slot));
                if (!now.slots().containsKey(slot)) {
                    needs.add(new SlotNeed(slot.name(), label, false, null, null, null, null, null));
                    continue;
                }
                List<Double> averages = new ArrayList<>();
                now.rosters().keySet().forEach(team -> averages.add(average(points, team, key)));
                double myAverage = average(points, mine, key);
                double median = median(averages);
                // Most weeks in the slot, then most points there, then the lower id.
                Long starter = fillers.getOrDefault(mine, Map.of()).getOrDefault(key, Map.of()).entrySet().stream()
                        .max(Comparator.<Map.Entry<Long, Filled>>comparingInt(e -> e.getValue().weeks())
                                .thenComparingDouble(e -> e.getValue().points())
                                .thenComparing(Map.Entry::getKey, Comparator.reverseOrder()))
                        .map(Map.Entry::getKey).orElse(null);
                needs.add(new SlotNeed(slot.name(), label, true, round(myAverage), round(median),
                        round(myAverage - median), starter == null ? null : TeamDefense.playerId(starter),
                        starter == null ? null : now.players().get(starter).name()));
            }
        }

        if (mine != null) {
            // Starting slots no RosterSlot covers (IDP): reported, never filled or guessed.
            loader.unmodeledSlots(league).forEach((name, count) -> {
                for (int i = 1; i <= count; i++) {
                    needs.add(new SlotNeed(name, count > 1 ? name + i : name, false, null, null, null, null, null));
                }
            });
        }

        List<PlayerOutlookView> players = new ArrayList<>();
        if (mine != null) {
            for (RosterRow spot : now.rosters().getOrDefault(mine, List.of())) {
                Outlook outlook = spot.candidate() == null ? null : now.players().get(spot.candidate());
                if (outlook == null) {
                    continue;
                }
                ExplainedScore perGame = outlook.perGame();
                players.add(new PlayerOutlookView(spot.externalPlayerId(), spot.playerId(),
                        outlook.status().name(), outlook.availability().name(),
                        outlook.usual() == null ? null : round(outlook.points()),
                        outlook.usual() == null ? null : round(outlook.usual()),
                        weeks.stream().map(week -> new WeekPoints(week, round(outlook.week(week)))).toList(),
                        perGame == null ? List.of() : perGame.parts(),
                        perGame == null ? null : perGame.bonusPoints()));
            }
        }
        int noProjection = (int) now.rosters().values().stream().flatMap(List::stream)
                .filter(spot -> spot.candidate() != null).map(spot -> now.players().get(spot.candidate()))
                .filter(o -> o.status() == RestOfSeason.Status.NO_PROJECTION && ScoringPosition.ALL.contains(o.position()))
                .count();
        return new View(league.season(), weeks, mine, needs, players, noProjection);
    }

    /** How often, and for how much, one player filled one slot instance. */
    private record Filled(int weeks, double points) {
        Filled plus(Filled other) {
            return new Filled(weeks + other.weeks, points + other.points);
        }
    }

    /** A lineup's modelled and unmodelled spots, keyed "WR#2": second-strongest WR that week. */
    static Map<String, Spot> instances(Lineup lineup) {
        Map<RosterSlot, List<Spot>> bySlot = new EnumMap<>(RosterSlot.class);
        lineup.spots().forEach(s -> bySlot.computeIfAbsent(s.slot(), k -> new ArrayList<>()).add(s));
        Map<String, Spot> keyed = new LinkedHashMap<>();
        bySlot.forEach((slot, spots) -> {
            spots.sort(Comparator.comparingDouble(Spot::points).reversed());
            for (int i = 0; i < spots.size(); i++) {
                keyed.put(slot.name() + "#" + (i + 1), spots.get(i));
            }
        });
        return keyed;
    }

    private static List<String> instanceKeys(Map<RosterSlot, Integer> slots) {
        List<String> keys = new ArrayList<>();
        for (RosterSlot slot : RosterSlot.values()) {
            int count = slot.starts() ? slots.getOrDefault(slot, 0) : 0;
            for (int i = 1; i <= count; i++) {
                keys.add(slot.name() + "#" + i);
            }
        }
        return keys;
    }

    private static String label(RosterSlot slot, String key, int count) {
        String base = LeagueNow.LABELS.getOrDefault(slot, slot.name());
        if (count <= 1) {
            return base;
        }
        String n = key.substring(key.indexOf('#') + 1);
        return base.length() <= 2 ? base + n : base + " " + n;
    }

    private static double average(Map<String, Map<String, List<Double>>> points, String team, String key) {
        return points.getOrDefault(team, Map.of()).getOrDefault(key, List.of()).stream()
                .mapToDouble(Double::doubleValue).average().orElse(0);
    }

    static double median(List<Double> values) {
        List<Double> sorted = values.stream().sorted().toList();
        int n = sorted.size();
        if (n == 0) {
            return 0;
        }
        return n % 2 == 1 ? sorted.get(n / 2) : (sorted.get(n / 2 - 1) + sorted.get(n / 2)) / 2;
    }

    /** Once, here, at the boundary. */
    private static double round(double points) {
        return ScoringEngine.roundForDisplay(points);
    }
}
