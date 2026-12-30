package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.LeaguePageDtos.NextMove;
import com.fantasykai.leagues.LeaguePageDtos.PlayerLine;
import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.leagues.LeagueRepository.RosterRow;
import com.fantasykai.leagues.LineupOptimizer.Candidate;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.RestOfSeason.Status;
import com.fantasykai.leagues.WeekPlayed.Game;
import com.fantasykai.projections.AvailabilityStatus;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** "Do these next", on lineups set by hand. Somebody is only ever started into a spot that is his to have. */
class NextMovesTests {

    private static final Instant NOW = Instant.parse("2026-12-20T20:00:00Z");
    private static final int WEEK = 16;
    private static final Integer STARTED = 1;
    private static final Integer TO_PLAY = 2;

    private final Map<RosterSlot, Integer> slots = new EnumMap<>(Map.of(RosterSlot.QB, 1, RosterSlot.RB, 2, RosterSlot.WR, 2,
            RosterSlot.TE, 1, RosterSlot.FLEX_RWT, 1));
    private final Map<Long, Outlook> players = new HashMap<>();
    private final List<Held> held = new ArrayList<>();
    private final List<RosterRow> unmatched = new ArrayList<>();
    private final Map<Long, Double> odds = new HashMap<>();

    /** Every spot is taken: 108 points. */
    private NextMovesTests aFullLineup() {
        return has("QB", "QB", 20).has("RB", "RB", 18).has("RB", "RB", 16).has("WR", "WR", 17).has("WR", "WR", 15)
                .has("TE", "TE", 10).has("FLEX_RWT", "WR", 12);
    }

    private NextMovesTests has(String slot, String position, double points) {
        return has(slot, position, points, TO_PLAY);
    }

    /** His name is his position and his points: "RB 18". */
    private NextMovesTests has(String slot, String position, double points, Integer team) {
        long id = players.size() + 1L;
        players.put(id, new Outlook(id, "%s %.0f".formatted(position, points), position, team, null, Status.PROJECTED, 9.0, null,
                Map.of(WEEK, points), points, 1, points == 0 ? AvailabilityStatus.OUT : AvailabilityStatus.AVAILABLE, null));
        held.add(new Held(id, slot, false));
        return this;
    }

    private NextMovesTests mayMiss(String name, double chance) {
        odds.put(players.values().stream().filter(player -> player.name().equals(name)).findFirst().orElseThrow().id(), chance);
        return this;
    }

    private List<NextMove> next() {
        LeagueRow row = new LeagueRow(1, null, "espn", "1", 2026, "Made-Up League", 2, "REDRAFT", 1L, null, "{}", null, null, 17,
                null, "1", "{}", NOW);
        Map<Integer, Game> games = Map.of(STARTED, new Game(1, "AAA", true, NOW.minusSeconds(60)),
                TO_PLAY, new Game(2, "BBB", true, NOW.plusSeconds(60)));
        LeagueNow league = new LeagueNow(row, NOW, new LeagueWeeks(LeagueWeeks.Phase.PLAYING, WEEK, 17, List.of(WEEK, 17)), slots,
                Map.of(), List.of(), List.of(), Map.of("1", unmatched), players, games, List.of(), Map.of());
        Pickups pickups = new Pickups(league, held, week -> player -> player.week(week), WEEK, 99, 0, Set.of());
        return NextMoves.of(league, held, player -> player.week(WEEK), odds, pickups, List.of(), player -> new PlayerLine(
                player.id(), null, player.name(), player.position(), null, null, null, null, false, null, null, null, null, null, null, null));
    }

    /** "START RB 14 / WR 12: 108.0 to 110.0". */
    private static String said(NextMove move) {
        return move.kind() + " " + move.player().name() + (move.other() == null ? "" : " / " + move.other().name())
                + (move.points() == null ? "" : ": %.1f to %.1f".formatted(move.points().before(), move.points().after()));
    }

    private List<String> words() {
        return next().stream().map(NextMovesTests::said).toList();
    }

    @Test
    void aFullLineupSaysWhoSits() {
        assertThat(aFullLineup().has("BENCH", "RB", 14).words()).containsExactly("START RB 14 / WR 12: 108.0 to 110.0");
    }

    /** The back takes the flex, and the receiver who had it takes the spot of the one who sits. */
    @Test
    void whoSitsNeedNotBeAtHisPositionOrInTheSpotHeTakes() {
        has("QB", "QB", 20).has("RB", "RB", 18).has("RB", "RB", 16).has("WR", "WR", 17).has("WR", "WR", 9).has("TE", "TE", 10)
                .has("FLEX_RWT", "WR", 12).has("BENCH", "RB", 14);
        assertThat(words()).containsExactly("START RB 14 / WR 9: 102.0 to 107.0");
    }

