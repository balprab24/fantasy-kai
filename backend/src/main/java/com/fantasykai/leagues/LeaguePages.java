package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueLoader.Loaded;
import com.fantasykai.leagues.LeagueNow.Doing;
import com.fantasykai.leagues.LeagueNow.Held;
import com.fantasykai.leagues.LeagueNow.Plan;
import com.fantasykai.leagues.LeaguePageDtos.LaterWeek;
import com.fantasykai.leagues.LeaguePageDtos.LineupLine;
import com.fantasykai.leagues.LeaguePageDtos.Matchup;
import com.fantasykai.leagues.LeaguePageDtos.MatchupLine;
import com.fantasykai.leagues.LeaguePageDtos.Move;
import com.fantasykai.leagues.LeaguePageDtos.OtherMatchup;
import com.fantasykai.leagues.LeaguePageDtos.Pickup;
import com.fantasykai.leagues.LeaguePageDtos.PlayerLine;
import com.fantasykai.leagues.LeaguePageDtos.PositionPart;
import com.fantasykai.leagues.LeaguePageDtos.RosterLine;
import com.fantasykai.leagues.LeaguePageDtos.RosterPage;
import com.fantasykai.leagues.LeaguePageDtos.Side;
import com.fantasykai.leagues.LeaguePageDtos.Stage;
import com.fantasykai.leagues.LeaguePageDtos.Starter;
import com.fantasykai.leagues.LeaguePageDtos.Table;
import com.fantasykai.leagues.LeaguePageDtos.TeamLine;
import com.fantasykai.leagues.LeaguePageDtos.Waivers;
import com.fantasykai.leagues.LeagueProvider.Bracket;
import com.fantasykai.leagues.LeagueRepository.MatchupRow;
import com.fantasykai.leagues.LeagueRepository.RosterRow;
import com.fantasykai.leagues.LeagueRepository.TeamRow;
import com.fantasykai.leagues.LineupOptimizer.Lineup;
import com.fantasykai.leagues.LineupOptimizer.Spot;
import com.fantasykai.leagues.Pickups.Pick;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.WeekPlayed.Game;
import com.fantasykai.leagues.WeekPlayed.Scores;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.scoring.ScoringEngine;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;

/**
 * The four pages of a league: every team ranked, this week's matchup, the member's lineup, and who is free. Read only.
 * All four ask one {@link LeagueNow} for a player's points and for a lineup, so they agree with each other, and with
 * Rankings and the injury list, whose numbers those are.
 */
@Service
class LeaguePages {

    /** How the league lists its positions. The last two are played by a man or a team with no page of ours. */
    private static final List<String> POSITIONS = List.of("QB", "RB", "WR", "TE", "K", TeamDefense.POSITION);
    private static final int FREE_AT_A_POSITION = 30;
    /** Two of a kind at most, so six players are not six receivers. One quarterback is all most teams can start. */
    private static final int BEST_FREE = 6;
    private static final String GONE = "A team that left";

    /** A move somebody is trying, written {@code add} or {@code add:drop}. */
    record Trial(long add, Long drop) {

        static final int MOST = 10;

        static Trial of(String text) {
            String[] parts = text.split(":", -1);
            try {
                if (parts.length <= 2) {
                    return new Trial(Long.parseLong(parts[0]), parts.length == 1 ? null : (Long) Long.parseLong(parts[1]));
                }
            } catch (NumberFormatException e) {
                // answered below, with every other bad one
            }
            throw new IllegalArgumentException("a move is a player to add, or one to add and one to drop: 12 or 12:34");
        }
    }

    private final LeagueLoader loader;
    private final WeekPlayed played;
    private final LeagueRepository leagues;
    private final RosterFacts facts;

    LeaguePages(LeagueLoader loader, WeekPlayed played, LeagueRepository leagues, RosterFacts facts) {
        this.loader = loader;
        this.played = played;
        this.leagues = leagues;
        this.facts = facts;
    }

    // ---------------------------------------------------------------- League

