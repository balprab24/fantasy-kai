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
import java.math.BigDecimal;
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
import java.util.function.BinaryOperator;
import java.util.function.Predicate;
import java.util.stream.IntStream;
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
 *   <li>hurt according to Sleeper, and not on that report. His team has not filed one yet, or he was hurt
 *       since: on 2026-12-24 Sleeper had Jalen Coker in the afternoon and the noon file did not. He is
 *       {@link Reason#NO_PRACTICE} until the report has him or Sleeper has him healthy.</li>
 * </ul>
 * One with fewer usual points gets no odds. He is listed anyway, as {@link Reason#LOW_USUAL}, if
 * {@link #LISTED_FROM_PCT} percent of Sleeper's teams have him and it is more than a day off. One with
 * the points and fewer than {@link #MIN_GAMES} games is still not listed, and nor is one with no projection.
 *
 * <p><strong>Two feeds.</strong> The official report comes first. Sleeper can rule a player out on the
 * day of the game, when the report is final and Sleeper has the inactives. Before that day its "Out" can
 * still be about last week, so it is not used.
 *
 * <p>The playoffs get odds too. They have no rosters and no projections of their own, so both are week
 * 18's.
 */
@Component
public class InjuryCallJob {

    /** Its {@code ingest_runs.source}. */
    public static final String SOURCE = "fantasykai.injury-calls";

    /** The odds and the next man were both counted in Half PPR. */
    private static final String COUNTED_IN = "Half PPR";

    /** Usual points were counted from at least this many games. */
    private static final int MIN_GAMES = 3;

    /**
     * Where the next man gets a number as well as a name. Receivers and tight ends have a fit too, but their
     * usual points were the closer guess in 2026 (owner decision 2026-12-24, docs/perf/injury-odds.md).
     */
    private static final Set<String> NEXT_MAN_NUMBERED = Set.of("QB", "RB");

    /** Under the usual points the rates need, he is still listed at this percent of Sleeper's teams. */
    private static final BigDecimal LISTED_FROM_PCT = BigDecimal.valueOf(50);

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

    private record SleeperDay(LocalDate seenOn, Integer order, String chart, String injury, String bodyPart,
            BigDecimal rosteredPct) {}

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
        calls = oneNumberEach(data, calls);
        repository.replaceOpen(season, week, rates.id(), calls, now);
        return new Run(season, week, data.roster.size(), calls.size(), locked);
    }

    // ---- one player ------------------------------------------------------------------

    /** Null when he is not hurt, or is nobody the rates speak for and few teams have him. */
    private PlayerCall call(Week data, RosterEntry player) {
        long id = player.playerId();
        Game game = data.openGames.get(player.teamId());
        Usual usual = data.usual.get(id);
        boolean lowUsual = usual != null && usual.points() < rates.minUsual();
        if (game == null || usual == null || (lowUsual ? !data.widelyRostered.contains(id) : usual.games() < MIN_GAMES)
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
        if (report == null && status == AvailabilityStatus.AVAILABLE
                && (sleeper == null || sleeper.injury() == null)) {
            return null;
        }
        BodyPart part = BodyPart.of(injury);
        Call call = InjuryOdds.call(rates, status, last, part, data.posted.contains(player.teamId()));
        if (lowUsual) {
            if (status == AvailabilityStatus.AVAILABLE && (part == BodyPart.REST || part == BodyPart.NOT_INJURY)) {
                if (sleeper == null || sleeper.injury() == null) {
                    return null;
                }
                // A day off, and hurt since.
                injury = sleeper.bodyPart();
                part = BodyPart.of(injury);
            }
            return new PlayerCall(id, game.id(), player.teamId(), injury, part, last,
                    new Call(Reason.LOW_USUAL, null, 0), call.reason().status(), 1, null);
        }
        return new PlayerCall(id, game.id(), player.teamId(), injury, part, last, call, null,
                InjuryOdds.playsMultiplier(rates, status), nextMan(data, player, usual, onlyOnReserve(last, call)));
    }

    /**
     * The healthy player behind him: the best of the next string down their position's chart, by usual
     * points. That is the man the fit was made on. A string is three receivers, or one of anybody else, so
     * the man behind a receiver is not the one starting across from him.
     *
     * <p>Sleeper moves a man down the chart, or off it, once he is ruled out: on 2026-12-24 Drake Maye was
     * New England's third quarterback, behind the one starting for him. So he is put back where he was,
     * above the first man without more usual points. Only one quarterback plays, so he goes back on top.
     *
     * @param onlyOnReserve then he is named without a number: see {@link #onlyOnReserve}
     */
    private NextMan nextMan(Week data, RosterEntry starter, Usual starterUsual, boolean onlyOnReserve) {
        Integer his = data.order(starter);
        boolean ruledOut = !data.expectedToPlay(starter);
        if (his == null && !ruledOut) {
            return null;
        }
        String position = starter.position();
        Comparator<RosterEntry> mostUsual = Comparator
                .comparingDouble((RosterEntry p) -> -data.usualPoints(p.playerId())).thenComparing(RosterEntry::playerId);
        List<RosterEntry> chart = data.roster.values().stream()
                .filter(p -> p.teamId() == starter.teamId() && p.position().equals(position))
                .filter(p -> p.playerId() != starter.playerId() && data.order(p) != null)
                .sorted(Comparator.<RosterEntry>comparingInt(data::order).thenComparing(mostUsual))
                .toList();
        Predicate<RosterEntry> below = p -> his != null && data.order(p) > his
                || ruledOut && (position.equals("QB") || !(data.usualPoints(p.playerId()) > starterUsual.points()));
        int place = (int) chart.stream().takeWhile(below.negate()).count();
        int string = position.equals("WR") ? 3 : 1;
        // With him back in, everybody from his place on is one further down.
        return IntStream.range(place, chart.size()).boxed()
                .filter(i -> (i + 1) / string > place / string && data.expectedToPlay(chart.get(i)))
                .min(Comparator.<Integer>comparingInt(i -> (i + 1) / string).thenComparing(chart::get, mostUsual))
                .map(chart::get)
                .map(next -> {
                    Usual usual = data.usual.get(next.playerId());
                    OptionalDouble multiplier = onlyOnReserve || usual == null || usual.games() < MIN_GAMES
                            || !NEXT_MAN_NUMBERED.contains(position) ? OptionalDouble.empty()
                            : InjuryOdds.nextManMultiplier(rates, next.position(), usual.points(), starterUsual.points());
                    return new NextMan(next.playerId(), data.hurt(next),
                            multiplier.isPresent() ? multiplier.getAsDouble() : null);
                })
                .orElse(null);
    }

    /**
     * On a reserve list, with no practice of his on this week's report. The fit was never tested behind such a
     * man, so his backup gets no number (owner decision 2026-12-24, docs/perf/injury-odds.md, "Not tested: a
     * starter who is only on injured reserve"). One hurt too lately to be on the report is not among them: he
     * will be on it.
     */
    private static boolean onlyOnReserve(Practice last, Call call) {
        return last == null && call.reason() == Reason.RESERVE;
    }

    /**
     * A backup behind two hurt men gets one number, not one for each: on 2026-12-24 Tanner McKee was worth
     * 11.8 behind Jalen Hurts and 10.0 behind Joe Milton. Every row that names him carries the multiplier of
     * the man it was tested for (docs/perf/injury-odds.md, "One number behind two hurt men").
     */
    private static List<PlayerCall> oneNumberEach(Week data, List<PlayerCall> calls) {
        Map<Long, PlayerCall> counted = new HashMap<>();
        calls.stream().filter(call -> call.nextMan() != null).forEach(call ->
                counted.merge(call.nextMan().playerId(), call, BinaryOperator.minBy(testedFirst(data))));
        return calls.stream().map(call -> call.nextMan() == null ? call
                : call.withNextMan(counted.get(call.nextMan().playerId()).nextMan())).toList();
    }

    /**
     * First the man whose practice is on this week's report: the fit was made and tested on nobody else. Then
     * one hurt too lately to be on it. A man who is only on reserve comes last, and has no number to give.
     * Between two of a kind it is the one with more usual points.
     */
    private static Comparator<PlayerCall> testedFirst(Week data) {
        return Comparator.comparingInt((PlayerCall call) -> call.last() != null ? 0
                        : onlyOnReserve(call.last(), call.call()) ? 2 : 1)
                .thenComparingDouble(call -> -data.usualPoints(call.playerId()))
                .thenComparingLong(PlayerCall::playerId);
    }

    // ---- everything one week needs ---------------------------------------------------

    private static final class Week {

        private final int week;
        /** By team, both sides of every game that has not kicked off. */
        private final Map<Integer, Game> openGames = new HashMap<>();
        private final Map<Long, RosterEntry> roster = new HashMap<>();
        private final Map<Long, Report> reports = new HashMap<>();
        /** Teams that gave anybody a game status. */
        private final Set<Integer> posted = new HashSet<>();
        /** Each team's newest day only, so nobody is read off a chart he has since left. */
        private final Map<Long, SleeperDay> sleeper = new HashMap<>();
        /** On {@link #LISTED_FROM_PCT} percent of Sleeper's teams or more. */
        private final Set<Long> widelyRostered = new HashSet<>();
        private final Map<Long, Usual> usual = new HashMap<>();

        private Week(int week) {
            this.week = week;
        }

        /**
         * The roster, then the team's game status, then Sleeper's reserve list, which has him the evening
         * he goes on it and the roster not until morning. A roster from an earlier week is all there is
         * early in a week and through the playoffs, so there Sleeper says whether he has come off the list,
         * or this week's report does if Sleeper does not have him.
         */
        AvailabilityStatus status(RosterEntry player) {
            Report report = reports.get(player.playerId());
            SleeperDay day = sleeper.get(player.playerId());
            AvailabilityStatus roster = AvailabilityRules.classify(player.status(), null);
            boolean cameOff = roster == AvailabilityStatus.RESERVE && player.week() < week
                    && (day == null ? report != null : !AvailabilityRules.ruledOut(day.injury()));
            if (roster != AvailabilityStatus.AVAILABLE && !cameOff) {
                return roster;
            }
            if (report != null && report.status() != AvailabilityStatus.AVAILABLE) {
                return report.status();
            }
            return day != null && AvailabilityRules.onReserve(day.injury()) ? AvailabilityStatus.RESERVE
                    : AvailabilityStatus.AVAILABLE;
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
                return day != null && day.injury() != null;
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
                           d.injury_status, d.injury_body_part, d.rostered_pct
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
                            rs.getString("injury_status"), rs.getString("injury_body_part"),
                            rs.getBigDecimal("rostered_pct"))));
        });
        Map<Integer, LocalDate> newest = new HashMap<>();
        rows.forEach(row -> newest.merge(row.player().teamId(), row.day().seenOn(),
                (a, b) -> a.isAfter(b) ? a : b));
        rows.stream().filter(row -> row.day().seenOn().equals(newest.get(row.player().teamId())))
                .forEach(row -> data.sleeper.put(row.player().playerId(), row.day()));

        // Sleeper's rostered list is read apart from the rest, so its newest day can be an older one (V12).
        List<Row> listed = rows.stream().filter(row -> row.day().rosteredPct() != null).toList();
        listed.stream().map(row -> row.day().seenOn()).max(Comparator.naturalOrder()).ifPresent(day -> listed.stream()
                .filter(row -> row.day().seenOn().equals(day) && row.day().rosteredPct().compareTo(LISTED_FROM_PCT) >= 0)
                .forEach(row -> data.widelyRostered.add(row.player().playerId())));
    }
}
