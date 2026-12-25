package com.fantasykai.streamers;

import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.projections.Availability;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityService.RosterEntry;
import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.query.GameRow.Forecast;
import com.fantasykai.query.GameRow;
import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.signals.WeekSignals;
import com.fantasykai.streamers.StreamerForm.Kicks;
import com.fantasykai.streamers.StreamerForm.Matchup;
import com.fantasykai.streamers.StreamerForm.Plays;
import com.fantasykai.streamers.StreamerForm.TeamGame;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Everything a week's projections are made from, read from what the pulls have stored. */
@Component
class StreamerInputs {

    /**
     * Both teams of every regular-season game that is over and has its stats, oldest first. Two things are read from
     * the other side of the game: sacks taken are the sacks its opponent made, and net passing is the yards its
     * opponent allowed less its own rushing.
     */
    private static final String GAMES = """
            WITH totals AS (
                SELECT s.game_id, s.team_id, sum(s.def_sacks) AS sacks, sum(s.def_int) AS interceptions,
                       sum(s.def_fumble_rec) AS recovered, sum(s.def_fumbles_forced) AS forced, sum(s.def_td) AS def_td,
                       sum(s.ret_td) AS ret_td, sum(s.def_blocked_kicks) AS blocked, sum(s.pass_td) AS pass_td,
                       sum(s.pass_int) AS pass_int, sum(s.pass_att) AS pass_att, sum(s.rush_yd) AS rush_yd
                  FROM player_game_stats s
                  JOIN games g ON g.id = s.game_id AND g.season_type = 'REG'
                 GROUP BY s.game_id, s.team_id)
            SELECT g.id AS game_id, t.abbr AS team, own.*, d.fumble_td, d.safeties, d.yards_allowed,
                   them.sacks AS sacks_taken, theirs.yards_allowed AS yards_gained,
                   plays.dropbacks, plays.pressured, plays.snap_gaps, plays.gap_seconds,
                   CASE WHEN g.home_team_id = d.team_id THEN g.away_score ELSE g.home_score END
                       - 6 * (them.def_td + theirs.fumble_td) - 2 * theirs.safeties AS points_allowed
              FROM games g
              JOIN defense_game_stats d ON d.game_id = g.id
              JOIN defense_game_stats theirs ON theirs.game_id = g.id AND theirs.team_id <> d.team_id
              JOIN totals own ON own.game_id = g.id AND own.team_id = d.team_id
              JOIN totals them ON them.game_id = g.id AND them.team_id = theirs.team_id
              JOIN teams t ON t.id = d.team_id
              LEFT JOIN team_game_plays plays ON plays.game_id = g.id AND plays.team_id = d.team_id
             WHERE g.home_score IS NOT NULL AND g.away_score IS NOT NULL
             ORDER BY g.season, g.week, t.abbr
            """;

    private static final String KICKS = """
            SELECT s.game_id, t.abbr AS team, s.player_id, p.position,
                   s.fg_made_0_19, s.fg_made_20_29, s.fg_made_30_39, s.fg_made_40_49, s.fg_made_50_59, s.fg_made_60_plus,
                   k.fg_missed_0_19, k.fg_missed_20_29, k.fg_missed_30_39, k.fg_missed_40_49, k.fg_missed_50_59,
                   k.fg_missed_60_plus, k.fg_yards, k.fg_yards_over_30, s.pat_made, s.pat_att - s.pat_made AS pat_missed
              FROM kicker_game_stats k
              JOIN player_game_stats s ON s.player_id = k.player_id AND s.game_id = k.game_id
              JOIN players p ON p.id = k.player_id
              JOIN teams t ON t.id = s.team_id
             ORDER BY s.game_id, s.player_id
            """;

