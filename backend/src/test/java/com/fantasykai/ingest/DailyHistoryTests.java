package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fantasykai.projections.ProjectionDatabase;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

/**
 * V12's daily history, end to end: the real clients against a local server holding real rows
 * ({@code resources/history/README.md}), the real ingestors, the real database. Only the sources
 * the evening pull does not read are mocks.
 *
 * <p>The server's clock is UTC, as production's is. Wednesday's evening pull is therefore already
 * Thursday there, which is the mistake {@code seen_on} has to avoid.
 */
@Timeout(60)
class DailyHistoryTests {

    /** 6:00 AM and 8:00 PM Eastern on Wednesday, December 23, then the same on Thursday. */
    private static final Instant WED_MORNING = Instant.parse("2026-12-23T11:00:00Z");
    private static final Instant WED_EVENING = Instant.parse("2026-12-24T01:00:00Z");
    private static final Instant THU_MORNING = Instant.parse("2026-12-24T11:00:00Z");
    private static final Instant THU_EVENING = Instant.parse("2026-12-25T01:00:00Z");

    private static final LocalDate WEDNESDAY = LocalDate.of(2026, 12, 23);
    private static final LocalDate THURSDAY = LocalDate.of(2026, 12, 24);

    private static final String INJURIES = "/injuries/injuries_2026.csv";
    private static final String GAMES = "/schedules/games.csv";
    private static final String PLAYERS = "/v1/players/nfl";
    private static final String ADDS = "/v1/players/nfl/trending/add";
    private static final String STATE = "/v1/state/nfl";
    private static final String ROSTERED = "/players/nfl/research/regular/2026/16";

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final ObjectMapper json = new ObjectMapper();
    private final Map<String, String> bodies = new ConcurrentHashMap<>();
    private final Map<String, Integer> statuses = new ConcurrentHashMap<>();
    private final Map<String, Integer> calls = new ConcurrentHashMap<>();
    private final CountDownLatch release = new CountDownLatch(1);
    private final ExecutorService handlers = Executors.newCachedThreadPool();
    private volatile String stalled = "";
    private HttpServer server;
    private Duration timeout = Duration.ofSeconds(20);

    private long barkley;
    private long smith;
    private long bigsby;
    private long irving;

    private final TeamIngestor teams = mock(TeamIngestor.class);
    private final PlayerIngestor players = mock(PlayerIngestor.class);
    private final StatIngestor stats = mock(StatIngestor.class);
    private final KickingDefenseIngestor kickingDefense = mock(KickingDefenseIngestor.class);
    private final DefenseFactorIngestor defenseFactors = mock(DefenseFactorIngestor.class);
    private final SnapCountIngestor snaps = mock(SnapCountIngestor.class);
    private final PlayerRoleIngestor roles = mock(PlayerRoleIngestor.class);
    private final RosterWeekIngestor rosters = mock(RosterWeekIngestor.class);