    Table table(long userId, long leagueId) {
        LeagueNow league = loader.load(userId, leagueId).league();
        Integer week = league.weeks().week();
        List<String> parts = positions(league).stream().filter(ScoringPosition.ALL::contains).toList();
        boolean streams = league.slots().containsKey(RosterSlot.K) || league.slots().containsKey(RosterSlot.DST);

        record Ranked(TeamRow team, Plan plan, Map<String, Double> byPosition) {}
        List<Ranked> ranked = league.teams().stream().map(team -> {
            Plan plan = league.plan(league.held(team.externalTeamId()));
            Map<String, Double> byPosition = new HashMap<>();
            plan.shares().forEach(share -> byPosition.merge(league.players().get(share.id()).position(), share.points(),
                    Double::sum));
            return new Ranked(team, plan, byPosition);
        }).sorted(Comparator.comparingDouble((Ranked team) -> team.plan().total()).reversed()
                .thenComparing(team -> team.team().externalTeamId())).toList();

        List<TeamLine> teams = new ArrayList<>();
        for (Ranked one : ranked) {
            TeamRow team = one.team();
            teams.add(new TeamLine(1 + better(ranked.stream().map(other -> other.plan().total()), one.plan().total()),
                    team.externalTeamId(), team.name(), team.managerName(), team.externalTeamId().equals(league.mine()),
                    team.wins(), team.losses(), team.ties(), round(one.plan().total()),
                    parts.stream().map(position -> {
                        double points = one.byPosition().getOrDefault(position, 0.0);
                        return new PositionPart(position, round(points), 1 + better(
                                ranked.stream().map(other -> other.byPosition().getOrDefault(position, 0.0)), points));
                    }).toList(),
                    streams ? (Double) round(one.byPosition().getOrDefault("K", 0.0)
                            + one.byPosition().getOrDefault(TeamDefense.POSITION, 0.0)) : null,
                    number(team.totals().pointsFor()), number(team.totals().pointsAgainst()), team.totals().streak(),
                    week != null && league.doing(team.externalTeamId(), week) == Doing.OUT,
                    league.held(team.externalTeamId()).stream().map(man -> league.players().get(man.id()))
                            .sorted(BY_POINTS).map(player -> line(league, player)).toList()));
        }
        List<PlayerLine> bestFree = new ArrayList<>();
        if (league.mine() != null && league.weeks().playing()) {
            Map<String, Integer> taken = new HashMap<>();
            free(league).players().stream().filter(player -> ScoringPosition.ALL.contains(player.position()))
                    .filter(player -> taken.merge(player.position(), 1, Integer::sum)
                            <= ("QB".equals(player.position()) ? 1 : 2))
                    .limit(BEST_FREE).forEach(player -> bestFree.add(line(league, player)));
        }
        return new Table(stage(league), teams, bestFree, unmatched(league, null));
    }

    private static int better(Stream<Double> others, double points) {
        return (int) others.filter(other -> other > points).count();
    }

    // ---------------------------------------------------------------- Matchup

