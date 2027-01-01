package com.fantasykai.projections;

import com.fantasykai.signals.WeekSignals;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Predicate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Whether a team's regular quarterback is healthy again while the depth chart still has somebody else first.
 * Sleeper moves a starter down its chart, or off it, once he is ruled out, and nobody has measured how soon it
 * moves him back. {@link StartingQuarterbacks} ranks them both until it does, if he has no game status.
 *
 * <p>The backtest asks {@link #healthyAgain} too, so who it counts is who the site ranks. Why the rule is this
 * one, and how often it was right from 2015 to 2025, is in {@code docs/perf/week-signals.md}.
 */
@Component
public class RegularQuarterbacks {

    /**
     * One of a team's last games.
     *
     * @param threwMost  its quarterback with the most passes; null where nobody knows
     * @param missedHurt its quarterbacks who were hurt and did not play. Only this season's games say
     */
    public record PastGame<T>(T threwMost, Set<T> missedHurt) {}

    private record TeamWeek(int team, int week) {}

    private record Read(Instant at, Map<Integer, List<PastGame<Long>>> games) {}

    private static final String MISSED = """
            SELECT r.team_id, r.week, r.player_id, r.status, i.report_status
              FROM roster_week r
              JOIN players p ON p.id = r.player_id AND p.position = 'QB'
              JOIN games g ON g.season = r.season AND g.week = r.week AND g.season_type = 'REG'
                          AND g.delisted_at IS NULL AND r.team_id IN (g.home_team_id, g.away_team_id)
              LEFT JOIN injury_report i ON i.season = r.season AND i.week = r.week AND i.player_id = r.player_id
             WHERE r.season = ? AND r.week < ?
               AND NOT EXISTS (SELECT 1 FROM player_game_stats s
                                WHERE s.player_id = r.player_id AND s.game_id = g.id)
               AND NOT EXISTS (SELECT 1 FROM player_game_appearances a
                                WHERE a.player_id = r.player_id AND a.game_id = g.id)
            """;

    /** A team's last eight games are never older than last season. */
    private static final String THREW_MOST = """
            WITH recent AS (
                SELECT t.id AS team_id, g.id AS game_id, g.season, g.week,
                       row_number() OVER (PARTITION BY t.id ORDER BY g.season DESC, g.week DESC) AS age
                  FROM teams t
                  JOIN games g ON t.id IN (g.home_team_id, g.away_team_id)
                 WHERE g.season_type = 'REG' AND g.delisted_at IS NULL
                   AND g.season >= ? AND (g.season, g.week) < (?, ?))
            SELECT DISTINCT ON (r.team_id, r.age) r.team_id, r.season, r.week, s.player_id
              FROM recent r
              LEFT JOIN (player_game_stats s JOIN players p ON p.id = s.player_id AND p.position = 'QB')
                     ON s.game_id = r.game_id AND s.team_id = r.team_id AND s.pass_att > 0
             WHERE r.age <= ?
             ORDER BY r.team_id, r.age, s.pass_att DESC, s.player_id
            """;

    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final Duration ttl;
    /** One entry a week that has rosters, which is at most 18 a season. */
    private final Map<SeasonWeek, Read> reads = new ConcurrentHashMap<>();

    public RegularQuarterbacks(JdbcTemplate jdbc, Clock clock,
            @Value("${fantasykai.projections.target-cache-seconds}") long ttlSeconds) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.ttl = Duration.ofSeconds(ttlSeconds);
    }

    /**
     * The team's regular quarterback, if he is healthy again and {@code first} has his place on the chart.
     *
     * <p>He threw the most in the most of the team's last games, by the count that {@link WeekSignals#regularQuarterback}
     * makes for a week signal, but leaving out the games either of the two missed hurt. And it has to have been an
     * injury: he missed one of those games hurt, and he was not healthy for the last one and left out of it. A
     * starter who was benched is nobody's regular quarterback, however many he started. If two men fit, it is the
     * one who has thrown the most in a newer game.
     *
     * @param behind      whether a quarterback is on the team with no game status
     *                    ({@link AvailabilityRules#noGameStatus}), and not {@code first}
     * @param newestFirst the team's last {@link WeekSignals#REGULAR_FROM_GAMES}
     */
    public static <T> Optional<T> healthyAgain(Predicate<T> behind, T first, List<PastGame<T>> newestFirst) {
        List<PastGame<T>> known = newestFirst.stream().filter(game -> game.threwMost() != null).toList();
        return known.stream().map(PastGame::threwMost).distinct().filter(behind)
                .filter(him -> known.stream().anyMatch(game -> game.missedHurt().contains(him)))
                .filter(him -> notBenched(him, known))
                .filter(him -> regular(him, first, newestFirst))
                .findFirst();
    }

    /**
     * The team's regular quarterback, if he is behind {@code first} on the chart because he is hurt, or was. The same as
     * {@link #healthyAgain}, but one who is hurt now need not have missed a game yet.
     *
     * @param behind whether a quarterback is on the team, not {@code first}, and not away for weeks
     * @param hurt   whether he is not expected to play this week
     */
    static <T> Optional<T> returning(Predicate<T> behind, Predicate<T> hurt, T first, List<PastGame<T>> newestFirst) {
        List<PastGame<T>> known = newestFirst.stream().filter(game -> game.threwMost() != null).toList();
        return known.stream().map(PastGame::threwMost).distinct().filter(behind)
                .filter(him -> hurt.test(him) || known.stream().anyMatch(game -> game.missedHurt().contains(him)))
                .filter(him -> notBenched(him, known))
                .filter(him -> regular(him, first, newestFirst))
                .findFirst();
    }

    /** He threw the most in the last game, or missed it hurt. Healthy and left out of it, he has lost his place. */
    private static <T> boolean notBenched(T him, List<PastGame<T>> known) {
        return known.getFirst().missedHurt().contains(him) || him.equals(known.getFirst().threwMost());
    }

    private static <T> boolean regular(T him, T first, List<PastGame<T>> newestFirst) {
        return WeekSignals.regularQuarterback(newestFirst.stream()
                .map(game -> game.missedHurt().contains(him) || game.missedHurt().contains(first) ? null
                        : game.threwMost())
                .toList()).filter(him::equals).isPresent();
    }

    /**
     * {@link #read}, up to {@code target-cache-seconds} old. What is over changes once a day, and reading it means
     * going through every stat row, which has no index by game ({@link CurrentTargetWeek}).
     */
    Map<Integer, List<PastGame<Long>>> lastGames(SeasonWeek week) {
        Instant now = clock.instant();
        Read read = reads.get(week);
        if (read == null || Duration.between(read.at(), now).abs().compareTo(ttl) >= 0) {
            read = new Read(now, read(week));
            reads.put(week, read);
        }
        return read.games();
    }

    /** By team: its last {@link WeekSignals#REGULAR_FROM_GAMES} regular-season games before {@code week}, newest first. */
    public Map<Integer, List<PastGame<Long>>> read(SeasonWeek week) {
        Map<TeamWeek, Set<Long>> missed = new HashMap<>();
        jdbc.query(MISSED, rs -> {
            if (WeekSignals.hurt(AvailabilityRules.classify(rs.getString("status"), rs.getString("report_status")))) {
                missed.computeIfAbsent(new TeamWeek(rs.getInt("team_id"), rs.getInt("week")), game -> new HashSet<>())
                        .add(rs.getLong("player_id"));
            }
        }, week.season(), week.week());
        Map<Integer, List<PastGame<Long>>> games = new HashMap<>();
        jdbc.query(THREW_MOST, rs -> {
            int team = rs.getInt("team_id");
            Set<Long> hurt = rs.getInt("season") == week.season()
                    ? missed.getOrDefault(new TeamWeek(team, rs.getInt("week")), Set.of()) : Set.of();
            games.computeIfAbsent(team, t -> new ArrayList<>())
                    .add(new PastGame<>(rs.getObject("player_id", Long.class), hurt));
        }, week.season() - 1, week.season(), week.week(), WeekSignals.REGULAR_FROM_GAMES);
        return games;
    }
}
