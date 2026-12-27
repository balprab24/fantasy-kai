package com.fantasykai.leagues;

import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.leagues.RankedPlayers.Line;
import com.fantasykai.leagues.RankedPlayers.SeasonLine;
import com.fantasykai.projections.Availability;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.AvailabilityService.RosterEntry;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.CorruptHistoryException;
import com.fantasykai.projections.JdbcProjectionInputs;
import com.fantasykai.projections.PlayerHistory;
import com.fantasykai.projections.ProjectionProvider;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.StartingQuarterbacks;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.query.StreamerQueryRepository;
import com.fantasykai.query.StreamerQueryRepository.Lines;
import com.fantasykai.query.StreamerQueryRepository.WeekLine;
import com.fantasykai.scoring.ExplainedScore;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.streamers.StreamerModel;
import com.fantasykai.streamers.StreamerResults;
import com.fantasykai.streamers.StreamerResults.Result;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * What everybody a league could have is worth, under that league's ruleset, in each week it has left. Computed on read;
 * nothing is stored. Every page of a league, and what its team needs, take a player's points from here.
 *
 * <p>For a quarterback, back, receiver or tight end:
 * <ul>
 *   <li><strong>this week</strong>, the number Rankings shows ({@link RankedPlayers}), and 0 for anybody it leaves
 *       off: Out, on a reserve list, a backup quarterback;</li>
 *   <li><strong>every week after it</strong>, his usual line. It is the one stored for this week before anything about
 *       this week moved it, so it is the usual number the injury list has too. He has none stored in his bye, so it
 *       is made on the spot from the same games by the same provider;</li>
 *   <li>0 in a week his team has no game, and in every week while he is on a reserve list or off the roster. A player on
 *       injured reserve may come back; until he is activated, he is projected not to (stated, not modelled);</li>
 *   <li>Out is about one game, so he is back for the next. So is a quarterback, and then the man filling in for him is
 *       a backup again ({@link StartingQuarterbacks#notStartingAfter});</li>
 *   <li>nobody's odds are in here. {@link AvailabilityStatus} carries none, and this does not invent any.</li>
 * </ul>
 *
 * <p>A kicker or a defense has a line stored for each week, since theirs turns on the game ({@code StreamerJob}). No line
 * is 0: a bye, or a week somebody else kicks.
 *
 * <p>When a league's season is over there is nothing left to project, and the points are what everybody scored in it.
 */
@Component
public class RestOfSeason {

    private static final Logger log = LoggerFactory.getLogger(RestOfSeason.class);

    public enum Status {
        /** Has points for these weeks. */
        PROJECTED,
        /** No game to project from: a rookie before his first snap. Or a kicker who is not his team's. */
        NO_PROJECTION,
        /** A kicker or a defense before their projections have been made, or a position nobody projects. */
        NOT_MODELED
    }

    /**
     * One player, or one defense.
     *
     * @param id           ours, or {@link TeamDefense#candidate}
     * @param teamId       the NFL team his games are read from; null when he has none
     * @param usual        points in an ordinary game of his: his usual line scored, or for a kicker or a defense, whose
     *                     line is another one every week, the average week. After the season, what he made a game. Null
     *                     unless {@code PROJECTED}
     * @param perGame      what {@code usual} is made of; null for a kicker or a defense, and after the season
     * @param weekly       expected points by week, unrounded, from the week being played on
     * @param points       the mean over the weeks that are left, or the whole season's when none are. Unrounded
     * @param rank         his place by {@code points} among everybody at his position in the NFL; null with none
     * @param availability what is known about the week being played
     * @param line         his line on this week's board; null when he has none
     */
    public record Outlook(long id, String name, String position, Integer teamId, String team, Status status,
            Double usual, ExplainedScore perGame, Map<Integer, Double> weekly, double points, Integer rank,
            AvailabilityStatus availability, Line line) {

        public double week(int week) {
            return weekly.getOrDefault(week, 0.0);
        }

        Outlook ranked(int rank) {
            return new Outlook(id, name, position, teamId, team, status, usual, perGame, weekly, points, rank,
                    availability, line);
        }
    }

    /** @param notProjected K and DST, while nobody at that position has a number */
    public record Projection(Map<Long, Outlook> players, Set<String> notProjected) {}

    private record Person(String name, String position, Integer teamId) {

        /** A published roster is newer than the player master. */
        Person on(Integer rosterTeam) {
            return rosterTeam == null ? this : new Person(name, position, rosterTeam);
        }
    }

    private static final String SCHEDULE = """
            SELECT week, home_team_id, away_team_id FROM games
             WHERE season = ? AND season_type = 'REG' AND delisted_at IS NULL AND week BETWEEN ? AND ?
            """;

    private final JdbcTemplate jdbc;
    private final JdbcProjectionInputs inputs;
    private final ProjectionProvider provider;
    private final AvailabilityService availability;
    private final StartingQuarterbacks quarterbacks;
    private final StreamerQueryRepository streamers;
    private final StreamerResults results;
    private final Clock clock;

    public RestOfSeason(JdbcTemplate jdbc, JdbcProjectionInputs inputs, ProjectionProvider provider,
            AvailabilityService availability, StartingQuarterbacks quarterbacks, StreamerQueryRepository streamers,
            StreamerResults results, Clock clock) {
        this.jdbc = jdbc;
        this.inputs = inputs;
        this.provider = provider;
        this.availability = availability;
        this.quarterbacks = quarterbacks;
        this.streamers = streamers;
        this.results = results;
        this.clock = clock;
    }

    /**
     * Everybody on an NFL roster, and everybody the league has whether or not he is on one.
     *
     * @param rostered the league's own players and defenses
     * @param board    this week's board under the same rules. Empty when Rankings has none yet, and then this week is
     *                 his usual line too
     */
    public Projection project(int season, LeagueWeeks weeks, Collection<Long> rostered, ResolvedRuleset rules,
            LeagueStreamerRules kdst, List<Line> board) {
        SeasonWeek now = new SeasonWeek(season, weeks.week());
        Map<Integer, Set<Integer>> playing = schedule(season, now.week(), weeks.last());
        Map<Long, RosterEntry> roster = availability.roster(now);
        Map<Long, Availability> known = availability.forWeek(now, roster);
        Lines lines = streamers.lines(season, now.week(), weeks.last(), StreamerModel.CURRENT);
        Map<Long, Line> onBoard = board.stream().collect(Collectors.toMap(Line::playerId, Function.identity()));

        Set<Long> ids = new HashSet<>(rostered);
        ids.addAll(onBoard.keySet());
        ids.addAll(lines.kickers().keySet());
        lines.defenses().keySet().forEach(team -> ids.add(TeamDefense.candidate(team)));
        roster.values().stream().filter(entry -> ScoringPosition.ALL.contains(entry.position())
                && AvailabilityRules.PROJECTED_ROSTER_STATUSES.contains(entry.status())).forEach(entry -> ids.add(entry.playerId()));
        Map<Integer, String> teams = teams();
        Map<Long, Person> people = people(ids);
        Map<Long, StatLine> usual = usual(now, people, onBoard);
        Set<Long> backups = weeks.last() > now.week()
                ? quarterbacks.notStartingAfter(now, roster, known, IngestProperties.today(clock)) : Set.of();

        Set<String> notProjected = new HashSet<>();
        if (lines.kickers().isEmpty()) {
            notProjected.add("K");
        }
        if (lines.defenses().isEmpty()) {
            notProjected.add(TeamDefense.POSITION);
        }

        List<Outlook> players = new ArrayList<>();
        for (long id : ids) {
            Integer defense = TeamDefense.playerId(id) == null ? Integer.valueOf((int) -id) : null;
            if (defense != null) {
                Map<Integer, Double> weekly = weekly(lines.defenses().get(defense), week -> StreamerModel
                        .load(week.provider()).scoreDefense(kdst.defenses(), week.line()).total());
                players.add(streamer(id, new Person(TeamDefense.name(teams.get(defense)), TeamDefense.POSITION, defense),
                        teams, weekly, notProjected, weeks, AvailabilityStatus.AVAILABLE));
                continue;
            }
            Availability status = known.getOrDefault(id, Availability.unknown(now));
            Person person = people.get(id).on(status.teamId());
            if ("K".equals(person.position())) {
                Map<Integer, Double> weekly = weekly(lines.kickers().get(id),
                        week -> kdst.kickers().kicker(week.line()).total());
                players.add(streamer(id, person, teams, weekly, notProjected, weeks, status.status()));
                continue;
            }
            StatLine line = usual.get(id);
            if (line == null) {
                players.add(new Outlook(id, person.name(), person.position(), person.teamId(), teams.get(person.teamId()),
                        ScoringPosition.ALL.contains(person.position()) ? Status.NO_PROJECTION : Status.NOT_MODELED,
                        null, null, Map.of(), 0, null, status.status(), onBoard.get(id)));
                continue;
            }
            ExplainedScore perGame = ExplainedScore.of(line, rules);
            Line his = onBoard.get(id);
            Map<Integer, Double> weekly = new LinkedHashMap<>();
            for (int week = now.week(); week <= weeks.last(); week++) {
                if (week == now.week() && !onBoard.isEmpty()) {
                    weekly.put(week, his != null && his.ranked() ? his.points() : 0.0);
                    continue;
                }
                boolean plays = plays(week, now.week(), person.teamId(), status.status(), playing)
                        && !(week > now.week() && backups.contains(id));
                weekly.put(week, plays ? perGame.total() : 0.0);
            }
            players.add(new Outlook(id, person.name(), person.position(), person.teamId(), teams.get(person.teamId()),
                    Status.PROJECTED, perGame.total(), perGame, weekly, mean(weekly, weeks.left()), null,
                    status.status(), his));
        }
        return new Projection(ranked(players), notProjected);
    }

    /** What everybody scored in a season that is over: Rankings' own totals, and the same for kickers and defenses. */
    public Projection scored(int season, Collection<Long> rostered, LeagueStreamerRules kdst, List<SeasonLine> board) {
        Map<Integer, String> teams = teams();
        Map<String, Integer> teamIds = new HashMap<>();
        teams.forEach((id, abbr) -> teamIds.put(abbr, id));
        Map<Long, Outlook> players = new HashMap<>();
        for (SeasonLine line : board) {
            players.put(line.playerId(), over(line.playerId(), line.name(), line.position(), teamIds.get(line.team()), line.team(),
                    line.perGame(), line.points()).ranked(line.positionRank()));
        }
        StreamerResults.Results kicking = results.of(season, 1, 18);
        List<Outlook> streamers = new ArrayList<>();
        Map<Long, Person> kickers = people(kicking.kickers().keySet());
        kicking.kickers().forEach((id, his) -> {
            Person kicker = kickers.get(id);
            if ("K".equals(kicker.position())) {
                double points = total(his, line -> kdst.kickers().kicker(line).total());
                streamers.add(over(id, kicker.name(), "K", kicker.teamId(), teams.get(kicker.teamId()),
                        points / his.size(), points));
            }
        });
        kicking.defenses().forEach((team, its) -> {
            double points = total(its, line -> kdst.defenses().defense(line).total());
            streamers.add(over(TeamDefense.candidate(team), TeamDefense.name(teams.get(team)), TeamDefense.POSITION, team,
                    teams.get(team), points / its.size(), points));
        });
        players.putAll(ranked(streamers));
        Set<Long> without = rostered.stream().filter(id -> !players.containsKey(id)).collect(Collectors.toSet());
        Map<Long, Person> people = people(without);
        people.forEach((id, person) -> players.put(id, new Outlook(id, person.name(), person.position(), person.teamId(),
                teams.get(person.teamId()), Status.NO_PROJECTION, null, null, Map.of(), 0, null,
                AvailabilityStatus.UNKNOWN, null)));
        Set<String> notProjected = new HashSet<>();
        if (streamers.isEmpty()) {
            notProjected.addAll(List.of("K", TeamDefense.POSITION));
        }
        return new Projection(players, notProjected);
    }

    private static Outlook over(long id, String name, String position, Integer teamId, String team, double perGame,
            double points) {
        return new Outlook(id, name, position, teamId, team, Status.PROJECTED, perGame, null,
                Map.of(LeagueWeeks.WHOLE_SEASON, points), points, null, AvailabilityStatus.UNKNOWN, null);
    }

    /** In week order, so a total does not depend on how the rows came. */
    private static double total(List<Result> games, ToDoubleFunction<double[]> score) {
        return games.stream().mapToDouble(game -> score.applyAsDouble(game.line())).reduce(0, Double::sum);
    }

    /** With his place at his position. One with no points has none. */
    private static Map<Long, Outlook> ranked(List<Outlook> players) {
        Map<Long, Outlook> ranked = new HashMap<>();
        players.forEach(player -> ranked.put(player.id(), player));
        Map<String, Integer> places = new HashMap<>();
        players.stream().filter(player -> player.points() > 0)
                .sorted(Comparator.comparingDouble(Outlook::points).reversed().thenComparingLong(Outlook::id))
                .forEach(player -> ranked.put(player.id(),
                        player.ranked(places.merge(player.position(), 1, Integer::sum))));
        return ranked;
    }

    private static Outlook streamer(long id, Person who, Map<Integer, String> teams, Map<Integer, Double> weekly,
            Set<String> notProjected, LeagueWeeks weeks, AvailabilityStatus status) {
        if (weekly == null) {
            return new Outlook(id, who.name(), who.position(), who.teamId(), teams.get(who.teamId()),
                    notProjected.contains(who.position()) ? Status.NOT_MODELED : Status.NO_PROJECTION,
                    null, null, Map.of(), 0, null, status, null);
        }
        double usual = weekly.values().stream().mapToDouble(Double::doubleValue).average().orElse(0);
        return new Outlook(id, who.name(), who.position(), who.teamId(), teams.get(who.teamId()), Status.PROJECTED, usual,
                null, weekly, mean(weekly, weeks.left()), null, status, null);
    }

    private static Map<Integer, Double> weekly(List<WeekLine> lines, ToDoubleFunction<WeekLine> score) {
        if (lines == null) {
            return null;
        }
        Map<Integer, Double> weekly = new HashMap<>();
        lines.forEach(line -> weekly.put(line.week(), score.applyAsDouble(line)));
        return weekly;
    }

    private static double mean(Map<Integer, Double> weekly, List<Integer> weeks) {
        return weeks.stream().mapToDouble(week -> weekly.getOrDefault(week, 0.0)).average().orElse(0);
    }

    /** Everybody's usual line: the stored one, or for a man who has none, the one it would have been. */
    private Map<Long, StatLine> usual(SeasonWeek now, Map<Long, Person> people, Map<Long, Line> onBoard) {
        Map<Long, StatLine> usual = new HashMap<>();
        onBoard.forEach((id, line) -> usual.put(id, line.usual()));
        List<Long> others = people.entrySet().stream()
                .filter(person -> ScoringPosition.ALL.contains(person.getValue().position()))
                .map(Map.Entry::getKey).filter(id -> !onBoard.containsKey(id)).toList();
        Map<Long, PlayerHistory> histories;
        try {
            histories = inputs.histories(now, others);
        } catch (CorruptHistoryException fault) {
            // One bad row may not take the page down. The job fails on it once a day, by name.
            log.warn("league pages: nobody without a stored line has a projection: {}", fault.getMessage());
            return usual;
        }
        histories.forEach((id, history) -> provider.project(history)
                .ifPresent(line -> usual.put(id, line.line(people.get(id).position()))));
        return usual;
    }

    /** Whether he is expected to play {@code week}: a game, a roster spot, and not Out for it. */
    static boolean plays(int week, int thisWeek, Integer team, AvailabilityStatus status,
            Map<Integer, Set<Integer>> playing) {
        if (team == null || !playing.getOrDefault(week, Set.of()).contains(team)) {
            return false; // no team, or his team's bye
        }
        if (status == AvailabilityStatus.RESERVE || status == AvailabilityStatus.NOT_ON_ROSTER) {
            return false;
        }
        return !(status == AvailabilityStatus.OUT && week == thisWeek);
    }

    /** Week to the teams with a game that week; a team absent from a week is on its bye. */
    private Map<Integer, Set<Integer>> schedule(int season, int from, int to) {
        Map<Integer, Set<Integer>> playing = new HashMap<>();
        jdbc.query(SCHEDULE, rs -> {
            Set<Integer> teams = playing.computeIfAbsent(rs.getInt("week"), w -> new HashSet<>());
            teams.add(rs.getInt("home_team_id"));
            teams.add(rs.getInt("away_team_id"));
        }, season, from, to);
        return playing;
    }

    private Map<Integer, String> teams() {
        Map<Integer, String> teams = new HashMap<>();
        jdbc.query("SELECT id, abbr FROM teams", rs -> {
            teams.put(rs.getInt("id"), rs.getString("abbr"));
        });
        return teams;
    }

    private Map<Long, Person> people(Collection<Long> ids) {
        Map<Long, Person> people = new HashMap<>();
        Long[] players = ids.stream().filter(id -> TeamDefense.playerId(id) != null).toArray(Long[]::new);
        if (players.length > 0) {
            jdbc.query("SELECT id, full_name, position, team_id FROM players WHERE id = ANY (?)",
                    ps -> ps.setArray(1, ps.getConnection().createArrayOf("bigint", players)),
                    rs -> {
                        people.put(rs.getLong("id"), new Person(rs.getString("full_name"), rs.getString("position"),
                                rs.getObject("team_id", Integer.class)));
                    });
        }
        return people;
    }
}