    Matchup matchup(long userId, long leagueId) {
        Loaded loaded = loader.load(userId, leagueId);
        LeagueNow now = loaded.league();
        Stage stage = stage(now);
        String mine = team(now);
        // Once it is over, the last game of theirs that we have.
        Integer week = now.weeks().playing() ? now.weeks().week()
                : now.matchups().stream().filter(row -> row.externalTeamId().equals(mine)).map(MatchupRow::week)
                        .max(Integer::compare).orElse(null);
        if (week == null || now.weeks().phase() == LeagueWeeks.Phase.NOT_STARTED) {
            return new Matchup(stage, null, null, false, null, null, null, List.of(), List.of(), List.of(), null);
        }
        Map<Integer, Game> games = now.weeks().playing() ? now.games() : played.games(now.league().season(), week);
        LeagueNow then = now.during(week, games);
        int shown = week;
        MatchupRow game = then.matchup(mine, shown);
        String doing = then.doing(mine, shown).name();
        boolean consolation = game != null && game.bracket() == Bracket.CONSOLATION;
        Integer otherWeek = then.otherWeekOfRound(shown);
        if (!now.weeks().playing() && !setFor(then, shown, games)) {
            return new Matchup(stage, week, doing, consolation, otherWeek, null, null, List.of(), List.of(), List.of(),
                    played.updatedAt());
        }
        Scores scores = played.scores(then.league().season(), shown, loaded.rules(), loaded.kdst());
        String opponent = game == null ? null : game.opponentExternalTeamId();
        Lineup ours = lineup(then, mine, shown, scores);
        Lineup theirs = opponent == null ? null : lineup(then, opponent, shown, scores);
        List<MatchupLine> rows = IntStream.range(0, ours.spots().size()).mapToObj(i -> new MatchupLine(
                ours.spots().get(i).slot().name(), LeagueNow.LABELS.get(ours.spots().get(i).slot()),
                starter(then, ours.spots().get(i), scores),
                theirs == null ? null : starter(then, theirs.spots().get(i), scores))).toList();
        List<OtherMatchup> others = then.matchups().stream().filter(row -> row.week() == shown)
                .filter(row -> row.externalTeamId().compareTo(row.opponentExternalTeamId()) < 0)
                .filter(row -> !row.externalTeamId().equals(mine) && !row.opponentExternalTeamId().equals(mine))
                .sorted(Comparator.comparing(row -> row.bracket() != Bracket.TITLE))
                .map(row -> new OtherMatchup(
                        side(then, row.externalTeamId(), lineup(then, row.externalTeamId(), shown, scores), scores),
                        side(then, row.opponentExternalTeamId(), lineup(then, row.opponentExternalTeamId(), shown, scores), scores),
                        row.bracket() == Bracket.TITLE)).toList();
        return new Matchup(stage, week, doing, consolation, otherWeek, side(then, mine, ours, scores),
                theirs == null ? null : side(then, opponent, theirs, scores), rows, others, later(now, shown),
                played.updatedAt());
    }

    /** What is left of the member's own schedule. A bracket's next round is not known until this one is over. */
    private static List<LaterWeek> later(LeagueNow league, int week) {
        String mine = league.mine();
        return IntStream.rangeClosed(week + 1, Math.max(week, league.weeks().last())).mapToObj(next -> {
            MatchupRow game = league.matchup(mine, next);
            if (game == null) {
                return league.doing(mine, next) == Doing.BYE ? new LaterWeek(next, null, true, false) : null;
            }
            TeamRow opponent = league.team(game.opponentExternalTeamId());
            return new LaterWeek(next, opponent == null ? GONE : opponent.name(), league.playoffs(next),
                    game.bracket() == Bracket.CONSOLATION);
        }).filter(Objects::nonNull).toList();
    }

    /**
     * Whether the lineups we have are the ones that week was played with. They are the ones on the day the league was
     * read, so for any week but its last they are only if that was before the next one began.
     */
    private boolean setFor(LeagueNow league, int week, Map<Integer, Game> games) {
        Instant read = league.league().syncedAt();
        return begun(games, read) && (week >= league.weeks().last()
                || !begun(played.games(league.league().season(), week + 1), read));
    }

    private static boolean begun(Map<Integer, Game> games, Instant at) {
        return games.values().stream().anyMatch(game -> game.startedBy(at));
    }

    private static ToDoubleFunction<Outlook> worth(LeagueNow league, int week, Scores scores) {
        return player -> {
            Double scored = scored(league, player, scores);
            return scored == null ? player.week(week) : scored;
        };
    }

    private static Double scored(LeagueNow league, Outlook player, Scores scores) {
        Game game = league.game(player);
        return game == null ? null : scores.of(player.id(), player.position(), game.id());
    }

    private static Lineup lineup(LeagueNow league, String team, int week, Scores scores) {
        return league.lineup(league.held(team), week, worth(league, week, scores));
    }

