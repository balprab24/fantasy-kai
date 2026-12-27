package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.Pickups.Pick;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.RestOfSeason.Status;
import com.fantasykai.projections.AvailabilityStatus;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** The pickup search takes two shortcuts. Here it is held to what trying everything finds. */
class PickupsTests {

    private static final List<Integer> WEEKS = List.of(15, 16, 17);
    private static final Map<RosterSlot, Integer> SLOTS = Map.of(RosterSlot.RB, 1, RosterSlot.WR, 1, RosterSlot.FLEX_RWT, 1);

    @Test
    void theSearchFindsWhatTryingEverythingFinds() {
        // Fixed, so a failure is the same one tomorrow.
        Random random = new Random(20261227);
        int suggested = 0;
        for (int round = 0; round < 600; round++) {
            Map<Long, Outlook> players = new HashMap<>();
            List<Held> roster = new ArrayList<>();
            List<Outlook> free = new ArrayList<>();
            for (long id = 1; id <= 11; id++) {
                Outlook player = player(id, random);
                players.put(id, player);
                if (id <= 5) {
                    roster.add(new Held(id, "BENCH", false));
                } else {
                    free.add(player);
                }
            }
            LeagueNow league = league(players);
            boolean full = random.nextInt(4) > 0;
            Pickups pickups = new Pickups(league, roster, full ? 5 : 6, 0, Set.of());

            double before = league.plan(roster).total();
            Map<String, Double> most = new HashMap<>();
            for (Outlook add : free) {
                for (Held drop : full ? roster : List.of(new Held(0, null, false))) {
                    double after = league.plan(Pickups.with(roster, add, players.get(drop.id()))).total();
                    most.merge(add.position(), after - before, Math::max);
                }
            }
            List<Double> expected = most.values().stream().filter(gain -> gain >= Pickups.WORTH_DOING)
                    .sorted(Comparator.reverseOrder()).limit(Pickups.BEST).toList();

            List<Pick> best = pickups.best(free);

            assertThat(best).as("round %d", round).hasSameSizeAs(expected);
            for (int i = 0; i < best.size(); i++) {
                assertThat(best.get(i).gain()).as("round %d, pick %d", round, i + 1).isEqualTo(expected.get(i), within(1e-9));
                assertThat(best.get(i).drop() == null).as("nobody has to go for an open spot").isEqualTo(!full);
            }
            suggested += best.size();
        }
        assertThat(suggested).as("there was something to find").isGreaterThan(400);
    }

    /** Each has weeks he does not play, which is what makes who to drop depend on who is added. */
    private static Outlook player(long id, Random random) {
        Map<Integer, Double> weekly = new HashMap<>();
        for (int week : WEEKS) {
            weekly.put(week, random.nextInt(3) == 0 ? 0.0 : Math.round(random.nextDouble() * 200) / 10.0);
        }
        double points = weekly.values().stream().mapToDouble(Double::doubleValue).sum() / WEEKS.size();
        return new Outlook(id, "Made-Up " + id, random.nextBoolean() ? "RB" : "WR", null, null, Status.PROJECTED, points, null,
                weekly, points, 1, AvailabilityStatus.AVAILABLE, null);
    }

    private static LeagueNow league(Map<Long, Outlook> players) {
        return new LeagueNow(null, Instant.EPOCH, new LeagueWeeks(LeagueWeeks.Phase.PLAYING, 15, 17, WEEKS), SLOTS, List.of(),
                List.of(), Map.of(), players, Map.of(), List.of(), Map.of());
    }

    @Test
    void ofTwoWhoCostNothingTheOneWithLessToComeGoes() {
        Outlook starter = named(1, "RB", 15, 15.0, AvailabilityStatus.AVAILABLE);
        Outlook backup = named(2, "RB", 0, 14.0, AvailabilityStatus.AVAILABLE);
        Outlook hurt = named(3, "RB", 0, 12.0, AvailabilityStatus.OUT);
        Outlook receiver = named(4, "WR", 9, 9.0, AvailabilityStatus.AVAILABLE);
        Outlook free = named(5, "WR", 12, 12.0, AvailabilityStatus.AVAILABLE);
        Map<Long, Outlook> players = new HashMap<>();
        List.of(starter, backup, hurt, receiver, free).forEach(player -> players.put(player.id(), player));
        List<Held> roster = List.of(new Held(1, "RB", false), new Held(2, "BENCH", false), new Held(3, "BENCH", false),
                new Held(4, "WR", false));

        Pick pick = new Pickups(league(players), roster, 4, 0, Set.of()).of(free).orElseThrow();

        assertThat(pick.gain()).as("he starts in the flex beside the other receiver").isEqualTo(12.0, within(1e-9));
        assertThat(pick.drop().id()).as("neither plays in these weeks, and the first is the better of the two").isEqualTo(3L);
    }

    private static Outlook named(long id, String position, double week, double usual, AvailabilityStatus availability) {
        Map<Integer, Double> weekly = new HashMap<>();
        WEEKS.forEach(number -> weekly.put(number, week));
        return new Outlook(id, "Made-Up " + id, position, null, null, Status.PROJECTED, usual, null, weekly, week, 1,
                availability, null);
    }
}