    @BeforeEach
    void seed() throws IOException {
        db.reset();
        Map<String, Integer> team = new HashMap<>();
        for (String abbr : List.of("ATL", "HOU", "NO", "NYG", "PHI", "SEA", "SF", "TB")) {
            team.put(abbr, db.team(abbr));
        }
        db.player("00-0034351", "Dallas Goedert", "TE", team.get("PHI"));
        barkley = db.player("00-0034844", "Saquon Barkley", "RB", team.get("PHI"));
        smith = db.player("00-0036912", "DeVonta Smith", "WR", team.get("PHI"));
        bigsby = db.player("00-0038746", "Tank Bigsby", "RB", team.get("PHI"));
        irving = db.player("00-0039361", "Bucky Irving", "RB", team.get("TB"));
        Map.of(barkley, "4866", smith, "7525", bigsby, "9225", irving, "11584",
                        db.player("00-0000001", "Unsigned Quarterback", "QB", null), "13175")
                .forEach((id, sleeper) -> db.jdbc.update("UPDATE players SET external_ids ="
                        + " jsonb_build_object('sleeper', CAST(? AS text)) WHERE id = ?", sleeper, id));

        serve(GAMES, fixture("games.csv"));
        serve(INJURIES, fixture("injuries_2026.csv"));
        serve(PLAYERS, fixture("players.json"));
        serve(ADDS, fixture("adds.json"));
        serve(STATE, fixture("state.json"));
        serve(ROSTERED, fixture("rostered.json"));
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(handlers);
        server.createContext("/", exchange -> {
            String asked = exchange.getRequestURI().getPath();
            calls.merge(asked, 1, Integer::sum);
            byte[] body = bodies.getOrDefault(asked, "").getBytes(StandardCharsets.UTF_8);
            int status = statuses.getOrDefault(asked, bodies.containsKey(asked) ? 200 : 404);
            exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
            try (var out = exchange.getResponseBody()) {
                if (asked.equals(stalled)) {
                    out.write(body, 0, 10);
                    out.flush();
                    release.await();
                } else if (body.length > 0) {
                    out.write(body);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        server.start();

        Map.of(teams, "teams", players, "players", stats, "stats", snaps, "snaps", roles, "roles", rosters, "rosters",
                        kickingDefense, "kickingDefense", defenseFactors, "defenseFactors")
                .forEach((ingestor, source) -> {
                    when(ingestor.source()).thenReturn(source);
                    when(ingestor.copiesFrom()).thenReturn(Optional.empty());
                    when(ingestor.ingest(anyInt())).thenReturn(new IngestResult(source, 0, 0, 0));
                });
    }

    @AfterEach
    void stop() {
        release.countDown();
        server.stop(0);
        handlers.shutdownNow();
    }

    // --- one row a day --------------------------------------------------------------------

    /** Morning and evening on one day: one row each, holding what the evening said. */
    @Test
    void twoPullsInOneDayLeaveOneRowWithTheLaterValues() {
        at(WED_MORNING).ingestCurrentSeason();
        serve(INJURIES, fixture("injuries_2026.csv").replace(
                "Neck,,Did Not Participate In Practice", "Neck,,Limited Participation in Practice"));
        serve(GAMES, fixture("games.csv").replace(",-7,", ",-8.5,"));
        at(WED_EVENING).ingestEvening();

        assertThat(db.jdbc.queryForList("SELECT * FROM injury_day WHERE player_id = ?", barkley))
                .singleElement().satisfies(row -> assertThat(row)
                        .containsEntry("seen_on", java.sql.Date.valueOf(WEDNESDAY))
                        .containsEntry("practice_status", "Limited Participation in Practice")
                        .containsEntry("seen_at", Timestamp.from(WED_EVENING)));
        assertThat(lines("2026_16_HOU_PHI")).containsExactly(Map.entry(WEDNESDAY, new BigDecimal("-8.5")));
        assertThat(days("player_day", barkley)).containsExactly(WEDNESDAY);
    }

    /** A new day adds a row, and yesterday's keeps what it said. */
    @Test
    void twoDaysLeaveTwoRowsAndTheFirstIsNotRewritten() {
        at(WED_EVENING).ingestEvening();
        serve(INJURIES, fixture("injuries_2026.csv").replace(
                "Neck,,Did Not Participate In Practice", "Neck,,Full Participation in Practice"));
        serve(GAMES, fixture("games.csv").replace(",-3,", ",-1.5,"));
        serve(PLAYERS, fixture("players.json").replace("\"IR\"", "\"Questionable\""));
        at(THU_EVENING).ingestEvening();

        assertThat(db.jdbc.queryForList("SELECT practice_status FROM injury_day WHERE player_id = ?"
                + " ORDER BY seen_on", String.class, barkley))
                .containsExactly("Did Not Participate In Practice", "Full Participation in Practice");
        assertThat(lines("2026_16_TB_ATL")).containsExactly(
                Map.entry(WEDNESDAY, new BigDecimal("-3.0")), Map.entry(THURSDAY, new BigDecimal("-1.5")));
        assertThat(db.jdbc.queryForList("SELECT injury_status FROM player_day WHERE player_id = ?"
                + " ORDER BY seen_on", String.class, barkley)).containsExactly("IR", "Questionable");
    }

    /** The upsert itself, without the once-a-day guard in front of it. */
    @Test
    void theSleeperRowIsUpdatedNotRepeatedWithinADay() {
        sleeper(WED_MORNING).ingest(2026);
        serve(PLAYERS, fixture("players.json").replace("\"IR\"", "\"Out\""));
        sleeper(WED_EVENING).ingest(2026);

        assertThat(db.jdbc.queryForList("SELECT injury_status FROM player_day WHERE player_id = ?",
                String.class, barkley)).containsExactly("Out");
    }

    /** A player who drops off the report keeps the days he was on it. */
    @Test
    void nothingIsDeletedWhenAPlayerLeavesTheReport() {
        at(WED_EVENING).ingestEvening();
        serve(INJURIES, String.join("\n", fixture("injuries_2026.csv").lines()
                .filter(line -> !line.contains("Barkley")).toList()) + "\n");
        at(THU_EVENING).ingestEvening();

        assertThat(count("SELECT count(*) FROM injury_report WHERE player_id = " + barkley)).isZero();
        assertThat(days("injury_day", barkley)).containsExactly(WEDNESDAY);
    }

    // --- what a row holds -----------------------------------------------------------------

    /** The bug this fixes: midweek, report_primary_injury is blank and the body part is here. */
    @Test
    void theBodyPartIsStoredBeforeTheFinalReport() {
        at(WED_EVENING).ingestEvening();

        for (String table : List.of("injury_report", "injury_day")) {
            assertThat(db.jdbc.queryForMap("SELECT report_injury, practice_injury, report_status FROM " + table
                    + " WHERE week = 16 AND player_id = ?", barkley))
                    .containsEntry("report_injury", null)
                    .containsEntry("practice_injury", "Neck")
                    .containsEntry("report_status", null);
        }
    }

    @Test
    void aSleeperRowHoldsTheChartTheInjuryAndTheMarket() {
        at(WED_EVENING).ingestEvening();

        assertThat(playerDay(barkley)).containsEntry("depth_chart_order", 1)
                .containsEntry("depth_chart_position", "RB").containsEntry("injury_status", "IR")
                .containsEntry("injury_body_part", "Neck").containsEntry("rostered_pct", new BigDecimal("91.5"))
                .containsEntry("adds", null);
        assertThat(playerDay(bigsby)).containsEntry("depth_chart_order", 2).containsEntry("adds", 586425)
                .containsEntry("injury_status", null);
        assertThat(count("SELECT count(*) FROM player_day")).as("no row for a player with no team and no facts")
                .isEqualTo(4);
        assertThat(db.jdbc.queryForMap("SELECT status, rows_read, rows_upserted FROM ingest_runs WHERE source = ?",
                SleeperIngestor.SOURCE)).containsEntry("status", "SUCCESS").containsEntry("rows_read", 7)
                .containsEntry("rows_upserted", 4);
    }

    /** Week 15 is over: its report stays in injury_report and is not saved again every day. */
    @Test
    void aFinishedWeekIsNotSavedAgain() {
        at(WED_EVENING).ingestEvening();

        assertThat(count("SELECT count(*) FROM injury_report WHERE week = 15")).isPositive();
        assertThat(db.jdbc.queryForList("SELECT DISTINCT week FROM injury_day", Integer.class)).containsExactly(16);
    }

    /** The file can catch up a day late, so a week is saved through the day after its last game. */
    @Test
    void aWeekIsSavedThroughTheDayAfterItsLastGame() {
        // Week 15's last game here is Sunday the 20th at 1:00 PM.
        at(Instant.parse("2026-12-22T04:59:00Z")).ingestEvening(); // Monday, 11:59 PM Eastern
        assertThat(count("SELECT count(*) FROM injury_day WHERE week = 15")).isPositive();

        db.jdbc.update("DELETE FROM injury_day");
        at(Instant.parse("2026-12-22T11:00:00Z")).ingestEvening(); // Tuesday
        assertThat(count("SELECT count(*) FROM injury_day WHERE week = 15")).isZero();
    }

    /** Games run to February 14. Weeks 19 to 22 are the playoffs, and their reports are saved. */
    @Test
    void thePlayoffsAreSavedToo() {
        serve(INJURIES, fixture("injuries_2026.csv").replace("2026,REG,REG,PHI,16,", "2026,POST,WC,PHI,19,"));
        serve(GAMES, fixture("games.csv") + fixture("games.csv").lines()
                .filter(line -> line.startsWith("2026_16_HOU_PHI")).findFirst().orElseThrow()
                .replace("2026_16_", "2026_19_").replace(",REG,16,2026-12-24,", ",WC,19,2027-01-16,") + "\n");

        at(Instant.parse("2027-01-14T01:00:00Z")).ingestEvening();

        assertThat(db.jdbc.queryForMap("SELECT week, seen_on::text AS seen_on FROM injury_day WHERE player_id = ?",
                barkley)).containsEntry("week", 19).containsEntry("seen_on", "2027-01-13");
        assertThat(count("SELECT count(*) FROM line_day l JOIN games g ON g.id = l.game_id WHERE g.week = 19"))
                .isOne();
    }

    /** A line is saved while it can still move: not without a number, and not after kickoff. */
    @Test
    void onlyUnplayedGamesWithALineAreSaved() {
        at(WED_EVENING).ingestEvening();
        assertThat(savedGames()).containsExactly("2026_16_HOU_PHI", "2026_16_TB_ATL", "2026_17_PHI_SF");

        // Christmas Eve, 8:14 PM and then 8:16 PM: HOU at PHI kicks off at 8:15.
        db.jdbc.update("TRUNCATE line_day");
        lineDay(Instant.parse("2026-12-25T01:14:00Z")).ingest(2026);
        assertThat(savedGames()).contains("2026_16_HOU_PHI");
        db.jdbc.update("TRUNCATE line_day");
        lineDay(Instant.parse("2026-12-25T01:16:00Z")).ingest(2026);
        assertThat(savedGames()).containsExactly("2026_16_TB_ATL", "2026_17_PHI_SF");
    }

    // --- one source down ------------------------------------------------------------------

    @Test
    void aSleeper500FailsNothingElse() {
        statuses.put(PLAYERS, 500);

        assertThatThrownBy(() -> at(WED_EVENING).ingestEvening())
                .isInstanceOf(IngestException.class).hasMessageContaining("returned 500");

        assertThat(runs()).isEqualTo(Map.of(GameIngestor.SOURCE, "SUCCESS", InjuryReportIngestor.SOURCE, "SUCCESS",
                ExpectedStatsIngestor.SOURCE, "SKIPPED",
                InjuryDayIngestor.SOURCE, "SUCCESS", LineDayIngestor.SOURCE, "SUCCESS",
                SleeperIngestor.SOURCE, "FAILED"));
        assertThat(days("injury_day", barkley)).containsExactly(WEDNESDAY);
        assertThat(savedGames()).hasSize(3);
        assertThat(count("SELECT count(*) FROM player_day")).isZero();
    }

    /** Headers, ten bytes, then silence. Unbounded, this would hold the one scheduler thread for good. */
    @Test
    void aSleeperThatStallsMidBodyIsGivenUpOn() {
        stalled = PLAYERS;
        timeout = Duration.ofSeconds(1);

        assertThatThrownBy(() -> at(WED_EVENING).ingestSleeper()).hasMessageContaining("timed out");
    }

    /** The extras cost only themselves -- and are still reported, or a dead one would go unseen. */
    @Test
    void theDayIsSavedWithoutTheRosteredPercentAndTheRunSaysSo() {
        statuses.put(ROSTERED, 500);

        assertThatThrownBy(() -> at(WED_EVENING).ingestEvening()).hasMessageContaining("saved 4 player_day rows");

        assertThat(playerDay(barkley)).containsEntry("rostered_pct", null).containsEntry("injury_status", "IR");
        assertThat(playerDay(bigsby)).containsEntry("adds", 586425);
        assertThat(runs()).containsEntry(SleeperIngestor.SOURCE, "FAILED");
    }

    /** Sleeper answers `null` for a week it has not opened: unknown, not broken. */
    @Test
    void aWeekSleeperHasNotOpenedIsUnknownNotAFailure() {
        serve(ROSTERED, "null");

        at(WED_EVENING).ingestEvening();

        assertThat(playerDay(barkley)).containsEntry("rostered_pct", null);
        assertThat(runs()).containsEntry(SleeperIngestor.SOURCE, "SUCCESS");
    }

    @Test
    void anAnswerThatIsNotJsonIsNamed() {
        serve(PLAYERS, "<html>busy</html>");

        assertThatThrownBy(() -> at(WED_EVENING).ingestSleeper())
                .isInstanceOf(IngestException.class).hasMessageContaining("failed parsing");
    }

    /** Sleeper's file cannot be pulled again tomorrow, so one odd value must not cost the day. */
    @Test
    void aFieldThatIsNotTextCostsThatFieldNotTheDay() {
        serve(PLAYERS, fixture("players.json").replace("\"IR\"", "{}").replace("\"Saquon Barkley\"", "{}"));

        at(WED_EVENING).ingestSleeper();

        assertThat(playerDay(barkley)).containsEntry("injury_status", null);
        assertThat(runs()).containsEntry(SleeperIngestor.SOURCE, "SUCCESS");
    }

    /** A state that names no week is no week being played, as it is out of season: not a failure. */
    @Test
    void aStateThatNamesNoWeekCostsOnlyTheRosteredPercent() {
        serve(STATE, """
                {"season_type": "regular", "season": "soon", "week": {}}""");

        at(WED_EVENING).ingestSleeper();

        assertThat(playerDay(barkley)).containsEntry("rostered_pct", null).containsEntry("injury_status", "IR");
        assertThat(runs()).containsEntry(SleeperIngestor.SOURCE, "SUCCESS");
    }

    /** Copying after a failed read would save yesterday's report under today's date. */
    @Test
    void yesterdaysReportIsNeverSavedAsTodays() {
        at(WED_EVENING).ingestEvening();
        statuses.put(INJURIES, 500);

        assertThatThrownBy(() -> at(THU_MORNING).ingestCurrentSeason()).hasMessageContaining("returned 500");

        assertThat(days("injury_day", barkley)).containsExactly(WEDNESDAY);
        assertThat(lines("2026_16_TB_ATL")).as("the lines did not depend on it").hasSize(2);
    }

    /** The same mistake without an error: both files arrive, empty but for the header. */
    @Test
    void anEmptyFileNeverSavesYesterdayAsTodayEither() {
        at(WED_EVENING).ingestEvening();
        serve(INJURIES, fixture("injuries_2026.csv").lines().findFirst().orElseThrow() + "\n");
        serve(GAMES, fixture("games.csv").lines().findFirst().orElseThrow() + "\n");

        assertThatThrownBy(() -> at(THU_MORNING).ingestCurrentSeason()).hasMessageContaining("no usable 2026 game");

        assertThat(days("injury_day", barkley)).containsExactly(WEDNESDAY);
        assertThat(lines("2026_16_TB_ATL")).hasSize(1);
    }

    /** A week's history cannot be re-run, so an unrelated broken file must not cost a day of it. */
    @Test
    void aBrokenStatFileDoesNotCostTheDaysHistory() {
        when(stats.ingest(anyInt())).thenThrow(new IngestException("stats header changed"));

        assertThatThrownBy(() -> at(WED_MORNING).ingestCurrentSeason()).hasMessageContaining("stats header changed");

        assertThat(days("injury_day", barkley)).containsExactly(WEDNESDAY);
        assertThat(savedGames()).hasSize(3);
    }

    /** Early September: no injury file yet. The copy ran too, or freshness would call it stopped. */
    @Test
    void anUnpublishedReportSkipsItsCopyToo() {
        bodies.remove(INJURIES);

        at(WED_EVENING).ingestEvening();

        assertThat(runs()).containsEntry(InjuryReportIngestor.SOURCE, "SKIPPED")
                .containsEntry(InjuryDayIngestor.SOURCE, "SKIPPED");
    }

    // --- one Sleeper player call a day ----------------------------------------------------

    @Test
    void thePlayerFileIsFetchedOncePerEasternDay() {
        at(WED_MORNING).ingestSleeper();
        at(WED_EVENING).ingestEvening();
        assertThat(calls).as("the evening after a one-shot that morning").containsEntry(PLAYERS, 1);

        at(THU_EVENING).ingestEvening();
        assertThat(calls).containsEntry(PLAYERS, 2);
    }

    /** ingest_runs is stamped by the database, so this one runs on the real clock. */
    @Test
    void aFailedCallIsNotRepeatedTheSameDayAndStaysVisible() {
        statuses.put(PLAYERS, 500);
        assertThatThrownBy(() -> at(Instant.now()).ingestSleeper()).isInstanceOf(IngestException.class);
        statuses.remove(PLAYERS);

        assertThatThrownBy(() -> at(Instant.now()).ingestSleeper())
                .as("a retry by hand must not look like it worked").hasMessageContaining("already failed");

        assertThat(calls).containsEntry(PLAYERS, 1);
        assertThat(runs()).as("no SKIPPED row over the failure").containsEntry(SleeperIngestor.SOURCE, "FAILED");
    }

    /** Deploy day: the old code's 6:00 AM run saved nothing, and must not cost the first day. */
    @Test
    void aSuccessThatSavedNothingDoesNotSpendTheDay() {
        db.jdbc.update("INSERT INTO ingest_runs (source, status) VALUES (?, 'SUCCESS')", SleeperIngestor.SOURCE);

        assertThat(sleeper(Instant.now()).spentToday()).isFalse();
    }

    @Test
    void theMorningPullLeavesSleeperForLater() {
        at(WED_MORNING).ingestCurrentSeason();

        assertThat(calls).doesNotContainKey(PLAYERS).containsEntry(INJURIES, 1).containsEntry(GAMES, 1);
    }

    // --- helpers --------------------------------------------------------------------------

    private IngestService at(Instant now) {
        NflverseClient nflverse = new NflverseClient(props());
        return new IngestService(teams, players, new GameIngestor(nflverse, db.jdbc), stats, kickingDefense, defenseFactors,
                snaps, roles, new ExpectedStatsIngestor(nflverse, db.jdbc, db.transaction, props()), rosters,
                new InjuryReportIngestor(nflverse, db.jdbc, db.transaction, clock(now)),
                new InjuryDayIngestor(db.jdbc, clock(now)), lineDay(now), sleeper(now),
                mock(ForecastIngestor.class),
                new IntegrityChecks(db.jdbc), new IngestRunRecorder(db.jdbc), props(), clock(now));
    }

    private LineDayIngestor lineDay(Instant now) {
        return new LineDayIngestor(db.jdbc, clock(now));
    }

    private SleeperIngestor sleeper(Instant now) {
        return new SleeperIngestor(new SleeperClient(json, props()), new SleeperCrosswalk(json, db.jdbc), db.jdbc,
                db.transaction, clock(now));
    }

    private IngestProperties props() {
        String root = "http://127.0.0.1:" + server.getAddress().getPort();
        return new IngestProperties(root, root, root, 2026, "-", false, false, false, timeout);
    }

    private static Clock clock(Instant now) {
        return Clock.fixed(now, ZoneOffset.UTC);
    }

    private void serve(String asset, String body) {
        bodies.put(asset, body);
    }

    private Map<String, Object> playerDay(long player) {
        return db.jdbc.queryForMap("SELECT * FROM player_day WHERE player_id = ?", player);
    }

    private List<LocalDate> days(String table, long player) {
        return db.jdbc.queryForList("SELECT seen_on FROM " + table + " WHERE player_id = ? ORDER BY seen_on",
                LocalDate.class, player);
    }

    private List<Map.Entry<LocalDate, BigDecimal>> lines(String game) {
        return db.jdbc.query("""
                SELECT l.seen_on, l.spread_line FROM line_day l JOIN games g ON g.id = l.game_id
                 WHERE g.nflverse_game_id = ? ORDER BY l.seen_on
                """, (rs, n) -> Map.entry(rs.getObject(1, LocalDate.class), rs.getBigDecimal(2)), game);
    }

    private List<String> savedGames() {
        return db.jdbc.queryForList("""
                SELECT g.nflverse_game_id FROM line_day l JOIN games g ON g.id = l.game_id ORDER BY 1
                """, String.class);
    }

    private Map<String, String> runs() {
        Map<String, String> latest = new HashMap<>();
        db.jdbc.query("SELECT source, status FROM ingest_runs ORDER BY id", rs -> {
            latest.put(rs.getString(1), rs.getString(2));
        });
        return latest;
    }

    private long count(String sql) {
        return db.jdbc.queryForObject(sql, Long.class);
    }

    private static String fixture(String name) {
        try {
            return new String(new ClassPathResource("history/" + name).getInputStream().readAllBytes(),
                    StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
