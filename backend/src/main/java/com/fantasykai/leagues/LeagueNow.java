package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueProvider.Bracket;
import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.leagues.LeagueRepository.MatchupRow;
import com.fantasykai.leagues.LeagueRepository.RosterRow;
import com.fantasykai.leagues.LeagueRepository.TeamRow;
import com.fantasykai.leagues.LineupOptimizer.Candidate;
import com.fantasykai.leagues.LineupOptimizer.Lineup;
import com.fantasykai.leagues.LineupOptimizer.Spot;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.WeekPlayed.Game;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;

/**
 * One league as it stands, with everybody's points, for one request. Every page builds its lineups here, so two pages
 * cannot field the same team differently.
 *
 * @param now        when the request was made
 * @param weeks      where the season is
 * @param slots      the starting spots that count
 * @param uncounted  K and D/ST, when they are in nobody's total: who starts there is shown and never added
 * @param notCounted starting spots left out of every total, by their name on screen: K or D/ST when they cannot be projected
 *                   for every team, and the ones we have no numbers for at all, like a linebacker's
 * @param rosters    by the platform's team id
 * @param players    everybody worth something, on a roster or not
 * @param games      the week being played, by our id for the NFL team
 */
record LeagueNow(LeagueRow league, Instant now, LeagueWeeks weeks, Map<RosterSlot, Integer> slots,
        Map<RosterSlot, Integer> uncounted, List<String> notCounted, List<TeamRow> teams, Map<String, List<RosterRow>> rosters,
        Map<Long, Outlook> players, Map<Integer, Game> games, List<MatchupRow> matchups,
        Map<Integer, Set<String>> byes) {

    /** What a starting slot is called on screen. */
    static final Map<RosterSlot, String> LABELS = Map.of(
            RosterSlot.QB, "QB", RosterSlot.RB, "RB", RosterSlot.WR, "WR", RosterSlot.TE, "TE",
            RosterSlot.FLEX_RWT, "Flex", RosterSlot.FLEX_WR, "W/R flex", RosterSlot.FLEX_WT, "W/T flex",
            RosterSlot.SUPERFLEX, "Superflex", RosterSlot.K, "K", RosterSlot.DST, "D/ST");

    /**
     * Somebody a lineup can be made of.
     *
     * @param slot    where the platform has him; null for a man who was just added
     * @param dropped he is off the team, but a game of his that began before that still counts
     */
    record Held(long id, String slot, boolean dropped) {

        /** On injured reserve or a taxi squad: he cannot start and takes no ordinary roster spot. */
        boolean reserve() {
            return "IR".equals(slot) || "TAXI".equals(slot);
        }

        RosterSlot starting() {
            for (RosterSlot starting : RosterSlot.values()) {
                if (starting.starts() && starting.name().equals(slot)) {
                    return starting;
                }
            }
            return null;
        }
    }

    /** What one man adds to a plan's total: his points in the weeks he starts, over all of the weeks. */
    record Share(long id, double points) {}

    /**
     * Who starts in a spot that is in nobody's total.
     *
     * @param id      null for nobody, or somebody we could not match
     * @param unknown the platform has somebody there whom we could not match
     */
    record Uncounted(RosterSlot slot, Long id, boolean unknown) {}

    /** Every week's best lineup, averaged. {@code total} is the sum of the shares, to the last bit. */
    record Plan(double total, List<Share> shares) {}

    /** The same league with one week's games in front of it: the one being played, or one of a season that is over. */
    LeagueNow during(int week, Map<Integer, Game> itsGames) {
        return new LeagueNow(league, now, new LeagueWeeks(weeks.phase(), week, weeks.last(), weeks.left()), slots,
                uncounted, notCounted, teams, rosters, players, itsGames, matchups, byes);
    }

    String mine() {
        return league.myTeamExternalId();
    }

    TeamRow team(String externalTeamId) {
        return teams.stream().filter(team -> team.externalTeamId().equals(externalTeamId)).findFirst().orElse(null);
    }

    /** Everybody on a team we could match to somebody. */
    List<Held> held(String externalTeamId) {
        return rosters.getOrDefault(externalTeamId, List.of()).stream()
                .filter(spot -> spot.candidate() != null && players.containsKey(spot.candidate()))
                .map(spot -> new Held(spot.candidate(), spot.slot(), false)).toList();
    }

    Game game(Outlook player) {
        return player.teamId() == null ? null : games.get(player.teamId());
    }

    /** His game this week has begun, so nobody can move him. */
    boolean started(Outlook player) {
        Game game = game(player);
        return game != null && game.startedBy(now);
    }

    /**
     * The best a team can do in a week.
     *
     * <p>In the week being played, a man whose game has begun stays where the platform has him: he counts if he is in a
     * starting spot, and cannot be put in one if he is not. Nobody worth nothing is started, so a spot can be empty.
     *
     * @param worth what each is worth that week
     */
    Lineup lineup(Collection<Held> held, int week, ToDoubleFunction<Outlook> worth) {
        boolean thisWeek = thisWeek(week);
        Map<RosterSlot, Integer> open = new EnumMap<>(RosterSlot.class);
        open.putAll(slots);
        List<Spot> spots = new ArrayList<>();
        List<Candidate> free = new ArrayList<>();
        for (Held man : held) {
            Outlook player = players.get(man.id());
            if (thisWeek && started(player)) {
                RosterSlot slot = man.starting();
                if (slot != null && open.getOrDefault(slot, 0) > 0) {
                    open.merge(slot, -1, Integer::sum);
                    spots.add(new Spot(slot, man.id(), worth.applyAsDouble(player)));
                }
                continue;
            }
            double points = worth.applyAsDouble(player);
            if (!man.reserve() && !man.dropped() && points > 0) {
                free.add(new Candidate(man.id(), player.position(), points));
            }
        }
        spots.addAll(LineupOptimizer.solve(open, free).spots());
        spots.sort(Comparator.comparing(Spot::slot).thenComparing(Comparator.comparingDouble(Spot::points).reversed())
                .thenComparing(spot -> spot.playerId() == null ? Long.MAX_VALUE : spot.playerId()));
        return new Lineup(List.copyOf(spots), spots.stream().mapToDouble(Spot::points).reduce(0, Double::sum));
    }

    Lineup lineup(Collection<Held> held, int week) {
        return lineup(held, week, player -> player.week(week));
    }

    private boolean thisWeek(int week) {
        return weeks.week() != null && week == weeks.week();
    }

    /**
     * The positions a lineup can still be changed at that week, counted or not. In the one being played, a spot is taken once
     * its man's game has begun. None in a week the team is off: nothing a lineup does then counts.
     */
    Set<String> open(String externalTeamId, Collection<Held> held, int week) {
        Set<String> open = new HashSet<>(open(externalTeamId, held, week, slots));
        open.addAll(open(externalTeamId, held, week, uncounted));
        return open;
    }

    private Set<String> open(String externalTeamId, Collection<Held> held, int week, Map<RosterSlot, Integer> spots) {
        Doing doing = doing(externalTeamId, week);
        if (doing == Doing.BYE || doing == Doing.NO_GAME) {
            return Set.of();
        }
        Map<RosterSlot, Integer> open = new EnumMap<>(RosterSlot.class);
        open.putAll(spots);
        if (thisWeek(week)) {
            held.stream().filter(man -> man.starting() != null && started(players.get(man.id())))
                    .forEach(man -> open.computeIfPresent(man.starting(), (slot, count) -> count - 1));
        }
        return open.entrySet().stream().filter(slot -> slot.getValue() > 0)
                .flatMap(slot -> slot.getKey().eligible().stream()).collect(Collectors.toSet());
    }

    /** The first week the member can still change a lineup that counts, or the last there is. */
    int firstOpen(Collection<Held> held) {
        return weeks.left().stream().filter(week -> !open(mine(), held, week, slots).isEmpty()).findFirst()
                .orElse(weeks.left().getLast());
    }

    /**
     * Who starts in the spots that are in nobody's total: whoever the platform has there, else the best there is.
     *
     * @param held his team, with any moves being tried in it
     */
    List<Uncounted> uncounted(String externalTeamId, Collection<Held> held, ToDoubleFunction<Outlook> worth) {
        List<Uncounted> spots = new ArrayList<>();
        uncounted.forEach((slot, count) -> {
            List<Held> men = held.stream().filter(man -> !man.dropped() && (man.starting() == slot
                            || !man.reserve() && slot.eligible().contains(players.get(man.id()).position())))
                    .sorted(Comparator.comparing((Held man) -> man.starting() != slot)
                            .thenComparing(man -> -worth.applyAsDouble(players.get(man.id()))).thenComparingLong(Held::id)).toList();
            long unknown = rosters.getOrDefault(externalTeamId, List.of()).stream()
                    .filter(spot -> spot.candidate() == null && slot.name().equals(spot.slot())).count();
            for (int i = 0; i < count; i++) {
                spots.add(i < unknown ? new Uncounted(slot, null, true)
                        : new Uncounted(slot, i - unknown < men.size() ? men.get((int) (i - unknown)).id() : null, false));
            }
        });
        return spots;
    }

    /** Points a week over what is left, or over the whole season when it is over. */
    Plan plan(Collection<Held> held) {
        Map<Long, Double> points = new TreeMap<>();
        for (int week : weeks.left()) {
            for (Spot spot : lineup(held, week).spots()) {
                if (spot.playerId() != null) {
                    points.merge(spot.playerId(), spot.points(), Double::sum);
                }
            }
        }
        List<Share> shares = points.entrySet().stream()
                .map(his -> new Share(his.getKey(), his.getValue() / weeks.left().size())).toList();
        return new Plan(shares.stream().mapToDouble(Share::points).reduce(0, Double::sum), shares);
    }

    /** What a team is doing in a week. */
    enum Doing {
        /** It has a game that counts. */
        PLAYING,
        /** It is in the playoffs and waits for the next round. */
        BYE,
        /** The playoffs go on without it. It can still have a game, for a place or for nothing. */
        OUT,
        /** The league plays and it does not, in the regular season. */
        NO_GAME,
        /** We have none of the league's games for that week. */
        NOT_LOADED
    }

    Doing doing(String externalTeamId, int week) {
        MatchupRow game = matchup(externalTeamId, week);
        if (byes.getOrDefault(week, Set.of()).contains(externalTeamId)) {
            return Doing.BYE;
        }
        if (game != null) {
            return game.bracket() == Bracket.CONSOLATION ? Doing.OUT : Doing.PLAYING;
        }
        List<MatchupRow> games = matchups.stream().filter(row -> row.week() == week).toList();
        if (!playoffs(week)) {
            return games.isEmpty() ? Doing.NOT_LOADED : Doing.NO_GAME;
        }
        return byes.containsKey(week) || games.stream().anyMatch(row -> row.bracket() == Bracket.TITLE)
                ? Doing.OUT : Doing.NOT_LOADED;
    }

    MatchupRow matchup(String externalTeamId, int week) {
        return matchups.stream().filter(row -> row.week() == week && row.externalTeamId().equals(externalTeamId))
                .findFirst().orElse(null);
    }

    boolean playoffs(int week) {
        return league.playoffWeekStart() != null && league.playoffWeekStart() > 1 && week >= league.playoffWeekStart();
    }

    /** The week a two-week round has besides this one; null in a round of one week. */
    Integer otherWeekOfRound(int week) {
        if (!playoffs(week)) {
            return null;
        }
        Map<String, String> pairs = titleGames(week);
        for (int other : new int[] {week - 1, week + 1}) {
            // Nobody still playing for the title meets the same team twice, unless it is one game.
            if (!pairs.isEmpty() && pairs.equals(titleGames(other))) {
                return other;
            }
        }
        return null;
    }

    private Map<String, String> titleGames(int week) {
        Map<String, String> pairs = new HashMap<>();
        matchups.stream().filter(row -> row.week() == week && row.bracket() == Bracket.TITLE)
                .forEach(row -> pairs.put(row.externalTeamId(), row.opponentExternalTeamId()));
        return pairs;
    }
}