    /** Driven by the rostered kickers, so it reads player_day by its key however long that gets. */
    private static final String CHARTS = """
            SELECT d.player_id, d.seen_on, d.injury_status,
                   CASE WHEN d.depth_chart_position = 'K' THEN d.depth_chart_order END AS chart_order
              FROM unnest(?) AS k (player_id)
              JOIN player_day d ON d.player_id = k.player_id AND d.seen_on >= ?
            """;

    /** Newest game first. Two seasons is always eight games. */
    private static final String SNAPS = """
            SELECT s.team_id, s.game_id, s.player_id, s.snap_pct
              FROM defense_game_snaps s
              JOIN games g ON g.id = s.game_id AND g.season_type = 'REG' AND g.season BETWEEN ? - 1 AND ?
             ORDER BY g.season DESC, g.week DESC, s.player_id
            """;

    private record Played(long gameId, String team, TeamGame game) {}

    /** Who kicks for a team. Null when nobody can say. */
    record Kickers(Long thisWeek, Long later) {

        static final Kickers NOBODY = new Kickers(null, null);
    }

    /** Everyone on a roster, and what is known of whether he plays this week. */
    record People(Map<Long, RosterEntry> roster, Map<Long, Availability> known) {}

    /** How many of a defense's starters are known to be out. Null when nobody can say, never 0. */
    record StartersOut(Integer thisWeek, Integer later) {

        static final StartersOut UNKNOWN = new StartersOut(null, null);
    }

    private record Charted(long playerId, LocalDate seenOn, String injury, Integer order) {}

    private final JdbcTemplate jdbc;
    private final AvailabilityService availability;
    private final Clock clock;

    StreamerInputs(JdbcTemplate jdbc, AvailabilityService availability, Clock clock) {
        this.jdbc = jdbc;
        this.availability = availability;
        this.clock = clock;
    }

    /** Every game that is over, in the order they were played. */
    StreamerForm<Long> form(double halfLife) {
        StreamerForm<Long> form = new StreamerForm<>(halfLife);
        List<Played> games = jdbc.query(GAMES, (rs, n) -> new Played(rs.getLong("game_id"), rs.getString("team"), game(rs)));
        Map<Long, Map<String, List<Kicks<Long>>>> kicks = new HashMap<>();
        jdbc.query(KICKS, rs -> {
            kicks.computeIfAbsent(rs.getLong("game_id"), g -> new HashMap<>())
                    .computeIfAbsent(rs.getString("team"), t -> new ArrayList<>())
                    .add(new Kicks<>(rs.getLong("player_id"), "K".equals(rs.getString("position")), line(rs, true)));
        });
        for (Played played : games) {
            form.played(played.team(), played.game());
            Kicks<Long> kicked = form.kickerOf(played.team(),
                    kicks.getOrDefault(played.gameId(), Map.of()).getOrDefault(played.team(), List.of()));
            if (kicked != null) {
                form.kicked(played.team(), kicked);
            }
        }
        return form;
    }

    private static TeamGame game(ResultSet rs) throws SQLException {
        double[] line = new double[StreamerStat.COUNT];
        line[SACKS.ordinal()] = rs.getDouble("sacks");
        line[INTERCEPTIONS.ordinal()] = rs.getDouble("interceptions");
        line[FUMBLES_RECOVERED.ordinal()] = rs.getDouble("recovered");
        line[FUMBLES_FORCED.ordinal()] = rs.getDouble("forced");
        line[DEFENSE_TD.ordinal()] = rs.getDouble("def_td") + rs.getDouble("fumble_td");
        line[RETURN_TD.ordinal()] = rs.getDouble("ret_td");
        line[SAFETIES.ordinal()] = rs.getDouble("safeties");
        line[BLOCKED_KICKS.ordinal()] = rs.getDouble("blocked");
        line[POINTS_ALLOWED.ordinal()] = rs.getDouble("points_allowed");
        line[YARDS_ALLOWED.ordinal()] = rs.getDouble("yards_allowed");
        TeamGame game = TeamGame.of(line, rs.getDouble("sacks_taken"), rs.getDouble("pass_int"),
                rs.getDouble("yards_gained") - rs.getDouble("rush_yd"), rs.getDouble("pass_td"), rs.getDouble("pass_att"));
        return rs.getObject("dropbacks") == null ? game : game.with(new Plays(rs.getDouble("dropbacks"),
                rs.getDouble("pressured"), rs.getDouble("snap_gaps"), rs.getDouble("gap_seconds")));
    }