    @Test
    void anEmptySpotIsFilledAndNobodySits() {
        has("QB", "QB", 20).has("RB", "RB", 18).has("WR", "WR", 17).has("WR", "WR", 15).has("TE", "TE", 10)
                .has("FLEX_RWT", "RB", 12).has("BENCH", "WR", 8);
        assertThat(words()).as("the back in the flex moves to the empty spot").containsExactly("START WR 8: 92.0 to 100.0");
    }

    @Test
    void anEmptySpotHeCannotHaveIsNoneForHim() {
        has("RB", "RB", 18).has("RB", "RB", 16).has("WR", "WR", 17).has("WR", "WR", 15).has("TE", "TE", 10)
                .has("FLEX_RWT", "WR", 12).has("BENCH", "RB", 14);
        assertThat(words()).as("it is the quarterback's").containsExactly("START RB 14 / WR 12: 88.0 to 90.0");
    }

    /** The platform has somebody there. We don't know who, so we can't say he should sit. */
    @Test
    void aSpotWithSomebodyWeCouldNotMatchIsNotEmpty() {
        has("QB", "QB", 20).has("RB", "RB", 18).has("WR", "WR", 17).has("WR", "WR", 15).has("TE", "TE", 10)
                .has("FLEX_RWT", "WR", 12).has("BENCH", "RB", 14).has("BENCH", "RB", 11);
        unmatched.add(new RosterRow("1", "x", "RB", null, null, null, null, null, null));
        assertThat(words()).containsExactly("START RB 14 / WR 12: 92.0 to 94.0");
    }

    @Test
    void everySwapWorthMakingIsShownBestFirst() {
        aFullLineup().has("BENCH", "WR", 19).has("BENCH", "QB", 25).has("BENCH", "TE", 13).has("BENCH", "TE", 3);
        assertThat(words()).containsExactly("START WR 19 / WR 12: 108.0 to 115.0", "START QB 25 / QB 20: 115.0 to 120.0",
                "START TE 13 / TE 10: 120.0 to 123.0");
    }

    @Test
    void theLastPlaceIsHisWhoMayNotPlay() {
        aFullLineup().has("BENCH", "WR", 19).has("BENCH", "QB", 25).has("BENCH", "TE", 13).has("BENCH", "RB", 7);
        mayMiss("RB 18", 0.6);
        assertThat(words()).containsExactly("START WR 19 / WR 12: 108.0 to 115.0", "START QB 25 / QB 20: 115.0 to 120.0",
                "BACKUP RB 18 / RB 7");
    }

    @Test
    void oneASwapSitsNeedsNoBackup() {
        aFullLineup().has("BENCH", "WR", 19).has("BENCH", "QB", 25).has("BENCH", "TE", 13);
        mayMiss("TE 10", 0.4);
        assertThat(words()).as("the third swap sits him").hasSize(3).last().isEqualTo("START TE 13 / TE 10: 120.0 to 123.0");
        mayMiss("RB 16", 0.6);
        assertThat(words()).as("the other one stays, and he is likelier to play").hasSize(3).last()
                .isEqualTo("BACKUP RB 16");
    }

    /** Before, a back who should start over somebody else was given as the one to use for a tight end. */
    @Test
    void whoToUseInsteadCanHaveTheSpot() {
        has("QB", "QB", 20).has("RB", "RB", 18).has("RB", "RB", 16).has("WR", "WR", 17).has("WR", "WR", 15).has("TE", "TE", 0)
                .has("FLEX_RWT", "WR", 12).has("BENCH", "RB", 14);
        assertThat(words()).containsExactly("REPLACE TE 0: 98.0 to 98.0", "START RB 14 / WR 12: 98.0 to 100.0");
    }

    @Test
    void aManOnlyThePlatformHasInThatSpotKeepsIt() {
        has("QB", "QB", 20).has("RB", "RB", 18).has("RB", "RB", 16).has("WR", "WR", 17).has("WR", "WR", 15).has("TE", "QB", 9)
                .has("FLEX_RWT", "WR", 12).has("BENCH", "RB", 14).has("BENCH", "TE", 10);
        assertThat(words()).as("a quarterback to us, and the tight end there")
                .containsExactly("START RB 14 / WR 12: 107.0 to 109.0", "START TE 10 / QB 9: 109.0 to 110.0");
    }

