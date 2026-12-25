package com.fantasykai.signals;

import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.injuries.Practice;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.TargetWeek;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.query.GameRow;
import com.fantasykai.query.GameRow.Forecast;
import com.fantasykai.query.GameRow.Roof;
import com.fantasykai.query.StatColumns;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.ScoringProfiles;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.signals.SignalInputs.Back;
import com.fantasykai.signals.SignalInputs.Line;
import com.fantasykai.signals.SignalInputs.Teammate;
import com.fantasykai.signals.SignalInputs.Weather;
import com.fantasykai.signals.SignalRates.Effects;
import com.fantasykai.signals.WeekSignal.Skipped;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.OptionalDouble;
import java.util.Set;
import java.util.function.BinaryOperator;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Works out what moves each projected player off his usual stat line this week, for the games that have not
 * kicked off. The last step of every pull ({@code ingest.DailyPull}), in one transaction and only from what is
 * stored, so running it again changes nothing.
 *
 * <p>Each signal means what it meant to the backtest that fitted it (docs/perf/week-signals.md), and
 * {@link WeekSignals} is the part they share:
 * <ul>
 *   <li>{@link WeekSignal#LINE}: his team's points by the line, against the same in his own recent games.</li>
 *   <li>{@link WeekSignal#WEATHER}: the forecast for the game, where it can reach the field.</li>
 *   <li>{@link WeekSignal#BACK}: his team last played without him, he was listed as hurt for it, and he is not
 *       out of this one too.</li>
 *   <li>{@link WeekSignal#TEAMMATE}: the injury calls have the man ahead of him out, or else his team's
 *       regular quarterback, if he is still on it. A quarterback under {@link InjuryRates#minUsual} has no call,
 *       so he is missed: 6 of the 387 times a team was without its regular quarterback from 2015 to 2025.</li>
 * </ul>
 *
 * <p>What it cannot work out it skips and says why ({@link Skipped}). That is never an error.
 */
@Component
public class WeekSignalJob {

    /** Its {@code ingest_runs.source}. */
    public static final String SOURCE = "fantasykai.week-signals";

    /** The effects were fitted, and the smallest one worth keeping is set, in Half PPR. */
    private static final String COUNTED_IN = "Half PPR";

    /** Two runs against one database take turns, as {@code ProjectionJob}'s do. */
    private static final long ADVISORY_LOCK = 0x5349474e4b4149L; // "SIGNKAI"

    private static final Logger log = LoggerFactory.getLogger(WeekSignalJob.class);

    /**
     * @param week      null when no regular-season week is left
     * @param projected everyone with a projection for a game that has not kicked off
     */
    public record Run(int season, Integer week, int projected, int written, int locked) {}

    /** @param usual what his projected line scores in Half PPR */
    private record Projected(long id, int teamId, String team, String position, int games, double usual,
            GameRow game) {}

    /** @param teamPoints what the line gave his team; null without one */
    private record Played(long gameId, Double teamPoints) {}

    /** @param complete everything that could say he missed it, and how he was listed, is stored */
    private record LastGame(long gameId, int week, boolean complete) {}

    /**
     * A player who is known not to be playing this week.
     *
     * @param practiced what he did in practice is on the week's report
     */
    private record Out(Teammate player, int teamId, double usual, boolean practiced) {

        /**
         * Which of two the man behind them gets his number from. {@code InjuryCallJob} picks the same way
         * (docs/perf/injury-odds.md, "One number behind two hurt men"), but it also counts men who may play.
         */
        static final Comparator<Out> COUNTS_FIRST = Comparator.comparing(Out::practiced)
                .thenComparing(Out::usual).reversed().thenComparing(out -> out.player().playerId());
    }

    /** A multiplier and what it was made from, or why there is none. */
    private record Found(Double multiplier, Skipped skipped, SignalInputs inputs) {

        static Found of(double multiplier, SignalInputs inputs) {
            return new Found(multiplier, null, inputs);
        }

        static Found skipped(Skipped why) {
            return new Found(null, why, null);
        }
    }

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final TargetWeekResolver resolver;
    private final GameQueryRepository schedule;
    private final AvailabilityService availability;
    private final ScoringProfiles profiles;
    private final ProjectionProperties projections;
    private final WeekSignalRepository repository;
    private final SignalRates rates;
    private final InjuryRates injuryRates;
    private final Clock clock;

    WeekSignalJob(JdbcTemplate jdbc, TransactionTemplate transaction, TargetWeekResolver resolver,
            GameQueryRepository schedule, AvailabilityService availability, ScoringProfiles profiles,
            ProjectionProperties projections, WeekSignalRepository repository, SignalRates rates,
            InjuryRates injuryRates, Clock clock) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.resolver = resolver;
        this.schedule = schedule;
        this.availability = availability;
        this.profiles = profiles;
        this.projections = projections;
        this.repository = repository;
        this.rates = rates;
        this.injuryRates = injuryRates;
        this.clock = clock;
    }

    public Run run(int season) {
        Instant now = clock.instant();
        Run run = transaction.execute(status -> runLocked(season, now));
        log.info("week signals {}: week {}, {} projected, {} signals written, {} locked at kickoff", rates.id(),
                run.week(), run.projected(), run.written(), run.locked());
        return run;
    }

    private Run runLocked(int season, Instant now) {
        jdbc.query("SELECT pg_advisory_xact_lock(?)", rs -> {}, ADVISORY_LOCK);
        repository.withdrawDelisted();
        int locked = repository.lockKickedOff(now);
        SeasonWeek week = resolver.resolve(season, now).map(TargetWeek::week).orElse(null);
        if (week == null) {
            return new Run(season, null, 0, 0, locked);
        }
        Week data = read(week, now);
        Set<Long> alreadyLocked = repository.locked(week, projections.provider());
        List<PlayerSignal> signals = data.projected.values().stream()
                .filter(player -> !alreadyLocked.contains(player.id()))
                .flatMap(player -> signals(data, player).stream())
                .toList();
        repository.replaceOpen(week, projections.provider(), rates.id(), signals, now);
        return new Run(season, week.week(), data.projected.size(), signals.size(), locked);
    }

    // ---- one player ------------------------------------------------------------------

    /** The ones worth keeping, and the ones that could not be worked out. */
    private List<PlayerSignal> signals(Week data, Projected player) {
        if (player.games() < WeekSignals.MIN_GAMES) {
            return List.of();
        }
        Effects effects = rates.of(player.position());
        Map<WeekSignal, Found> found = new EnumMap<>(WeekSignal.class);
        for (WeekSignal signal : WeekSignal.values()) {
            Found one = switch (signal) {
                case LINE -> line(data, player, effects);
                case WEATHER -> weather(player.game(), effects);
                case BACK -> back(data, player, effects);
                case TEAMMATE -> teammate(data, player, effects);
            };
            if (one != null) {
                found.put(signal, one);
            }
        }
        Map<WeekSignal, Double> multipliers = new EnumMap<>(WeekSignal.class);
        found.forEach((signal, one) -> {
            if (one.multiplier() != null) {
                multipliers.put(signal, one.multiplier());
            }
        });
        Set<WeekSignal> kept = WeekSignals.kept(rates, player.usual(), multipliers).keySet();
        return found.entrySet().stream()
                .filter(one -> one.getValue().skipped() != null || kept.contains(one.getKey()))
                .map(one -> new PlayerSignal(player.id(), player.game().id(), one.getKey(),
                        one.getValue().multiplier(), one.getValue().skipped(), one.getValue().inputs()))
                .toList();
    }

    private static Found line(Week data, Projected player, Effects effects) {
        BigDecimal due = player.game().expected(player.team().equals(player.game().homeTeam()));
        OptionalDouble recent = WeekSignals.recentTeamPoints(
                data.played(player).stream().map(Played::teamPoints).toList());
        if (due == null || recent.isEmpty()) {
            return Found.skipped(Skipped.NO_LINE);
        }
        Line line = new Line(due.doubleValue(), recent.getAsDouble());
        return Found.of(WeekSignals.line(effects, line.teamPoints(), line.recentTeamPoints()), line);
    }

    private static Found weather(GameRow game, Effects effects) {
        if (game.overhead() == Roof.INDOORS) {
            return null;
        }
        if (game.overhead() != Roof.OUTDOORS && !game.abroad()) {
            return Found.skipped(Skipped.ROOF_UNKNOWN);
        }
        Forecast forecast = game.forecastThatCounts();
        if (forecast == null
                || forecast.temp() == null && forecast.wind() == null && forecast.rainChance() == null) {
            return Found.skipped(Skipped.NO_FORECAST);
        }
        return Found.of(WeekSignals.weather(effects, forecast.temp(), forecast.wind(), forecast.rainChance()),
                new Weather(forecast.temp(), forecast.wind(), forecast.rainChance(), forecast.issuedAt()));
    }

    /**
     * Null when his team has not played this season, he played in its last game, he sat it out healthy, or he
     * will not play in this one either.
     */
    private static Found back(Week data, Projected player, Effects effects) {
        LastGame last = data.lastGames.get(player.teamId());
        if (last == null || data.sitting.contains(player.id())
                || data.played(player).stream().anyMatch(game -> game.gameId() == last.gameId())) {
            return null;
        }
        if (!last.complete()) {
            return Found.skipped(Skipped.LAST_GAME_UNKNOWN);
        }
        AvailabilityStatus listed = data.listedForLast.getOrDefault(player.id(), AvailabilityStatus.UNKNOWN);
        return WeekSignals.hurt(listed) ? Found.of(WeekSignals.back(effects), new Back(last.week(), listed)) : null;
    }

    private Found teammate(Week data, Projected player, Effects effects) {
        if (!data.called) {
            return Found.skipped(Skipped.INJURIES_UNKNOWN);
        }
        Out ahead = data.ahead.get(player.id());
        if (ahead != null && InjuryOdds.NEXT_MAN_NUMBERED.contains(player.position())) {
            OptionalDouble more = InjuryOdds.nextManMultiplier(injuryRates, player.position(), player.usual(),
                    ahead.usual());
            if (more.isPresent() && more.getAsDouble() > 1) {
                return Found.of(more.getAsDouble(), ahead.player());
            }
        }
        Out quarterback = "QB".equals(player.position()) ? null
                : data.out.get(data.regularQuarterback.get(player.teamId()));
        // One who has left since is somebody else's.
        return quarterback == null || quarterback.teamId() != player.teamId() ? null
                : Found.of(WeekSignals.quarterbackOut(effects), quarterback.player());
    }

    // ---- everything one week needs ---------------------------------------------------

    private static final class Week {

        private final Map<Long, Projected> projected = new HashMap<>();
        /** Newest first. */
        private final Map<Long, List<Played>> played = new HashMap<>();
        /** By team: its last game this season. A team in its first has none. */
        private final Map<Integer, LastGame> lastGames = new HashMap<>();
        /** By player, only for a game his present team played with him on it. */
        private final Map<Long, AvailabilityStatus> listedForLast = new HashMap<>();
        /** Out of this week's game, on a reserve list or off the roster: whoever the board does not rank. */
        private final Set<Long> sitting = new HashSet<>();
        /** Whether anybody has been called hurt this week. A real week has dozens. */
        private boolean called;
        private final Map<Long, Out> out = new HashMap<>();
        /** By the man who gets his work. */
        private final Map<Long, Out> ahead = new HashMap<>();
        /** By team. */
        private final Map<Integer, Long> regularQuarterback = new HashMap<>();

        List<Played> played(Projected player) {
            return played.getOrDefault(player.id(), List.of());
        }
    }

    private Week read(SeasonWeek week, Instant now) {
        Week data = new Week();
        Map<Long, GameRow> open = schedule.week(week.season(), week.week()).stream()
                .filter(game -> game.kickoff() == null || game.kickoff().isAfter(now))
                .collect(Collectors.toMap(GameRow::id, game -> game));
        ResolvedRuleset halfPpr = profiles.preset(COUNTED_IN);
        jdbc.query("SELECT s.player_id, s.game_id, s.team_id, s.games_used, p.position, t.abbr AS team, "
                + StatColumns.SELECT_LIST + " FROM player_week_projection s JOIN players p ON p.id = s.player_id"
                + " JOIN teams t ON t.id = s.team_id WHERE s.season = ? AND s.week = ? AND s.provider = ?", rs -> {
                    GameRow game = open.get(rs.getLong("game_id"));
                    String position = rs.getString("position");
                    if (game != null && rates.positions().containsKey(position)) {
                        StatLine line = new StatLine(position, StatColumns.readValues(rs));
                        data.projected.put(rs.getLong("player_id"), new Projected(rs.getLong("player_id"),
                                rs.getInt("team_id"), rs.getString("team"), position, rs.getInt("games_used"),
                                ScoringEngine.score(line, halfPpr), game));
                    }
                }, week.season(), week.week(), projections.provider());
        if (!data.projected.isEmpty()) {
            Object[] players = data.projected.keySet().toArray();
            Object[] teams = data.projected.values().stream().map(Projected::teamId).distinct().toArray();
            availability.forWeek(week).forEach((player, known) -> {
                if (!known.ranked()) {
                    data.sitting.add(player);
                }
            });
            readPlayed(data, week, players, teams);
            readRegularQuarterbacks(data, week, teams);
            readCalls(data, week);
        }
        return data;
    }

    /**
     * Every game each of them has played, and his team's last one. A game with a stat row or an offensive snap
     * is one he played, as it is to the projection. Read by player, which is how both primary keys start.
     */
    private void readPlayed(Week data, SeasonWeek week, Object[] players, Object[] teams) {
        Set<Long> withStats = new HashSet<>();
        Set<Long> withSnaps = new HashSet<>();
        jdbc.query(con -> {
            var ps = con.prepareStatement("""
                    SELECT p.player_id, g.id, g.spread_line, g.total_line, p.team_id = g.home_team_id AS home,
                           p.stats, p.snaps
                      FROM (SELECT player_id, game_id, min(team_id) AS team_id, bool_or(stats) AS stats,
                                   bool_or(NOT stats) AS snaps
                              FROM (SELECT player_id, game_id, team_id, TRUE AS stats
                                      FROM player_game_stats WHERE player_id = ANY (?)
                                    UNION ALL
                                    SELECT player_id, game_id, team_id, FALSE
                                      FROM player_game_appearances WHERE player_id = ANY (?)) AS either
                             GROUP BY player_id, game_id) AS p
                      JOIN games g ON g.id = p.game_id
                     WHERE g.season_type = 'REG' AND (g.season, g.week) < (?, ?)
                     ORDER BY g.season DESC, g.week DESC
                    """);
            ps.setArray(1, con.createArrayOf("bigint", players));
            ps.setArray(2, con.createArrayOf("bigint", players));
            ps.setInt(3, week.season());
            ps.setInt(4, week.week());
            return ps;
        }, rs -> {
            long game = rs.getLong("id");
            BigDecimal teamPoints = GameRow.expected(rs.getBigDecimal("total_line"), rs.getBigDecimal("spread_line"),
                    rs.getBoolean("home"));
            data.played.computeIfAbsent(rs.getLong("player_id"), id -> new ArrayList<>())
                    .add(new Played(game, teamPoints == null ? null : teamPoints.doubleValue()));
            if (rs.getBoolean("stats")) {
                withStats.add(game);
            }
            if (rs.getBoolean("snaps")) {
                withSnaps.add(game);
            }
        });

        Set<Integer> reported = new HashSet<>(jdbc.queryForList(
                "SELECT DISTINCT week FROM injury_report WHERE season = ? AND week < ?", Integer.class,
                week.season(), week.week()));
        Map<Integer, LastGame> last = new HashMap<>();
        jdbc.query(con -> {
            var ps = con.prepareStatement("""
                    SELECT DISTINCT ON (t.team_id) t.team_id, g.id, g.week
                      FROM unnest(?) AS t (team_id)
                      JOIN games g ON t.team_id IN (g.home_team_id, g.away_team_id)
                     WHERE g.season = ? AND g.week < ? AND g.season_type = 'REG' AND g.delisted_at IS NULL
                     ORDER BY t.team_id, g.week DESC
                    """);
            ps.setArray(1, con.createArrayOf("int", teams));
            ps.setInt(2, week.season());
            ps.setInt(3, week.week());
            return ps;
        }, rs -> {
            long game = rs.getLong("id");
            last.put(rs.getInt("team_id"), new LastGame(game, rs.getInt("week"),
                    withStats.contains(game) && withSnaps.contains(game) && reported.contains(rs.getInt("week"))));
        });

        Set<Integer> rostered = new HashSet<>();
        jdbc.query(con -> {
            var ps = con.prepareStatement("""
                    SELECT r.team_id, r.player_id, r.status, i.report_status
                      FROM unnest(?, ?) AS t (team_id, week)
                      JOIN roster_week r ON r.season = ? AND r.week = t.week AND r.team_id = t.team_id
                      LEFT JOIN injury_report i ON i.season = r.season AND i.week = r.week AND i.player_id = r.player_id
                    """);
            ps.setArray(1, con.createArrayOf("int", last.keySet().toArray()));
            ps.setArray(2, con.createArrayOf("int", last.values().stream().map(LastGame::week).toArray()));
            ps.setInt(3, week.season());
            return ps;
        }, rs -> {
            int team = rs.getInt("team_id");
            rostered.add(team);
            Projected player = data.projected.get(rs.getLong("player_id"));
            if (player != null && player.teamId() == team) {
                data.listedForLast.put(player.id(),
                        AvailabilityRules.classify(rs.getString("status"), rs.getString("report_status")));
            }
        });
        last.forEach((team, game) -> data.lastGames.put(team,
                new LastGame(game.gameId(), game.week(), game.complete() && rostered.contains(team))));
    }

    /** Who threw the most in each of a team's last games says who its regular quarterback is. */
    private void readRegularQuarterbacks(Week data, SeasonWeek week, Object[] teams) {
        Map<Integer, Long[]> threwMost = new HashMap<>();
        jdbc.query(con -> {
            var ps = con.prepareStatement("""
                    WITH recent AS (
                        SELECT t.team_id, g.id AS game_id,
                               row_number() OVER (PARTITION BY t.team_id ORDER BY g.season DESC, g.week DESC) AS age
                          FROM unnest(?) AS t (team_id)
                          JOIN games g ON t.team_id IN (g.home_team_id, g.away_team_id)
                         WHERE g.season_type = 'REG' AND g.delisted_at IS NULL AND (g.season, g.week) < (?, ?))
                    SELECT DISTINCT ON (r.team_id, r.age) r.team_id, r.age, s.player_id
                      FROM recent r
                      JOIN player_game_stats s ON s.game_id = r.game_id AND s.team_id = r.team_id AND s.pass_att > 0
                      JOIN players p ON p.id = s.player_id AND p.position = 'QB'
                     WHERE r.age <= ?
                     ORDER BY r.team_id, r.age, s.pass_att DESC, s.player_id
                    """);
            ps.setArray(1, con.createArrayOf("int", teams));
            ps.setInt(2, week.season());
            ps.setInt(3, week.week());
            ps.setInt(4, WeekSignals.REGULAR_FROM_GAMES);
            return ps;
        }, rs -> {
            threwMost.computeIfAbsent(rs.getInt("team_id"), team -> new Long[WeekSignals.REGULAR_FROM_GAMES])
                    [rs.getInt("age") - 1] = rs.getLong("player_id");
        });
        threwMost.forEach((team, newestFirst) -> WeekSignals.regularQuarterback(Arrays.asList(newestFirst))
                .ifPresent(quarterback -> data.regularQuarterback.put(team, quarterback)));
    }

    /** Who the injury calls have out, and who gets his work. */
    private void readCalls(Week data, SeasonWeek week) {
        jdbc.query("""
                SELECT c.player_id, p.full_name, c.reason, COALESCE(c.status, c.reason) AS listed, c.practice,
                       c.next_player_id
                  FROM player_week_call c
                  JOIN players p ON p.id = c.player_id
                 WHERE c.season = ? AND c.week = ?
                """, rs -> {
                    data.called = true;
                    Projected player = data.projected.get(rs.getLong("player_id"));
                    AvailabilityStatus status = out(InjuryOdds.Reason.valueOf(rs.getString("listed")));
                    if (player == null || status == null) {
                        return;
                    }
                    String practice = rs.getString("practice");
                    Out out = new Out(new Teammate(player.id(), rs.getString("full_name"), player.position(), status),
                            player.teamId(), player.usual(), practice != null);
                    data.out.put(player.id(), out);
                    Long next = rs.getObject("next_player_id", Long.class);
                    if (next != null && !InjuryOdds.onlyOnReserve(practice == null ? null : Practice.valueOf(practice),
                            InjuryOdds.Reason.valueOf(rs.getString("reason")))) {
                        data.ahead.merge(next, out, BinaryOperator.minBy(Out.COUNTS_FIRST));
                    }
                }, week.season(), week.week());
    }

    /** Null for one who may yet play. */
    private static AvailabilityStatus out(InjuryOdds.Reason listed) {
        return switch (listed) {
            case RESERVE -> AvailabilityStatus.RESERVE;
            case OUT -> AvailabilityStatus.OUT;
            case DOUBTFUL -> AvailabilityStatus.DOUBTFUL;
            case QUESTIONABLE, CLEARED, PRACTICE, NO_PRACTICE, LOW_USUAL -> null;
        };
    }
}