    private static double[] line(ResultSet rs, boolean kicking) throws SQLException {
        double[] line = new double[StreamerStat.COUNT];
        for (StreamerStat stat : StreamerStat.values()) {
            if (stat.kicking() == kicking) {
                line[stat.ordinal()] = rs.getDouble(stat.json());
            }
        }
        return line;
    }

    /** One side of a game still to come. No line yet, and no forecast, are not known and never 0. */
    static Matchup matchup(GameRow game, boolean home) {
        double homeBy = number(game.spreadLine());
        Forecast sky = game.forecast();
        return new Matchup(home && !"Neutral".equals(game.location()), home ? homeBy : -homeBy,
                number(game.totalLine()), indoors(game), sky == null ? Double.NaN : number(sky.wind()),
                sky == null ? Double.NaN : number(sky.temp()), sky == null ? Double.NaN : number(sky.rainChance()) / 100);
    }

    private static double number(Integer value) {
        return value == null ? Double.NaN : value;
    }

    /**
     * What nflverse says about the day, or else the building. It is blank at a moving roof until the game is played,
     * and closed in 407 of 469 regular-season games there since 2015, so that is what it counts as.
     */
    private static boolean indoors(GameRow game) {
        String roof = game.roof() != null ? game.roof() : game.venueRoof();
        return "dome".equals(roof) || "closed".equals(roof) || "retractable".equals(roof);
    }

    private static double number(BigDecimal line) {
        return line == null ? Double.NaN : line.doubleValue();
    }

    /**
     * Who kicks for each team: the healthy one highest on Sleeper's chart, else the last man to kick for them if he is
     * still there. A team is absent when neither says, or nobody there is healthy.
     *
     * <p>Sleeper's word carries no week, so on a Tuesday "Out" is still about last week's game. It counts only from the
     * day of the game, as in {@code InjuryCallJob}; a reserve list counts from any day. Before that the report decides.
     *
     * @param people  for the week being played. After it, a man who is only out for the week is back
     * @param gameDay each team's day in that week, Eastern; a team on its bye has none
     */
    Map<Integer, Kickers> kickers(People people, StreamerForm<Long> form, Map<Integer, String> teams,
            Map<Integer, LocalDate> gameDay) {
        Map<Long, Availability> known = people.known();
        List<RosterEntry> kickers = people.roster().values().stream().filter(p -> "K".equals(p.position())).toList();
        Map<Long, Charted> charts = charts(kickers);
        Map<Integer, Kickers> picked = new HashMap<>();
        kickers.stream().collect(Collectors.groupingBy(RosterEntry::teamId)).forEach((team, men) -> {
            Long last = form.lastKicker(teams.get(team));
            List<RosterEntry> healthy = men.stream().filter(p -> AvailabilityRules.expectedToPlay(
                    known.get(p.playerId()).status(), injury(charts, p, gameDay.get(team)))).toList();
            List<RosterEntry> back = men.stream().filter(p -> {
                AvailabilityStatus status = known.get(p.playerId()).status();
                return status != AvailabilityStatus.RESERVE && status != AvailabilityStatus.NOT_ON_ROSTER
                        && injury(charts, p, null) == null;
            }).toList();
            picked.put(team, new Kickers(first(healthy, charts, last), first(back, charts, last)));
        });
        return picked;
    }

    People people(SeasonWeek now) {
        Map<Long, RosterEntry> roster = availability.roster(now);
        return new People(roster, availability.forWeek(now, roster));
    }