    /**
     * Any roster, lineup and week. Followed until it has nothing more to say, it makes the best lineup there is. On the way
     * nobody loses his spot without being named, and an empty spot is one nobody is in.
     */
    @Test
    void followingItMakesTheBestLineup() {
        // Fixed, so a failure is the same one tomorrow.
        Random random = new Random(20261230);
        int swaps = 0;
        int filled = 0;
        int three = 0;
        for (int round = 0; round < 600; round++) {
            NextMovesTests team = new NextMovesTests();
            List<String> open = new ArrayList<>();
            team.slots.forEach((slot, count) -> open.addAll(Collections.nCopies(count, slot.name())));
            for (String slot : List.copyOf(open)) {
                int kind = random.nextInt(12);
                if (kind == 0) {
                    team.unmatched.add(new RosterRow("1", "x", slot, null, null, null, null, null, null));
                } else if (kind > 1) {
                    List<String> can = RosterSlot.valueOf(slot).eligible().stream().sorted().toList();
                    team.has(slot, can.get(random.nextInt(can.size())), random.nextInt(24), random.nextInt(6) == 0 ? STARTED : TO_PLAY);
                }
            }
            for (int i = 0; i < 6; i++) {
                team.has("BENCH", List.of("QB", "RB", "RB", "WR", "WR", "TE").get(random.nextInt(6)), random.nextInt(24),
                        random.nextInt(6) == 0 ? STARTED : TO_PLAY);
            }
            double best = team.best();
            double last = Double.MAX_VALUE;
            for (int turn = 0; ; turn++) {
                assertThat(turn).as("round %d ends", round).isLessThan(9);
                List<NextMove> next = team.next().stream().filter(move -> move.points().after() > move.points().before()).toList();
                assertThat(next.size()).isLessThanOrEqualTo(3);
                if (next.isEmpty()) {
                    break;
                }
                three += next.size() == 3 && next.stream().allMatch(move -> "START".equals(move.kind())) ? 1 : 0;
                for (NextMove move : next) {
                    boolean start = "START".equals(move.kind());
                    PlayerLine in = start ? move.player() : move.other();
                    PlayerLine out = start ? move.other() : move.player();
                    double gain = team.points(in.id()) - (out == null ? 0 : team.points(out.id()));
                    assertThat(move.points().after() - move.points().before()).as("round %d: %s", round, said(move)).isEqualTo(gain, within(1e-6));
                    if (start) {
                        assertThat(gain).as("round %d: best first", round).isLessThanOrEqualTo(last);
                        last = gain;
                    }
                    team.make(in.id(), out == null ? null : out.id(), "round %d: %s".formatted(round, said(move)));
                    swaps += out == null ? 0 : 1;
                    filled += out == null ? 1 : 0;
                }
            }
            assertThat(team.set()).as("round %d", round).isEqualTo(best, within(1e-6));
        }
        assertThat(List.of(swaps, filled, three)).as("there was plenty of each").allMatch(count -> count > 50);
    }

    private double points(long id) {
        return players.get(id).week(WEEK);
    }

    private double set() {
        return held.stream().filter(man -> man.starting() != null).mapToDouble(man -> points(man.id())).sum();
    }

    /** The spots nobody is stuck in. */
    private Map<RosterSlot, Integer> free() {
        Map<RosterSlot, Integer> free = new EnumMap<>(slots);
        unmatched.forEach(row -> free.merge(RosterSlot.valueOf(row.slot()), -1, Integer::sum));
        held.stream().filter(man -> man.starting() != null && STARTED.equals(players.get(man.id()).teamId()))
                .forEach(man -> free.merge(man.starting(), -1, Integer::sum));
        return free;
    }

    private double best() {
        double stuck = held.stream().filter(man -> man.starting() != null && STARTED.equals(players.get(man.id()).teamId()))
                .mapToDouble(man -> points(man.id())).sum();
        return stuck + LineupOptimizer.solve(free(), held.stream().map(man -> players.get(man.id()))
                .filter(player -> !STARTED.equals(player.teamId()) && player.week(WEEK) > 0)
                .map(player -> new Candidate(player.id(), player.position(), player.week(WEEK))).toList()).total();
    }

    /** As a member would: he goes in, whoever is named comes out, and everybody else has to have a spot. */
    private void make(long in, Long out, String what) {
        List<Held> after = new ArrayList<>();
        List<Candidate> moving = new ArrayList<>();
        for (Held man : held) {
            boolean stuck = STARTED.equals(players.get(man.id()).teamId());
            boolean starts = man.id() == in || man.starting() != null && (out == null || man.id() != out);
            if (starts && !stuck) {
                moving.add(new Candidate(man.id(), players.get(man.id()).position(), 1));
            } else {
                assertThat(stuck && (man.id() == in || out != null && man.id() == out)).as(what).isFalse();
                after.add(starts ? man : new Held(man.id(), "BENCH", false));
            }
        }
        List<LineupOptimizer.Spot> spots = LineupOptimizer.solve(free(), moving).spots().stream()
                .filter(spot -> spot.playerId() != null).toList();
        assertThat(spots).as("%s, and everybody has a spot", what).hasSameSizeAs(moving);
        spots.forEach(spot -> after.add(new Held(spot.playerId(), spot.slot().name(), false)));
        held.clear();
        held.addAll(after);
    }
}