    private static Side side(LeagueNow league, String externalTeamId, Lineup lineup, Scores scores) {
        TeamRow team = league.team(externalTeamId);
        double scored = 0;
        int toPlay = 0;
        int waiting = 0;
        for (Spot spot : lineup.spots()) {
            if (spot.playerId() == null) {
                continue;
            }
            Outlook player = league.players().get(spot.playerId());
            if (scored(league, player, scores) != null) {
                scored += spot.points();
            } else if (league.started(player)) {
                waiting++;
            } else {
                toPlay++;
            }
        }
        return new Side(externalTeamId, team == null ? GONE : team.name(), team == null ? 0 : team.wins(),
                team == null ? 0 : team.losses(), team == null ? 0 : team.ties(), round(lineup.total()), round(scored),
                toPlay, waiting);
    }

    private static Starter starter(LeagueNow league, Spot spot, Scores scores) {
        if (spot.playerId() == null) {
            return null;
        }
        Outlook player = league.players().get(spot.playerId());
        return new Starter(line(league, player), round(spot.points()), scored(league, player, scores) != null);
    }

    // ---------------------------------------------------------------- Roster

    RosterPage roster(long userId, long leagueId) {
        Loaded loaded = loader.load(userId, leagueId);
        LeagueNow league = loaded.league();
        String mine = team(league);
        boolean playing = league.weeks().playing();
        int week = playing ? league.weeks().week() : LeagueWeeks.WHOLE_SEASON;
        Scores scores = playing ? played.scores(league.league().season(), week, loaded.rules(), loaded.kdst()) : Scores.NONE;
        ToDoubleFunction<Outlook> worth = worth(league, week, scores);
        List<Held> held = league.held(mine);
        Lineup best = league.lineup(held, week, worth);
        Set<Long> starting = best.spots().stream().map(Spot::playerId).filter(Objects::nonNull).collect(Collectors.toSet());
        List<Held> set = held.stream().filter(man -> league.slots().containsKey(man.starting())).toList();
        Set<Long> setIds = set.stream().map(Held::id).collect(Collectors.toSet());

        RosterFacts.Facts known = facts.of(league, held.stream().map(man -> league.players().get(man.id())).toList(),
                loaded.rules(), loaded.kdst());
        List<RosterLine> lineup = best.spots().stream().map(spot -> {
            Outlook player = spot.playerId() == null ? null : league.players().get(spot.playerId());
            return rosterLine(league, spot.slot(), player, round(spot.points()), scores, known,
                    playing && player != null && !setIds.contains(player.id()) ? "BENCHED" : null);
        }).toList();
        List<RosterLine> bench = new ArrayList<>();
        List<RosterLine> reserve = new ArrayList<>();
        held.stream().filter(man -> !starting.contains(man.id())).sorted(Comparator
                .comparing((Held man) -> league.players().get(man.id()), Comparator.comparingDouble(worth).reversed()
                        .thenComparing(BY_POINTS))).forEach(man -> {
                    Outlook player = league.players().get(man.id());
                    (man.reserve() ? reserve : bench).add(rosterLine(league, null, player,
                            player.usual() == null ? null : (Double) round(worth.applyAsDouble(player)), scores, known,
                            playing && setIds.contains(man.id()) ? "STARTED" : null));
                });

        MatchupRow game = playing ? league.matchup(mine, week) : null;
        Side opponent = game == null ? null : side(league, game.opponentExternalTeamId(),
                lineup(league, game.opponentExternalTeamId(), week, scores), scores);
        return new RosterPage(stage(league), round(best.total()),
                playing ? (Double) round(set.stream().map(man -> league.players().get(man.id())).mapToDouble(worth).sum()) : null,
                opponent, lineup, bench, reserve,
                playing ? NextMoves.of(league, held, worth, known.odds(), pickups(league, held, Set.of()),
                        free(league).players(), player -> line(league, player)) : List.of(),
                unmatched(league, mine), playing ? played.updatedAt() : null);
    }

    private static RosterLine rosterLine(LeagueNow league, RosterSlot slot, Outlook player, Double points, Scores scores,
            RosterFacts.Facts known, String differs) {
        return new RosterLine(slot == null ? null : slot.name(), slot == null ? null : LeagueNow.LABELS.get(slot),
                player == null ? null : line(league, player), player == null ? null : points,
                player != null && scored(league, player, scores) != null, differs,
                player == null ? null : number(known.lastThree().get(player.id())),
                player == null || player.line() == null ? null : player.line().snapShare(),
                player == null ? null : known.odds().get(player.id()));
    }