    /**
     * By team, from the week's roster and injury report, which is what the model was fitted on. After this week only a
     * reserve list counts. A starter who has left the team is not out: he is in nobody's way. A team is absent when its
     * roster or its snaps are not stored.
     */
    Map<Integer, StartersOut> startersOut(People people, int season) {
        Map<Integer, Map<Long, Map<Long, Double>>> snaps = new HashMap<>();
        jdbc.query(SNAPS, rs -> {
            snaps.computeIfAbsent(rs.getInt("team_id"), t -> new LinkedHashMap<>())
                    .computeIfAbsent(rs.getLong("game_id"), g -> new HashMap<>())
                    .put(rs.getLong("player_id"), rs.getDouble("snap_pct"));
        }, season, season);
        Map<Integer, StartersOut> out = new HashMap<>();
        people.roster().values().stream().collect(Collectors.groupingBy(RosterEntry::teamId)).forEach((team, men) -> {
            if (snaps.containsKey(team)) {
                Set<Long> starters = StreamerForm.starters(List.copyOf(snaps.get(team).values()));
                List<AvailabilityStatus> listed = men.stream().filter(p -> starters.contains(p.playerId()))
                        .map(p -> people.known().get(p.playerId()).status()).toList();
                out.put(team, new StartersOut((int) listed.stream().filter(WeekSignals::out).count(),
                        (int) listed.stream().filter(s -> s == AvailabilityStatus.RESERVE).count()));
            }
        });
        return out;
    }

    /** What Sleeper says of him that is about this game: said on its day, or a list he is on for weeks. */
    private static String injury(Map<Long, Charted> charts, RosterEntry player, LocalDate gameDay) {
        Charted day = charts.get(player.playerId());
        return day != null && (day.seenOn().equals(gameDay) || AvailabilityRules.onReserve(day.injury()))
                ? day.injury() : null;
    }

    /** Null when two are level and neither was the last to kick: a coin toss is not an answer. */
    private static Long first(List<RosterEntry> healthy, Map<Long, Charted> charts, Long last) {
        Function<RosterEntry, Integer> order = p -> {
            Charted day = charts.get(p.playerId());
            return day == null || day.order() == null ? Integer.MAX_VALUE : day.order();
        };
        Integer top = healthy.stream().map(order).min(Comparator.naturalOrder()).orElse(null);
        List<Long> level = healthy.stream().filter(p -> Objects.equals(order.apply(p), top)).map(RosterEntry::playerId)
                .toList();
        return level.size() == 1 ? level.getFirst() : level.contains(last) ? last : null;
    }

    /** Each team's newest day in the last week, so nobody is read off a chart he has since left. */
    private Map<Long, Charted> charts(List<RosterEntry> kickers) {
        Map<Long, Integer> teamOf = kickers.stream().collect(Collectors.toMap(RosterEntry::playerId, RosterEntry::teamId));
        List<Charted> rows = jdbc.query(con -> {
            var ps = con.prepareStatement(CHARTS);
            ps.setArray(1, con.createArrayOf("bigint", teamOf.keySet().toArray()));
            ps.setObject(2, IngestProperties.today(clock).minusDays(7));
            return ps;
        }, (rs, n) -> new Charted(rs.getLong("player_id"), rs.getObject("seen_on", LocalDate.class),
                rs.getString("injury_status"), rs.getObject("chart_order", Integer.class)));
        Map<Integer, LocalDate> newest = new HashMap<>();
        rows.forEach(row -> newest.merge(teamOf.get(row.playerId()), row.seenOn(), (a, b) -> a.isAfter(b) ? a : b));
        return rows.stream().filter(row -> row.seenOn().equals(newest.get(teamOf.get(row.playerId()))))
                .collect(Collectors.toMap(Charted::playerId, Function.identity()));
    }
}
