package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.leagues.Pickups.Pick;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.RestOfSeason.Status;
import com.fantasykai.leagues.WeekPlayed.Game;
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
    private static final Instant NOW = Instant.parse("2026-12-20T20:00:00Z");
    /** Two NFL teams: one whose game this week has begun, and one whose game has not. */
    private static final Integer STARTED = 1;
    private static final Integer TO_PLAY = 2;
    private static final Map<RosterSlot, Integer> SLOTS = Map.of(RosterSlot.RB, 1, RosterSlot.WR, 1, RosterSlot.FLEX_RWT, 1);

    @Test
    void theSearchFindsWhatTryingEverythingFinds() {
        // Fixed, so a failure is the same one tomorrow.
        Random random = new Random(20261227);
        int suggested = 0;
        int later = 0;
        for (int round = 0; round < 600; round++) {
            Map<Long, Outlook> players = new HashMap<>();
            List<Held> roster = new ArrayList<>();
            List<Outlook> free = new ArrayList<>();
            for (long id = 1; id <= 11; id++) {
                Outlook player = player(id, random);
                players.put(id, player);
                if (id <= 5) {
                    roster.add(new Held(id, slotFor(player, roster), false));
                } else {
                    free.add(player);
                }
            }
            LeagueNow league = league(players);
            boolean full = random.nextInt(4) > 0;
            Pickups pickups = new Pickups(league, roster, week -> player -> player.week(week), 15, full ? 5 : 6, 0, Set.of());

            Map<String, Double> most = new HashMap<>();
            for (Outlook add : free) {
                Integer week = firstWeek(league, roster, add);
                assertThat(pickups.weekOf(add)).as("round %d", round).isEqualTo(week);
                if (week == null) {
                    continue;
                }
                double plan = league.plan(roster).total();
                Outlook drop = !full ? null : roster.stream().map(man -> players.get(man.id())).min(Comparator
                        .comparingDouble((Outlook man) -> -Math.round((league.plan(Pickups.with(roster, add, man)).total() - plan) * 1e9))
                        .thenComparingDouble(man -> man.points() > 0 ? man.usual() : 0).thenComparingLong(Outlook::id)).orElseThrow();
                List<Held> after = Pickups.with(roster, add, drop);
                if (league.plan(after).total() >= plan - 1e-9) {
                    most.merge(add.position(), league.lineup(after, week).total() - league.lineup(roster, week).total(), Math::max);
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
            later += (int) best.stream().filter(pick -> pick.week() > 15).count();
        }
        assertThat(suggested).as("there was something to find").isGreaterThan(400);
        assertThat(later).as("and not only this week").isBetween(100, suggested - 100);
    }

    /** By the rule as it is written: he scores, his game has not begun, and a spot he can fill is not taken. */
    private static Integer firstWeek(LeagueNow league, List<Held> roster, Outlook add) {
        for (int week : WEEKS) {
            if (add.week(week) == 0) {
                continue;
            }
            if (week > 15) {
                return week;
            }
            boolean spot = SLOTS.keySet().stream().filter(slot -> slot.eligible().contains(add.position())).anyMatch(slot ->
                    roster.stream().noneMatch(man -> man.starting() == slot && league.players().get(man.id()).teamId() == STARTED));
            if (add.teamId() != STARTED && spot) {
                return week;
            }
        }
        return null;
    }

    /** The first spot he can fill, as somebody would set it. */
    private static String slotFor(Outlook player, List<Held> roster) {
        return SLOTS.keySet().stream().filter(slot -> slot.eligible().contains(player.position()))
                .filter(slot -> roster.stream().noneMatch(man -> man.starting() == slot)).sorted().map(Enum::name)
                .findFirst().orElse("BENCH");
    }

    /** Each has weeks he does not play, which is what makes who to drop depend on who is added. */
    private static Outlook player(long id, Random random) {
        Map<Integer, Double> weekly = new HashMap<>();
        for (int week : WEEKS) {
            weekly.put(week, random.nextInt(3) == 0 ? 0.0 : Math.round(random.nextDouble() * 200) / 10.0);
        }
        double points = weekly.values().stream().mapToDouble(Double::doubleValue).sum() / WEEKS.size();
        return new Outlook(id, "Made-Up " + id, random.nextBoolean() ? "RB" : "WR", random.nextBoolean() ? STARTED : TO_PLAY, null,
                Status.PROJECTED, points, null,
                weekly, points, 1, AvailabilityStatus.AVAILABLE, null);
    }

    private static LeagueNow league(Map<Long, Outlook> players) {
        LeagueRow row = new LeagueRow(1, null, "espn", "1", 2026, "Made-Up League", 2, "REDRAFT", 1L, null, "{}", null, null, 17,
                null, "1", "{}", NOW);
        Map<Integer, Game> games = Map.of(STARTED, new Game(1, "AAA", true, NOW.minusSeconds(60)),
                TO_PLAY, new Game(2, "BBB", true, NOW.plusSeconds(60)));
        return new LeagueNow(row, NOW, new LeagueWeeks(LeagueWeeks.Phase.PLAYING, 15, 17, WEEKS), SLOTS, Map.of(), List.of(),
                List.of(), Map.of(), players, games, List.of(), Map.of());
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

        Pick pick = new Pickups(league(players), roster, week -> player -> player.week(week), 15, 4, 0, Set.of())
                .best(List.of(free)).getFirst();

        assertThat(pick.gain()).as("he starts in the flex beside the other receiver").isEqualTo(12.0, within(1e-9));
        assertThat(pick.week()).isEqualTo(15);
        assertThat(pick.drop().id()).as("neither plays in these weeks, and the first is the better of the two").isEqualTo(3L);
    }

    /**
     * The first is worth more this week, and costs the only other back who plays in it: 12 for 10. The second makes the back
     * who plays later the one to spare, and starts beside the first: all of his 11.
     */
    @Test
    void theOneWorthMostThatWeekIsNotAlwaysTheOneWhoAddsMost() {
        Outlook now = weekly(1, "RB", 10, 0, 0);
        Outlook later = weekly(2, "RB", 0, 5.5, 5.5);
        Outlook receiver = weekly(3, "WR", 5, 5, 5);
        Outlook other = weekly(4, "WR", 0, 15, 15);
        Outlook first = weekly(5, "RB", 12, 0, 0);
        Outlook second = weekly(6, "RB", 11, 10, 10);
        Map<Long, Outlook> players = new HashMap<>();
        List.of(now, later, receiver, other, first, second).forEach(player -> players.put(player.id(), player));
        List<Held> roster = List.of(new Held(1, "RB", false), new Held(2, "BENCH", false), new Held(3, "WR", false),
                new Held(4, "BENCH", false));
        Pickups pickups = new Pickups(league(players), roster, week -> player -> player.week(week), 15, 4, 0, Set.of());

        assertThat(pickups.dropFor(first)).contains(now);
        assertThat(pickups.dropFor(second)).contains(later);
        Pick best = pickups.best(List.of(first, second)).getFirst();
        assertThat(best.add()).isEqualTo(second);
        assertThat(best.gain()).isEqualTo(11.0, within(1e-9));
    }

    /** Kickers count for nothing in this one, so losing him costs nothing we can see. That is not a reason to. */
    @Test
    void aKickerWhoIsNotCountedIsNeverTheDrop() {
        Outlook starter = weekly(1, "RB", 15, 15, 15);
        Outlook receiver = weekly(2, "WR", 9, 9, 9);
        Outlook kicker = weekly(3, "K", 3, 3, 3);
        Outlook free = weekly(4, "WR", 12, 12, 12);
        Map<Long, Outlook> players = new HashMap<>(Map.of(1L, starter, 2L, receiver, 3L, kicker, 4L, free));
        List<Held> roster = List.of(new Held(1, "RB", false), new Held(2, "WR", false), new Held(3, "K", false));

        assertThat(new Pickups(league(players), roster, week -> player -> player.week(week), 15, 3, 0, Set.of())
                .best(List.of(free)).getFirst().drop().id()).isEqualTo(2L);
    }

    /** He adds 7 this week, whoever goes costs over 10 in each of the two after it, and that is too much to pay. */
    @Test
    void aWeekIsNotBoughtWithTheWeeksAfterIt() {
        Outlook back = weekly(1, "RB", 0, 20, 20);
        Outlook receiver = weekly(2, "WR", 2, 12, 12);
        Outlook free = weekly(3, "RB", 9, 1, 1);
        Map<Long, Outlook> players = new HashMap<>(Map.of(1L, back, 2L, receiver, 3L, free));
        List<Held> roster = List.of(new Held(1, "RB", false), new Held(2, "WR", false));
        Pickups pickups = new Pickups(league(players), roster, week -> player -> player.week(week), 15, 2, 0, Set.of());

        assertThat(pickups.dropFor(free)).contains(receiver);
        assertThat(pickups.best(List.of(free))).isEmpty();
    }

    private static Outlook weekly(long id, String position, double... points) {
        Map<Integer, Double> weekly = new HashMap<>();
        for (int i = 0; i < WEEKS.size(); i++) {
            weekly.put(WEEKS.get(i), points[i]);
        }
        double mean = weekly.values().stream().mapToDouble(Double::doubleValue).sum() / WEEKS.size();
        return new Outlook(id, "Made-Up " + id, position, null, null, Status.PROJECTED, mean, null, weekly, mean, 1,
                AvailabilityStatus.AVAILABLE, null);
    }

    private static Outlook named(long id, String position, double week, double usual, AvailabilityStatus availability) {
        Map<Integer, Double> weekly = new HashMap<>();
        WEEKS.forEach(number -> weekly.put(number, week));
        return new Outlook(id, "Made-Up " + id, position, null, null, Status.PROJECTED, usual, null, weekly, week, 1,
                availability, null);
    }
}