    // ---------------------------------------------------------------- Waivers

    Waivers waivers(long userId, long leagueId, List<Trial> trials) {
        LeagueNow league = loader.load(userId, leagueId).league();
        String mine = team(league);
        List<Held> held = league.held(mine);
        double before = league.plan(held).total();
        if (!league.weeks().playing()) {
            return new Waivers(stage(league), round(before), round(before), List.of(), List.of(), List.of(), List.of(),
                    List.of(), false, unmatched(league, mine), 0);
        }
        Free free = free(league);
        Map<Long, Outlook> pool = free.players().stream().collect(Collectors.toMap(Outlook::id, player -> player));
        Set<Long> added = new HashSet<>();
        List<Move> moves = new ArrayList<>();
        for (Trial trial : trials) {
            Outlook add = pool.get(trial.add());
            if (add == null || !added.add(trial.add())) {
                throw new IllegalArgumentException("One of the players you are trying is not free in this league any more.");
            }
            Outlook drop = null;
            if (trial.drop() == null) {
                drop = pickups(league, held, added).of(add).orElseThrow(() -> new IllegalArgumentException(
                        "There is nobody on your team we could suggest dropping for " + add.name() + ".")).drop();
            } else if (held.stream().anyMatch(man -> man.id() == trial.drop() && !man.dropped() && !man.reserve()
                    && !added.contains(man.id()))) {
                drop = league.players().get(trial.drop());
            } else {
                throw new IllegalArgumentException("One of the players you would drop is not on your team any more.");
            }
            held = Pickups.with(held, add, drop);
            moves.add(new Move(line(league, add), drop == null ? null : line(league, drop)));
        }
        Pickups pickups = pickups(league, held, added);
        List<Outlook> left = free.players().stream().filter(player -> !added.contains(player.id())).toList();
        List<Pick> best = pickups.best(left);
        Set<Long> suggested = best.stream().map(pick -> pick.add().id()).collect(Collectors.toSet());
        Map<String, Integer> listed = new HashMap<>();
        double now = pickups.before().total();
        return new Waivers(stage(league), round(now), round(before), moves,
                // One who is stuck in the lineup with nothing adds nothing.
                pickups.before().shares().stream().filter(share -> share.points() > 0).map(share -> new LineupLine(share.slot().name(),
                        LeagueNow.LABELS.get(share.slot()), line(league, league.players().get(share.id())),
                        round(share.points()), share.starts(), added.contains(share.id()))).toList(),
                best.stream().map(pick -> new Pickup(line(league, pick.add()),
                        pick.drop() == null ? null : line(league, pick.drop()),
                        new LeaguePageDtos.Change(round(now), round(pick.after().total())))).toList(),
                positions(league),
                left.stream().filter(player -> !suggested.contains(player.id()))
                        .filter(player -> listed.merge(player.position(), 1, Integer::sum) <= FREE_AT_A_POSITION)
                        .map(player -> line(league, player)).toList(),
                pickups.openSpot(), unmatched(league, mine), free.hidden());
    }

    private Pickups pickups(LeagueNow league, List<Held> held, Set<Long> added) {
        return new Pickups(league, held, loader.rosterSize(league.league()), (int) league.rosters()
                .getOrDefault(league.mine(), List.of()).stream().filter(spot -> spot.candidate() == null
                        && !"IR".equals(spot.slot()) && !"TAXI".equals(spot.slot())).count(), added);
    }

    /** @param hidden how many more look free, and could be the man on a roster whom we did not recognize */
    private record Free(List<Outlook> players, int hidden) {}

