package com.fantasykai.streamers;

import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.TargetWeek;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.query.GameRow;
import com.fantasykai.query.StreamerQueryRepository.DefenseFacts;
import com.fantasykai.query.StreamerQueryRepository.FromDistance;
import com.fantasykai.query.StreamerQueryRepository.KickerFacts;
import com.fantasykai.streamers.StreamerForm.Matchup;
import com.fantasykai.streamers.StreamerInputs.BackupQuarterback;
import com.fantasykai.streamers.StreamerInputs.Kickers;
import com.fantasykai.streamers.StreamerInputs.People;
import com.fantasykai.streamers.StreamerInputs.StartersOut;
import com.fantasykai.streamers.StreamerRepository.DefenseRow;
import com.fantasykai.streamers.StreamerRepository.Factors;
import com.fantasykai.streamers.StreamerRepository.KickerRow;
import com.fantasykai.streamers.StreamerRepository.Locked;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Projects every defense and every team's kicker for the week being played and each regular-season week after it, as raw
 * lines (V17). Runs after every pull, since each can move one: a line, a kicker who is hurt, the wind. In one
 * transaction and only from what is stored, so running it again changes nothing. A row whose game has kicked off is
 * the record of what was said, and stays.
 *
 * <p>The model's order was measured (docs/perf/streamers.md): better than recent points for defenses, close to a coin
 * flip for kickers. Its lead over drafted defenses from 2018 to 2025 may only be given next to 2026, when it trailed
 * them. No such claim may be made for kickers.
 */
@Component
public class StreamerJob {

    /** Its {@code ingest_runs.source}. */
    public static final String SOURCE = "fantasykai.streamers";

    private static final int LAST_REGULAR_WEEK = 18;

    /** Two runs against one database take turns, as {@code ProjectionJob}'s do. */
    private static final long ADVISORY_LOCK = 0x5354524d4b4149L; // "STRMKAI"

    private static final Logger log = LoggerFactory.getLogger(StreamerJob.class);

    /**
     * @param week  the first week projected; null when none is left
     * @param sides teams with a game still to come, once for each week
     */
    public record Run(int season, Integer week, int sides, int kickers, int defenses, int locked) {}

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final TargetWeekResolver resolver;
    private final GameQueryRepository schedule;
    private final StreamerInputs inputs;
    private final StreamerRepository repository;
    private final StreamerModel model;
    private final Clock clock;

