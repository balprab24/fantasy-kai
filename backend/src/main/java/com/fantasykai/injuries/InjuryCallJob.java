package com.fantasykai.injuries;

import com.fantasykai.injuries.InjuryCallRepository.NextMan;
import com.fantasykai.injuries.InjuryCallRepository.PlayerCall;
import com.fantasykai.injuries.InjuryOdds.Call;
import com.fantasykai.injuries.InjuryOdds.Reason;
import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.AvailabilityService.RosterEntry;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.TargetWeek;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.query.StatColumns;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.ScoringProfiles;
import com.fantasykai.scoring.StatLine;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.OptionalDouble;
import java.util.Set;
import java.util.function.Predicate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Makes the call on every hurt player whose game has not kicked off: the odds he plays and who gets his
 * work. Runs after every pull that reads injuries or Sleeper ({@code ingest.DailyPull}), in one
 * transaction, and only from what is stored, so running it again changes nothing.
 *
 * <p><strong>Who gets one.</strong> A rostered QB, RB, WR or TE with {@link InjuryRates#minUsual} usual
 * points, the group the rates were counted on, who is
 * <ul>
 *   <li>on this week's injury report, or on a reserve list; or</li>
 *   <li>hurt according to Sleeper, while his team has not filed a report yet. He is
 *       {@link Reason#NO_PRACTICE}. Once it files one without him, he is healthy.</li>
 * </ul>
 *
 * <p><strong>Two feeds.</strong> The official report comes first. Sleeper can rule a player out on the
 * day of the game, when the report is final and Sleeper has the inactives. Before that day its "Out" can
 * still be about last week, so it is not used.
 *
 * <p>The playoffs get odds too. They have no rosters and no projections of their own, so both are week
 * 18's, and a player on this week's report is not still on the reserve list he was on then.
 */
@Component
public class InjuryCallJob {

    /** Its {@code ingest_runs.source}. */
    public static final String SOURCE = "fantasykai.injury-calls";

    /** The odds and the next man were both counted in Half PPR. */
    private static final String COUNTED_IN = "Half PPR";

    /** Usual points were counted from at least this many games. */
    private static final int MIN_GAMES = 3;

    private static final int LAST_REGULAR_WEEK = 18;

    /** Two runs against one database take turns, as {@code ProjectionJob}'s do. */
    private static final long ADVISORY_LOCK = 0x43414c4c4b4149L; // "CALLKAI"

    private static final Logger log = LoggerFactory.getLogger(InjuryCallJob.class);

    /**
     * @param week     null when no week is left to call
     * @param rostered everyone on a team still to play, hurt or not
     */
    public record Run(int season, Integer week, int rostered, int written, int locked) {}

    private record Game(long id, Instant kickoff) {}

    private record Report(AvailabilityStatus status, Practice last, String injury) {}

    private record SleeperDay(LocalDate seenOn, Integer order, String chart, String injury, String bodyPart) {}

    /** A player's projected line as it scores in Half PPR, and the games behind it. */
    private record Usual(double points, int games) {}

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final TargetWeekResolver resolver;
    private final GameQueryRepository schedule;
    private final AvailabilityService availability;
    private final ScoringProfiles profiles;
    private final ProjectionProperties projections;
    private final InjuryCallRepository repository;
    private final InjuryRates rates;
    private final Clock clock;

    InjuryCallJob(JdbcTemplate jdbc, TransactionTemplate transaction, TargetWeekResolver resolver,
            GameQueryRepository schedule, AvailabilityService availability, ScoringProfiles profiles,
            ProjectionProperties projections, InjuryCallRepository repository, InjuryRates rates, Clock clock) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.resolver = resolver;
        this.schedule = schedule;
        this.availability = availability;
        this.profiles = profiles;
        this.projections = projections;
        this.repository = repository;
        this.rates = rates;
        this.clock = clock;
    }

    public Run run(int season) {
        Instant now = clock.instant();
        Run run = transaction.execute(status -> runLocked(season, now));
        log.info("injury calls {}: week {}, {} rostered, {} calls written, {} locked at kickoff", rates.id(),
                run.week(), run.rostered(), run.written(), run.locked());
        return run;
    }

    private Run runLocked(int season, Instant now) {
        jdbc.query("SELECT pg_advisory_xact_lock(?)", rs -> {}, ADVISORY_LOCK);
        repository.withdrawDelisted();
        int locked = repository.lockKickedOff(now);
        Integer week = resolver.resolve(season, now).map(TargetWeek::week).map(SeasonWeek::week)
                .or(() -> schedule.playoffWeek(season, now)).orElse(null);
        if (week == null) {
            return new Run(season, null, 0, 0, locked);
        }

        Week data = read(season, week, now);
        Set<Long> alreadyLocked = repository.locked(season, week);
        List<PlayerCall> calls = data.roster.values().stream()
                .filter(player -> !alreadyLocked.contains(player.playerId()))
                .map(player -> call(data, player))
                .filter(Objects::nonNull)
                .sorted(Comparator.comparingLong(PlayerCall::playerId))
                .toList();
        repository.replaceOpen(season, week, rates.id(), calls, now);
        return new Run(season, week, data.roster.size(), calls.size(), locked);
    }

    // ---- one player ------------------------------------------------------------------

    /** Null when he is not hurt, or is nobody the rates speak for. */
    private PlayerCall call(Week data, RosterEntry player) {
        long id = player.playerId();
        Game game = data.openGames.get(player.teamId());
        Usual usual = data.usual.get(id);
        if (game == null || usual == null || usual.games() < MIN_GAMES || usual.points() < rates.minUsual()
                || !AvailabilityRules.PROJECTED_ROSTER_STATUSES.contains(player.status())) {
            return null;
        }
        Report report = data.reports.get(id);
        SleeperDay sleeper = data.sleeper.get(id);
        AvailabilityStatus status = data.status(player);
        boolean outToday = sleeper != null && game.kickoff() != null
                && sleeper.seenOn().equals(game.kickoff().atZone(IngestProperties.EASTERN).toLocalDate())
                && AvailabilityRules.ruledOut(sleeper.injury());
        if (status != AvailabilityStatus.RESERVE && outToday) {
            status = AvailabilityStatus.OUT;
        }

        Practice last = report == null ? null : report.last();
        String injury = report != null && report.injury() != null ? report.injury()
                : sleeper == null ? null : sleeper.bodyPart();
        if (report == null && status != AvailabilityStatus.RESERVE && status != AvailabilityStatus.OUT) {
            if (data.reported.contains(player.teamId()) || sleeper == null || sleeper.injury() == null) {
                return null;
            }
            if (AvailabilityRules.onReserve(sleeper.injury())) {
                status = AvailabilityStatus.RESERVE;
            }
        }
        BodyPart part = BodyPart.of(injury);
        Call call = InjuryOdds.call(rates, status, last, part, data.posted.contains(player.teamId()));
        return new PlayerCall(id, game.id(), player.teamId(), injury, part, last, call,
                InjuryOdds.playsMultiplier(rates, status), nextMan(data, player, usual));
    }

    /**
     * The healthy player behind him: the next one down their position's chart, and the one with more
     * usual points if two share a place. That is the man the fit was made on.
     *
     * <p>Sleeper moves a man down the chart, or off it, once he is ruled out: on 2026-12-24 Drake Maye was
     * New England's third quarterback, behind the one starting for him. His place no longer says what his
     * role was, so then it is the highest healthy player who is not ahead of him on both counts, the chart
     * and usual points. Only one quarterback plays, so there it is the highest.
     */
    private NextMan nextMan(Week data, RosterEntry starter, Usual starterUsual) {
        Integer his = data.order(starter);
        boolean ruledOut = !data.expectedToPlay(starter);
        if (his == null && !ruledOut) {
            return null;
        }
        Predicate<RosterEntry> behind = p -> his != null && data.order(p) > his
                || ruledOut && (p.position().equals("QB") || !(data.usualPoints(p.playerId()) > starterUsual.points()));
        return data.roster.values().stream()
                .filter(p -> p.teamId() == starter.teamId() && p.position().equals(starter.position()))
                .filter(p -> p.playerId() != starter.playerId() && data.order(p) != null)
                .filter(data::expectedToPlay)
                .filter(behind)
                .min(Comparator.<RosterEntry>comparingInt(data::order)
                        .thenComparing(Comparator.comparingDouble((RosterEntry p) -> data.usualPoints(p.playerId()))
                                .reversed())
                        .thenComparing(RosterEntry::playerId))
                .map(next -> {
                    Usual usual = data.usual.get(next.playerId());
                    OptionalDouble multiplier = usual == null || usual.games() < MIN_GAMES ? OptionalDouble.empty()
                            : InjuryOdds.nextManMultiplier(rates, next.position(), usual.points(), starterUsual.points());
                    return new NextMan(next.playerId(), data.hurt(next),
                            multiplier.isPresent() ? multiplier.getAsDouble() : null);
                })
                .orElse(null);
    }

    // ---- everything one week needs ---------------------------------------------------

    private static final class Week {

        private final int week;
        /** By team, both sides of every game that has not kicked off. */
        private final Map<Integer, Game> openGames = new HashMap<>();
        private final Map<Long, RosterEntry> roster = new HashMap<>();
        private final Map<Long, Report> reports = new HashMap<>();
        /** Teams with anybody on this week's report, and teams that gave anybody a game status. */
        private final Set<Integer> reported = new HashSet<>();
        private final Set<Integer> posted = new HashSet<>();
        /** Each team's newest day only, so nobody is read off a chart he has since left. */
        private final Map<Long, SleeperDay> sleeper = new HashMap<>();
        private final Map<Long, Usual> usual = new HashMap<>();

        private Week(int week) {
            this.week = week;
        }

        /** An older week's reserve list does not outrank this week's report: he has come off it. */
        AvailabilityStatus status(RosterEntry player) {
            Report report = reports.get(player.playerId());
            AvailabilityStatus roster = AvailabilityRules.classify(player.status(), null);
            boolean cameOff = roster == AvailabilityStatus.RESERVE && report != null && player.week() < week;
            return report != null && (cameOff || roster == AvailabilityStatus.AVAILABLE) ? report.status() : roster;
        }

        boolean expectedToPlay(RosterEntry player) {
            SleeperDay day = sleeper.get(player.playerId());
            return AvailabilityRules.expectedToPlay(status(player), day == null ? null : day.injury());
        }

        /** His place at his own position. Sleeper numbers receivers in one line: LWR1, RWR2, SWR3, LWR4. */
        Integer order(RosterEntry player) {
            SleeperDay day = sleeper.get(player.playerId());
            return day != null && day.chart() != null && switch (player.position()) {
                case "WR" -> day.chart().endsWith("WR");
                default -> day.chart().equals(player.position());
            } ? day.order() : null;
        }

        double usualPoints(long player) {
            Usual line = usual.get(player);
            return line == null ? Double.NEGATIVE_INFINITY : line.points();
        }

        /** Listed himself, and not since cleared or only resting. */
        boolean hurt(RosterEntry player) {
            Report report = reports.get(player.playerId());
            if (report == null) {
                SleeperDay day = sleeper.get(player.playerId());
                return !reported.contains(player.teamId()) && day != null && day.injury() != null;
            }
            boolean cleared = report.status() == AvailabilityStatus.AVAILABLE
                    && (posted.contains(player.teamId()) || report.last() == Practice.FULL);
            return !cleared && BodyPart.of(report.injury()) != BodyPart.REST;
        }
    }

    private Week read(int season, int week, Instant now) {
        Week data = new Week(week);
        jdbc.query("""
                SELECT id, home_team_id, away_team_id, kickoff_at FROM games
                 WHERE season = ? AND week = ? AND delisted_at IS NULL AND (kickoff_at IS NULL OR kickoff_at > ?)
                """, rs -> {
                    OffsetDateTime kickoff = rs.getObject("kickoff_at", OffsetDateTime.class);
                    Game game = new Game(rs.getLong("id"), kickoff == null ? null : kickoff.toInstant());
                    data.openGames.put(rs.getInt("home_team_id"), game);
                    data.openGames.put(rs.getInt("away_team_id"), game);
                }, season, week, now.atOffset(ZoneOffset.UTC));

        SeasonWeek regular = new SeasonWeek(season, Math.min(week, LAST_REGULAR_WEEK));
        availability.roster(regular).forEach((id, entry) -> {
            if (entry.position() != null && data.openGames.containsKey(entry.teamId())) {
                data.roster.put(id, entry);
            }
        });

        jdbc.query("""
                SELECT player_id, team_id, report_status, practice_status,
                       COALESCE(practice_injury, report_injury) AS injury
                  FROM injury_report WHERE season = ? AND week = ?
                """, rs -> {
                    String status = rs.getString("report_status");
                    data.reports.put(rs.getLong("player_id"), new Report(AvailabilityRules.classify("ACT", status),
                            Practice.of(rs.getString("practice_status")), rs.getString("injury")));
                    data.reported.add(rs.getInt("team_id"));
                    if (status != null && AvailabilityRules.knownReportStatus(status)) {
                        data.posted.add(rs.getInt("team_id"));
                    }
                }, season, week);

        readSleeper(data, IngestProperties.today(clock));

        ResolvedRuleset halfPpr = profiles.preset(COUNTED_IN);
        jdbc.query("SELECT s.player_id, p.position, s.games_used, " + StatColumns.SELECT_LIST
                + " FROM player_week_projection s JOIN players p ON p.id = s.player_id"
                + " WHERE s.season = ? AND s.week = ? AND s.provider = ?", rs -> {
                    StatLine line = new StatLine(rs.getString("position"), StatColumns.readValues(rs));
                    data.usual.put(rs.getLong("player_id"),
                            new Usual(ScoringEngine.score(line, halfPpr), rs.getInt("games_used")));
                }, regular.season(), regular.week(), projections.provider());
        return data;
    }

    /** Driven by the rostered players, so it reads player_day by its key however long that gets. */
    private void readSleeper(Week data, LocalDate today) {
        record Row(RosterEntry player, SleeperDay day) {}
        List<Row> rows = new ArrayList<>();
        jdbc.query(con -> {
            var ps = con.prepareStatement("""
                    SELECT d.player_id, d.seen_on, d.depth_chart_order, d.depth_chart_position,
                           d.injury_status, d.injury_body_part
                      FROM unnest(?) AS r (player_id)
                      JOIN player_day d ON d.player_id = r.player_id AND d.seen_on >= ?
                    """);
            ps.setArray(1, con.createArrayOf("bigint", data.roster.keySet().toArray()));
            ps.setObject(2, today.minusDays(7));
            return ps;
        }, rs -> {
            rows.add(new Row(data.roster.get(rs.getLong("player_id")),
                    new SleeperDay(rs.getObject("seen_on", LocalDate.class),
                            rs.getObject("depth_chart_order", Integer.class), rs.getString("depth_chart_position"),
                            rs.getString("injury_status"), rs.getString("injury_body_part"))));
        });
        Map<Integer, LocalDate> newest = new HashMap<>();
        rows.forEach(row -> newest.merge(row.player().teamId(), row.day().seenOn(),
                (a, b) -> a.isAfter(b) ? a : b));
        rows.stream().filter(row -> row.day().seenOn().equals(newest.get(row.player().teamId())))
                .forEach(row -> data.sleeper.put(row.player().playerId(), row.day()));
    }
}