    /** Everybody on no team in the league who is worth something in it, best first. */
    private Free free(LeagueNow league) {
        Set<Long> taken = league.rosters().values().stream().flatMap(List::stream).map(RosterRow::candidate)
                .filter(Objects::nonNull).collect(Collectors.toSet());
        List<String> positions = positions(league);
        List<Outlook> free = league.players().values().stream()
                .filter(player -> !taken.contains(player.id()) && positions.contains(player.position()))
                .filter(player -> player.points() > 0).sorted(BY_POINTS).toList();
        if (unmatched(league, null) == 0) {
            return new Free(free, 0);
        }
        Set<Long> certain = leagues.recognized(league.league().platform(), free.stream().map(Outlook::id)
                .filter(id -> TeamDefense.playerId(id) != null).toList());
        List<Outlook> known = free.stream()
                .filter(player -> TeamDefense.playerId(player.id()) == null || certain.contains(player.id())).toList();
        return new Free(known, free.size() - known.size());
    }

    // ---------------------------------------------------------------- shared

    private static final Comparator<Outlook> BY_POINTS =
            Comparator.comparingDouble(Outlook::points).reversed().thenComparingLong(Outlook::id);

    private static String team(LeagueNow league) {
        if (league.mine() == null) {
            throw new LeagueTeamNotChosenException();
        }
        return league.mine();
    }

    private static Stage stage(LeagueNow league) {
        LeagueWeeks weeks = league.weeks();
        Integer week = weeks.week();
        return new Stage(weeks.phase().name(), week, weeks.last(), weeks.playing() ? weeks.left() : List.of(),
                week == null || league.mine() == null ? null : league.doing(league.mine(), week).name(),
                week != null && league.playoffs(week), league.notCounted());
    }

    /** The positions the league starts, counted or not. */
    private List<String> positions(LeagueNow league) {
        Set<String> started = loader.slots(league.league().rosterSlots()).entrySet().stream()
                .filter(slot -> slot.getValue() > 0).flatMap(slot -> slot.getKey().eligible().stream())
                .collect(Collectors.toSet());
        return POSITIONS.stream().filter(started::contains).toList();
    }

    /** Roster spots we could match to nobody, on one team or on all of them. */
    private static int unmatched(LeagueNow league, String externalTeamId) {
        Collection<List<RosterRow>> rosters = externalTeamId == null ? league.rosters().values()
                : List.of(league.rosters().getOrDefault(externalTeamId, List.of()));
        return (int) rosters.stream().flatMap(List::stream).filter(spot -> spot.candidate() == null).count();
    }

    static PlayerLine line(LeagueNow league, Outlook player) {
        Game game = league.game(player);
        boolean playing = league.weeks().playing();
        boolean numbers = player.usual() != null;
        return new PlayerLine(player.id(), TeamDefense.playerId(player.id()), player.name(), player.position(),
                player.team(), game == null ? null : game.opponent(), game == null ? null : (Boolean) game.home(),
                game == null ? null : game.kickoff(), league.started(player),
                numbers && playing ? (Double) round(player.week(league.weeks().week())) : null,
                numbers ? (Double) round(player.usual()) : null, numbers ? (Double) round(player.points()) : null,
                player.rank(), player.availability().name(), away(league, player, game),
                player.line() == null ? null : player.line().startingInstead());
    }

    private static String away(LeagueNow league, Outlook player, Game game) {
        if (player.status() != RestOfSeason.Status.PROJECTED) {
            return player.status().name();
        }
        if (!league.weeks().playing()) {
            return null;
        }
        if (player.availability() == AvailabilityStatus.RESERVE) {
            return "RESERVE";
        }
        if (player.teamId() == null || player.availability() == AvailabilityStatus.NOT_ON_ROSTER) {
            return "NO_TEAM";
        }
        if (game == null) {
            return "BYE";
        }
        if (player.week(league.weeks().week()) != 0) {
            return null;
        }
        if (player.availability() == AvailabilityStatus.OUT || player.line() != null && player.line().outOnSleeper()) {
            return "OUT";
        }
        // Somebody else plays: the quarterback ahead of him, or the man who kicks.
        return player.line() != null && player.line().ranked() ? null : "BACKUP";
    }

    private static Double number(Number value) {
        return value == null ? null : (Double) round(value.doubleValue());
    }

    /** Once, here, at the boundary. */
    private static double round(double points) {
        return ScoringEngine.roundForDisplay(points);
    }
}