    StreamerJob(JdbcTemplate jdbc, TransactionTemplate transaction, TargetWeekResolver resolver,
            GameQueryRepository schedule, StreamerInputs inputs, StreamerRepository repository, StreamerModel model,
            Clock clock) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.resolver = resolver;
        this.schedule = schedule;
        this.inputs = inputs;
        this.repository = repository;
        this.model = model;
        this.clock = clock;
    }

    public Run run(int season) {
        Instant now = clock.instant();
        Run run = transaction.execute(status -> runLocked(season, now));
        log.info("streamers {}: from week {}, {} team games, {} kickers and {} defenses written, {} locked at kickoff",
                model.id(), run.week(), run.sides(), run.kickers(), run.defenses(), run.locked());
        return run;
    }

    private Run runLocked(int season, Instant now) {
        jdbc.query("SELECT pg_advisory_xact_lock(?)", rs -> {}, ADVISORY_LOCK);
        int locked = repository.lockKickedOff(now);
        Integer first = resolver.resolve(season, now).map(TargetWeek::week).map(SeasonWeek::week).orElse(null);
        if (first == null) {
            return new Run(season, null, 0, 0, 0, locked);
        }
        Map<Integer, String> teams = new HashMap<>();
        Map<String, Integer> ids = new HashMap<>();
        jdbc.query("SELECT id, abbr FROM teams", rs -> {
            teams.put(rs.getInt("id"), rs.getString("abbr"));
            ids.put(rs.getString("abbr"), rs.getInt("id"));
        });
        StreamerForm<Long> form = inputs.form(model.halfLife());
        Map<Integer, LocalDate> gameDay = new HashMap<>();
        for (GameRow game : schedule.week(season, first)) {
            if (game.kickoff() != null) {
                LocalDate day = game.kickoff().atZone(IngestProperties.EASTERN).toLocalDate();
                gameDay.put(ids.get(game.homeTeam()), day);
                gameDay.put(ids.get(game.awayTeam()), day);
            }
        }
        People people = inputs.people(new SeasonWeek(season, first));
        Map<Integer, Kickers> kickers = inputs.kickers(people, form, teams, gameDay);
        Map<Integer, StartersOut> out = inputs.startersOut(people, season);
        Map<Integer, BackupQuarterback> backups = inputs.backupQuarterbacks(people, new SeasonWeek(season, first), gameDay);
        Map<Integer, KickerFacts> goesForIt = inputs.goesForIt(model.halfLife());
        Map<Long, List<FromDistance>> accuracy = inputs.accuracy();
        Locked done = repository.locked(season);

        int sides = 0;
        List<KickerRow> kicking = new ArrayList<>();
        List<DefenseRow> defending = new ArrayList<>();
        for (int week = first; week <= LAST_REGULAR_WEEK; week++) {
            for (GameRow game : schedule.week(season, week)) {
                if (game.kickoff() != null && !game.kickoff().isAfter(now)) {
                    continue;
                }
                for (boolean home : new boolean[] {true, false}) {
                    sides++;
                    String team = home ? game.homeTeam() : game.awayTeam();
                    String opponent = home ? game.awayTeam() : game.homeTeam();
                    int id = ids.get(team);
                    Matchup matchup = StreamerInputs.matchup(game, home);
                    if (!done.defenses().contains(week + " team " + id)) {
                        StartersOut starters = out.getOrDefault(id, StartersOut.UNKNOWN);
                        BackupQuarterback across = backups.getOrDefault(ids.get(opponent), BackupQuarterback.UNKNOWN);
                        defense(form, week, game, id, team, opponent, matchup,
                                week == first ? starters.thisWeek() : starters.later(),
                                new DefenseFacts(week == first ? across.thisWeek() : across.later()), defending);
                    }
                    Kickers his = kickers.getOrDefault(id, Kickers.NOBODY);
                    Long kicker = week == first ? his.thisWeek() : his.later();
                    if (kicker != null && !done.kickers().contains(week + " team " + id)
                            && !done.kickers().contains(week + " player " + kicker)) {
                        KickerFacts fourths = goesForIt.getOrDefault(id, new KickerFacts(null, null, null));
                        kicker(form, week, game, id, team, kicker, matchup, new KickerFacts(fourths.goesForIt(),
                                fourths.goesForItNormal(), accuracy.getOrDefault(kicker, List.of())), kicking);
                    }
                }
            }
        }
        repository.replaceOpen(season, model.id(), kicking, defending, now);
        return new Run(season, first, sides, kicking.size(), defending.size(), locked);
    }

    /** Not written for a team that has never played, or one whose opponent has not. */
    private void defense(StreamerForm<Long> form, int week, GameRow game, int id, String team, String opponent,
            Matchup matchup, Integer startersOut, DefenseFacts facts, List<DefenseRow> rows) {
        double[] x = form.defense(team, opponent, matchup, startersOut == null ? Double.NaN : startersOut);
        if (x != null) {
            boolean outdoors = !matchup.indoors();
            rows.add(new DefenseRow(week, id, game.id(), model.defenseSteps(x), orNull(x[0]), x[3], x[4],
                    new Factors(orNull(x[9]), orNull(x[10]), orNull(x[11]), matchup.indoors(),
                            outdoors ? orNull(matchup.wind()) : null, outdoors ? orNull(matchup.temp()) : null,
                            outdoors ? orNull(100 * matchup.rain()) : null, startersOut), facts));
        }
    }

    private void kicker(StreamerForm<Long> form, int week, GameRow game, int id, String team, long kicker,
            Matchup matchup, KickerFacts facts, List<KickerRow> rows) {
        double[] x = form.kicker(team, kicker, matchup);
        if (x != null) {
            rows.add(new KickerRow(week, kicker, game.id(), id, model.kickerSteps(x), orNull(x[0]), matchup.indoors(),
                    matchup.indoors() ? null : orNull(matchup.wind()), facts));
        }
    }

    private static Double orNull(double value) {
        return Double.isNaN(value) ? null : value;
    }
}
