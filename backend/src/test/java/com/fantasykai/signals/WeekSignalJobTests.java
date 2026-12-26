package com.fantasykai.signals;

import static com.fantasykai.signals.WeekSignal.BACK;
import static com.fantasykai.signals.WeekSignal.EPA;
import static com.fantasykai.signals.WeekSignal.LINE;
import static com.fantasykai.signals.WeekSignal.ROLE;
import static com.fantasykai.signals.WeekSignal.TEAMMATE;
import static com.fantasykai.signals.WeekSignal.WEATHER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.scoring.RulesetJson;
import com.fantasykai.scoring.RulesetValidator;
import com.fantasykai.scoring.ScoringProfiles;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.signals.SignalInputs.Back;
import com.fantasykai.signals.SignalInputs.Epa;
import com.fantasykai.signals.SignalInputs.Line;
import com.fantasykai.signals.SignalInputs.Role;
import com.fantasykai.signals.SignalInputs.Teammate;
import com.fantasykai.signals.SignalInputs.Weather;
import com.fantasykai.signals.SignalRates.Effects;
import com.fantasykai.signals.WeekSignal.Skipped;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/**
 * Who gets a signal, what it says and when it stops changing, against a real database. Philadelphia hosts
 * Houston in week 16 of 2026. It played weeks 13 to 15, and everyone here did too unless a test says not, with
 * the snaps, chances and EPA that are typical for what he scores.
 */
class WeekSignalJobTests {

    private static final Instant SUNDAY = Instant.parse("2026-12-27T18:00:00Z");
    private static final Instant FRIDAY = Instant.parse("2026-12-25T18:00:00Z");
    private static final String PROVIDER = "weighted-average-v1";
    private static final SeasonWeek WEEK_16 = new SeasonWeek(2026, 16);

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final SignalRates rates = SignalRates.load(SignalRates.CURRENT);
    private final InjuryRates injuryRates = InjuryRates.load(InjuryRates.CURRENT);
    private final WeekSignalRepository repository = new WeekSignalRepository(db.jdbc);
    private int phi;
    private int hou;
    private long game;
    private long hurts;
    private long smith;
    private Instant issued = FRIDAY.minusSeconds(3600);

    /** The line has Philadelphia scoring what it always does, the roof is on, and only a kicker is hurt. */
    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
        for (int week = 13; week <= 15; week++) {
            line(db.game(2026, week, phi, hou, SUNDAY.minus(Duration.ofDays(7L * (16 - week)))), "3.0", "43.0");
        }
        game = db.game(2026, 16, phi, hou, SUNDAY);
        line(game, "3.0", "43.0");
        roof("dome");
        hurts = player("Jalen Hurts", "QB", 20);
        smith = player("DeVonta Smith", "WR", 12);
        call(db.player("Jake Elliott", "K", phi), "OUT", "NONE", null);
        report(15, db.player("Dallas Goedert", "TE", phi), "Out");
    }

    // ---- the betting line ------------------------------------------------------------

    /** 14.75 this week, when his team was due 23 a week: Houston by 7 of 36.5. */
    @Test
    void theLineIsHisTeamsPointsAgainstTheSameInHisRecentGames() {
        line(game, "-7.0", "36.5");

        assertThat(run()).isEqualTo(new WeekSignalJob.Run(2026, 16, 2, 2, 0));

        PlayerSignal line = only(smith);
        assertThat(line.signal()).isEqualTo(LINE);
        assertThat(line.gameId()).isEqualTo(game);
        assertDue(line, 14.75, 23);
        assertThat(line.multiplier()).isEqualTo(1 + effects("WR").cut() * (14.75 - 23), within(1e-12));
        assertThat(only(hurts).multiplier()).isEqualTo(1 + effects("QB").cut() * (14.75 - 23), within(1e-12));
        assertThat(db.jdbc.queryForMap("SELECT * FROM player_week_signal WHERE player_id = ?", smith))
                .containsEntry("provider", PROVIDER).containsEntry("rates", "week-signals-v2")
                .containsEntry("season", 2026).containsEntry("week", 16).containsEntry("skipped", null)
                .containsEntry("locked_at", null);
    }

    /** From 2015 to 2025 a high line helped quarterbacks, and made everybody else's number worse. */
    @Test
    void onlyAQuarterbackIsRaisedByAHighLine() {
        line(game, "10.0", "50.0");
        run();
        assertDue(only(hurts), 30, 23);
        assertThat(only(hurts).multiplier()).isEqualTo(1 + effects("QB").raise() * (30 - 23), within(1e-12));
        assertThat(signals(smith)).isEmpty();
    }

    /** The newest game counts most, a game with no line for nothing, and the visitors' points are the visitors'. */
    @Test
    void hisRecentGamesAreHisOwnWhoeverHePlayedThemFor() {
        long traded = db.player("Traded Receiver", "WR", phi);
        db.projected(2026, 16, traded, game, phi, 12, 3);
        for (int week = 13; week <= 15; week++) {
            db.played(traded, gameIn(week), hou);
        }
        line(gameIn(15), "-10.0", "50.0"); // Houston 30
        line(gameIn(14), null, null);
        line(gameIn(13), "10.0", "40.0"); // Houston 15
        run();

        double twoBack = Math.pow(0.5, 2 / 4.0);
        assertThat(((Line) signal(traded, LINE).inputs()).recentTeamPoints())
                .isEqualTo((30 + 15 * twoBack) / (1 + twoBack), within(1e-12));
    }

    /** He ran his routes and caught nothing. The projection counts that game, so this does. */
    @Test
    void aGameWithSnapsAndNoStatsIsOneHePlayed() {
        db.jdbc.update("DELETE FROM player_game_stats WHERE player_id = ? AND week = 15", smith);
        line(gameIn(15), "10.0", "50.0");
        run();

        double twoBack = Math.pow(0.5, 1 / 4.0) + Math.pow(0.5, 2 / 4.0);
        assertThat(((Line) signal(smith, LINE).inputs()).recentTeamPoints())
                .isEqualTo((30 + 23 * twoBack) / (1 + twoBack), within(1e-12));
        assertThat(signal(smith, BACK)).isNull();
    }

    /** Week 18 of last season is older than week 13 of this one. His usual numbers have no playoff games in them. */
    @Test
    void lastSeasonsGamesAreHisOldestAndItsPlayoffsCountForNothing() {
        for (String[] old : new String[][] {{"18", "REG", "10.0", "50.0"}, {"19", "WC", "20.0", "60.0"}}) {
            long last = db.game(2025, Integer.parseInt(old[0]), old[1], phi, hou, SUNDAY.minus(Duration.ofDays(350)));
            line(last, old[2], old[3]);
            db.played(smith, last, phi);
            typical(smith, last);
        }
        line(game, "-7.0", "36.5");
        run();

        double newer = 1 + Math.pow(0.5, 1 / 4.0) + Math.pow(0.5, 2 / 4.0);
        double oldest = Math.pow(0.5, 3 / 4.0);
        assertThat(((Line) only(smith).inputs()).recentTeamPoints())
                .isEqualTo((23 * newer + 30 * oldest) / (newer + oldest), within(1e-12));
    }

    /** The league sets some late kickoffs days before. Until then the game has not been played either. */
    @Test
    void aGameWithNoKickoffTimeYetHasItsSignals() {
        line(game, "-7.0", "36.5");
        db.jdbc.update("UPDATE games SET kickoff_at = NULL WHERE id = ?", game);
        run();
        assertDue(only(smith), 14.75, 23);
    }

    @ParameterizedTest
    @CsvSource(value = {"null, 43.0", "3.0, null", "null, null"}, nullValues = "null")
    void aLineThatIsNotOutIsSaidAndStopsNothingElse(String spread, String total) {
        line(game, spread, total);
        roof("outdoors");
        forecast(20, 5, 0);
        run();

        assertThat(signal(smith, LINE)).isEqualTo(
                new PlayerSignal(smith, game, LINE, null, Skipped.NO_LINE, null));
        assertThat(signal(smith, WEATHER).multiplier()).isEqualTo(1 + effects("WR").cold(), within(1e-12));
    }

    // ---- the weather -----------------------------------------------------------------

    @Test
    void theForecastCountsWhereItReachesTheField() {
        roof("outdoors");
        forecast(31, 18, 40);
        run();

        PlayerSignal weather = signal(smith, WEATHER);
        assertThat(weather.multiplier())
                .isEqualTo(1 + effects("WR").wind15() + 0.4 * effects("WR").wet(), within(1e-12));
        assertThat(weather.inputs()).isEqualTo(new Weather(31, 18, 40, issued));
    }

    /** A null is a value nobody gave, on its way in and on its way out. */
    @Test
    void aForecastWithAValueMissingCountsForWhatItHas() {
        roof("outdoors");
        forecast(null, 18, null);
        run();

        assertThat(signal(smith, WEATHER).multiplier()).isEqualTo(1 + effects("WR").wind15(), within(1e-12));
        assertThat(signal(smith, WEATHER).inputs())
                .isEqualTo(new Weather(null, 18, null, issued));
    }

    /** A calm, mild, dry day does nothing. A calm day nobody has forecast is a different thing. */
    @Test
    void mildWeatherHasNoRowAndAnUnknownOneSaysSo() {
        roof("outdoors");
        forecast(58, 0, 0);
        run();
        assertThat(signals(smith)).isEmpty();

        forecast(null, null, null);
        run();
        assertThat(only(smith).skipped()).as("a forecast of nothing").isEqualTo(Skipped.NO_FORECAST);

        forecast(20, 25, 100);
        db.jdbc.update("UPDATE games SET kickoff_at = kickoff_at + interval '1 day' WHERE id = ?", game);
        run();
        assertThat(only(smith)).as("moved, so that forecast is for another day").isEqualTo(
                new PlayerSignal(smith, game, WEATHER, null, Skipped.NO_FORECAST, null));
    }

    /** Owner decision 2026-12-23: under a moving roof the weather counts once the roof is known to be open. */
    @Test
    void aMovingRoofCountsForNothingUntilItIsKnownOpen() {
        db.jdbc.update("UPDATE games SET stadium_id = 'HOU00', roof = NULL WHERE id = ?", game);
        forecast(20, 25, 100);
        run();
        assertThat(only(smith)).isEqualTo(
                new PlayerSignal(smith, game, WEATHER, null, Skipped.ROOF_UNKNOWN, null));

        roof("closed");
        run();
        assertThat(signals(smith)).isEmpty();

        roof("open");
        run();
        assertThat(only(smith).multiplier()).isLessThan(0.9);
    }

    @Test
    void aGameAbroadHasNoForecastWhateverItsRoof() {
        db.jdbc.update("UPDATE games SET location = 'Neutral', stadium_id = NULL WHERE id = ?", game);
        for (String roof : new String[] {"outdoors", "dome", null}) {
            roof(roof);
            run();
            assertThat(only(smith).skipped()).as("roof " + roof).isEqualTo(Skipped.NO_FORECAST);
        }
    }

    // ---- his first game back ---------------------------------------------------------

    @ParameterizedTest
    @CsvSource(value = {"ACT, Out, OUT", "ACT, Doubtful, DOUBTFUL", "INA, Questionable, QUESTIONABLE",
            "RES, null, RESERVE"}, nullValues = "null")
    void aPlayerWhoMissedHisTeamsLastGameHurtIsBack(String roster, String reported, AvailabilityStatus status) {
        missed(smith, 15);
        db.roster(2026, 15, smith, phi, roster);
        report(15, smith, reported);
        db.roster(2026, 16, smith, phi, "ACT");
        run();

        PlayerSignal back = only(smith);
        assertThat(back.signal()).isEqualTo(BACK);
        assertThat(back.multiplier()).isEqualTo(1 + effects("WR").back(), within(1e-12));
        assertThat(back.inputs()).isEqualTo(new Back(15, status));
    }

    /** Sat out healthy, on the practice squad, or with another team: he was not hurt, so he is not back from it. */
    @Test
    void missingAGameIsNotEnough() {
        missed(smith, 15);
        run();
        assertThat(signals(smith)).as("healthy").isEmpty();

        db.roster(2026, 15, smith, phi, "DEV");
        report(15, smith, "Out");
        run();
        assertThat(signals(smith)).as("practice squad").isEmpty();

        db.projected(2026, 16, db.player("Nico Collins", "WR", hou), game, hou, 14, 3);
        db.roster(2026, 15, smith, hou, "ACT");
        run();
        assertThat(signals(smith)).as("another team's").isEmpty();
    }

    /** On 2026-12-25, 66 of the 81 the job had coming back were still on a reserve list. Doubtful may yet play. */
    @ParameterizedTest
    @CsvSource(value = {"RES, null, false", "ACT, Out, false", "ACT, Doubtful, true", "ACT, null, true"},
            nullValues = "null")
    void aPlayerWhoIsStillOutIsNotBack(String roster, String reported, boolean back) {
        missed(smith, 15);
        report(15, smith, "Out");
        db.roster(2026, 16, smith, phi, roster);
        report(16, smith, reported);
        run();
        assertThat(signals(smith)).hasSize(back ? 1 : 0);
    }

    /** The bye is not a game he missed. The one before it was. */
    @Test
    void theGameThatCountsIsTheLastOneHisTeamPlayed() {
        missed(smith, 14);
        report(14, smith, "Out");
        run();
        assertThat(signals(smith)).as("back since week 15").isEmpty();

        db.delist(gameIn(15));
        run();
        assertThat(signal(smith, BACK).inputs()).isEqualTo(new Back(14, AvailabilityStatus.OUT));
    }

    /** Nobody is back from last season, and nothing is missing either. */
    @Test
    void inHisTeamsFirstGameOfTheSeasonNobodyIsBack() {
        db.game(2025, 15, phi, hou, SUNDAY.minus(Duration.ofDays(371)));
        for (int week = 13; week <= 15; week++) {
            db.delist(gameIn(week));
        }
        run();
        assertThat(signal(smith, BACK)).isNull();
    }

    /** Whether he missed it is not known until all of it is in, and a late file is not a healthy player. */
    @ParameterizedTest
    @ValueSource(strings = {"DELETE FROM player_game_stats WHERE week = 15",
            "DELETE FROM player_game_appearances WHERE game_id = (SELECT id FROM games WHERE week = 15)",
            "DELETE FROM injury_report WHERE week = 15", "DELETE FROM roster_week WHERE week = 15"})
    void aLastGameThatIsNotAllStoredIsSaid(String missing) {
        missed(smith, 15);
        report(15, smith, "Out");
        db.jdbc.update(missing);
        run();

        assertThat(signal(smith, BACK)).isEqualTo(
                new PlayerSignal(smith, game, BACK, null, Skipped.LAST_GAME_UNKNOWN, null));
    }

    // ---- a missing teammate ----------------------------------------------------------

    @Test
    void theManBehindAStarterWhoIsOutGetsHisWork() {
        long barkley = player("Saquon Barkley", "RB", 15);
        long bigsby = player("Tank Bigsby", "RB", 5);
        for (String out : new String[] {"OUT", "DOUBTFUL", "RESERVE"}) {
            call(barkley, out, "NONE", bigsby);
            run();
            assertThat(only(bigsby).inputs()).isEqualTo(
                    new Teammate(barkley, "Saquon Barkley", "RB", AvailabilityStatus.valueOf(out)));
            assertThat(only(bigsby).multiplier()).isEqualTo(
                    InjuryOdds.nextManMultiplier(injuryRates, "RB", 5, 15).orElseThrow(), within(1e-12));
            assertThat(signals(barkley)).isEmpty();
        }
        for (String mayPlay : new String[] {"QUESTIONABLE", "PRACTICE", "CLEARED"}) {
            call(barkley, mayPlay, "LIMITED", bigsby);
            run();
            assertThat(signals(bigsby)).as(mayPlay).isEmpty();
        }
    }

    /** Owner decision 2026-12-24: nothing was tested behind a starter who is only on injured reserve. */
    @Test
    void aStarterOnlyOnReserveMovesNobody() {
        long barkley = player("Saquon Barkley", "RB", 15);
        long bigsby = player("Tank Bigsby", "RB", 5);
        call(barkley, "RESERVE", null, bigsby);
        run();
        assertThat(signals(bigsby)).isEmpty();

        call(barkley, "OUT", null, bigsby);
        run();
        assertThat(only(bigsby).signal()).as("hurt since the report").isEqualTo(TEAMMATE);
    }

    /** The starter may play, so it is the second man's work that is going, not his. */
    @Test
    void behindTwoHurtMenItIsTheOneWhoIsOutThatCounts() {
        long barkley = player("Saquon Barkley", "RB", 15);
        long bigsby = player("Tank Bigsby", "RB", 9);
        long shipley = player("Will Shipley", "RB", 4);
        call(barkley, "QUESTIONABLE", "LIMITED", shipley);
        call(bigsby, "OUT", "NONE", shipley);
        run();
        assertThat(only(shipley).multiplier()).isEqualTo(
                InjuryOdds.nextManMultiplier(injuryRates, "RB", 4, 9).orElseThrow(), within(1e-12));

        // Out too, but hurt since the report. InjuryCallJob counts from the man who is on it.
        call(barkley, "OUT", null, shipley);
        run();
        assertThat(((Teammate) only(shipley).inputs()).playerId()).isEqualTo(bigsby);
    }

    /** Level, it is the smaller id: InjuryCallJob's order, so the two pages show one number. */
    @ParameterizedTest
    @CsvSource({"15, 9, Saquon Barkley", "9, 15, Tank Bigsby", "9, 9, Saquon Barkley"})
    void behindTwoMenWhoAreOutItIsTheOneWithMoreUsualPoints(double his, double other, String counts) {
        long barkley = player("Saquon Barkley", "RB", his);
        long bigsby = player("Tank Bigsby", "RB", other);
        long shipley = player("Will Shipley", "RB", 4);
        call(bigsby, "OUT", "NONE", shipley);
        call(barkley, "OUT", "NONE", shipley);
        run();
        assertThat(((Teammate) only(shipley).inputs()).name()).isEqualTo(counts);
    }

    /** No real back has 80 usual points. The rule is the backtest's: with nothing to gain he is a teammate again. */
    @Test
    void aNextManWithNothingToGainStillLosesHisQuarterback() {
        long barkley = player("Saquon Barkley", "RB", 7);
        long bigsby = player("Tank Bigsby", "RB", 80);
        assertThat(InjuryOdds.nextManMultiplier(injuryRates, "RB", 80, 7)).hasValue(1);
        call(barkley, "OUT", "NONE", bigsby);
        call(hurts, "OUT", "NONE", null);
        run();
        assertThat(((Teammate) signal(bigsby, TEAMMATE).inputs()).playerId()).isEqualTo(hurts);
        assertThat(signal(bigsby, TEAMMATE).multiplier()).isEqualTo(1 + effects("RB").quarterbackOut(), within(1e-12));
        assertThat(signal(bigsby, ROLE)).as("the job is still his own").isNotNull();
    }

    /** Everyone he throws or hands the ball to. The man behind him gets his work instead, and he gets nothing. */
    @Test
    void aQuarterbackWhoIsOutMovesHisTeammates() {
        long mckee = player("Tanner McKee", "QB", 6);
        long brown = player("A.J. Brown", "WR", 6);
        long texan = db.player("Nico Collins", "WR", hou);
        db.projected(2026, 16, texan, game, hou, 14, 3);
        call(hurts, "DOUBTFUL", "NONE", mckee);
        call(smith, "OUT", "NONE", brown);
        run();

        Teammate hisQuarterback = new Teammate(hurts, "Jalen Hurts", "QB", AvailabilityStatus.DOUBTFUL);
        assertThat(only(brown).inputs()).as("and no number for a receiver behind a receiver").isEqualTo(hisQuarterback);
        assertThat(only(brown).multiplier()).isEqualTo(1 + effects("WR").quarterbackOut(), within(1e-12));
        assertThat(only(mckee).inputs()).isEqualTo(hisQuarterback);
        assertThat(only(mckee).multiplier()).isEqualTo(
                InjuryOdds.nextManMultiplier(injuryRates, "QB", 6, 20).orElseThrow(), within(1e-12));
        assertThat(signals(hurts)).isEmpty();
        assertThat(signal(texan, TEAMMATE)).as("the other team's").isNull();
    }

    /** He threw the most in all three, and was traded to Houston and hurt there. Nobody here is without him. */
    @Test
    void aQuarterbackWhoHasLeftIsNobodysMissingQuarterback() {
        db.moveTo(hurts, hou);
        db.jdbc.update("UPDATE player_week_projection SET team_id = ? WHERE player_id = ?", hou, hurts);
        long texan = db.player("Nico Collins", "WR", hou);
        db.projected(2026, 16, texan, game, hou, 14, 3);
        call(hurts, "OUT", "NONE", null);
        run();
        assertThat(signals(smith)).isEmpty();
        assertThat(signal(texan, TEAMMATE)).as("he never threw for them").isNull();
    }

    /** Hurts threw the most in two of three. McKee starting last week does not make McKee the regular. */
    @Test
    void theRegularQuarterbackIsWhoThrewTheMostInTheMostOfTheLastGames() {
        long mckee = player("Tanner McKee", "QB", 8);
        threw(mckee, 15, 60);
        call(mckee, "OUT", "NONE", null);
        run();
        assertThat(signals(smith)).as("the backup is out").isEmpty();

        call(hurts, "OUT", "NONE", null);
        run();
        assertThat(((Teammate) only(smith).inputs()).playerId()).isEqualTo(hurts);
    }

    /**
     * Two starts each, and McKee's are the newer. Week 18 of last season is older than week 13 of this one, and
     * the playoffs Hurts threw in after it don't count.
     */
    @Test
    void theNewestGamesSayWhoTheRegularIs() {
        long mckee = player("Tanner McKee", "QB", 8);
        threw(mckee, 14, 60);
        threw(mckee, 15, 60);
        for (String[] old : new String[][] {{"18", "REG"}, {"19", "WC"}, {"20", "DIV"}}) {
            long last = db.game(2025, Integer.parseInt(old[0]), old[1], phi, hou, SUNDAY.minus(Duration.ofDays(350)));
            db.stats(hurts, last, phi, new double[StatKey.COUNT], 30, 0, 0);
        }
        call(hurts, "OUT", "NONE", null);
        run();
        assertThat(signals(smith)).isEmpty();

        call(mckee, "OUT", "NONE", null);
        run();
        assertThat(((Teammate) only(smith).inputs()).playerId()).isEqualTo(mckee);
    }

    /** McKee threw the most in the newest of eight, and Hurts in the next one and the oldest. */
    @Test
    void eightGamesSayWhoTheRegularIsAndADroppedOneIsNotOneOfThem() {
        long mckee = player("Tanner McKee", "QB", 8);
        threw(mckee, 15, 60);
        missed(mckee, 13);
        missed(hurts, 13);
        for (int week = 8; week <= 12; week++) {
            db.game(2026, week, phi, hou, SUNDAY.minus(Duration.ofDays(7L * (16 - week))));
        }
        threw(hurts, 8, 30);
        db.delist(db.game(2026, 15, hou, phi, SUNDAY.minus(Duration.ofDays(6))));
        call(hurts, "OUT", "NONE", null);
        run();
        assertThat(((Teammate) only(smith).inputs()).playerId()).isEqualTo(hurts);
    }

    /** A regular quarterback with few usual points who is popular enough to be listed has a status and no odds. */
    @Test
    void aQuarterbackListedWithoutOddsIsOutIfHisTeamSaysSo() {
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 50 WHERE player_id = ?", hurts);
        call(hurts, "QUESTIONABLE", "NONE", null);
        for (String status : new String[] {"QUESTIONABLE", null, "OUT"}) {
            db.jdbc.update("UPDATE player_week_call SET reason = 'LOW_USUAL', odds = NULL, status = ?"
                    + " WHERE player_id = ?", status, hurts);
            run();
            assertThat(signals(smith)).as("listed " + status).hasSize("OUT".equals(status) ? 1 : 0);
        }
        assertThat(only(smith).inputs())
                .isEqualTo(new Teammate(hurts, "Jalen Hurts", "QB", AvailabilityStatus.OUT));
    }

    /** No calls at all is a job that has not run, never a week without injuries. */
    @Test
    void aWeekWithNoCallsSaysNobodyKnowsWhoIsOut() {
        db.jdbc.update("DELETE FROM player_week_call");
        run();
        for (long player : List.of(hurts, smith)) {
            assertThat(only(player)).isEqualTo(
                    new PlayerSignal(player, game, TEAMMATE, null, Skipped.INJURIES_UNKNOWN, null));
        }
    }

    // ---- his own past games ----------------------------------------------------------

    /** 90%, 80% and 60% of the snaps, and chances worth 15, 12 and 9 points a game to a 12-point receiver. */
    @Test
    void aRoleIsHisSnapsWhatHasChangedAndWhatHisChancesWereWorth() {
        role(smith, 15, 90, 10, typicalEpa(smith), 15);
        role(smith, 14, 80, 10, typicalEpa(smith), 12);
        role(smith, 13, 60, 10, typicalEpa(smith), 9);
        run();

        double back = Math.pow(0.5, 1 / 4.0);
        double twoBack = Math.pow(0.5, 2 / 4.0);
        double snaps = (0.9 + 0.8 * back + 0.6 * twoBack) / (1 + back + twoBack);
        double chances = (15 + 12 * back + 9 * twoBack) / (1 + back + twoBack) / 12;
        double typical = effects("WR").snaps().start() + 12 * effects("WR").snaps().perPoint();
        assertThat(only(smith).signal()).isEqualTo(ROLE);
        Role role = (Role) only(smith).inputs();
        assertThat(role.snapShare()).isEqualTo(snaps, within(1e-12));
        assertThat(role.typicalSnapShare()).isEqualTo(typical, within(1e-12));
        assertThat(role.snapChange()).as("85% in the last two").isEqualTo(0.25, within(1e-12));
        assertThat(role.chancesRatio()).isEqualTo(chances, within(1e-12));
        assertThat(only(smith).multiplier()).isEqualTo(1 + effects("WR").snaps().effect() * (snaps - typical)
                + effects("WR").snapChange().effect() * 0.25 + effects("WR").chances().effect() * (chances - 1),
                within(1e-12));
    }

    /** He plays all of them unless he is hurt or it is a rout, so they say nothing about him. */
    @Test
    void aQuarterbacksSnapsAreNotPartOfHisRole() {
        for (int week = 13; week <= 15; week++) {
            role(hurts, week, 60 + week, 10, typicalEpa(hurts), 25);
        }
        run();
        assertThat(only(hurts).multiplier()).isEqualTo(1 + effects("QB").chances().effect() * 0.25, within(1e-12));
        Role role = (Role) only(hurts).inputs();
        assertThat(role.chancesRatio()).isEqualTo(1.25, within(1e-12));
        assertThat(role).extracting(Role::snapShare, Role::typicalSnapShare, Role::snapChange).containsOnlyNulls();
    }

    /** Over his plays, not over his games: the one with 20 of them counts for more. */
    @Test
    void hisEpaIsWhatEachPlayOfHisAdded() {
        double snaps = 100 * effects("WR").snaps().typical(12);
        role(smith, 15, snaps, 20, 16, 12);
        role(smith, 14, snaps, 0, 0, 12);
        role(smith, 13, snaps, 5, -1, 12);
        run();

        double twoBack = Math.pow(0.5, 2 / 4.0);
        double perPlay = (16 - twoBack) / (20 + 5 * twoBack);
        double typical = effects("WR").epa().start() + 12 * effects("WR").epa().perPoint();
        assertThat(only(smith).signal()).isEqualTo(EPA);
        assertThat(((Epa) only(smith).inputs()).perPlay()).isEqualTo(perPlay, within(1e-12));
        assertThat(((Epa) only(smith).inputs()).typical()).isEqualTo(typical, within(1e-12));
        assertThat(only(smith).multiplier())
                .isEqualTo(1 + effects("WR").epa().effect() * (perPlay - typical), within(1e-12));
    }

    /** A receiver who only blocks has a role. Nobody can say how good his plays were, and nothing is missing. */
    @Test
    void aPlayerWithNoPlaysHasNoEpa() {
        for (int week = 13; week <= 15; week++) {
            role(smith, week, 95, 0, 0, 12);
        }
        run();
        assertThat(only(smith).signal()).isEqualTo(ROLE);
    }

    /** The snaps, the plays and the expected stats come from three files, and each can be a day late. */
    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "UPDATE player_game_role SET snap_pct = NULL WHERE game_id = ? | GAMES_UNKNOWN | ",
            "UPDATE player_game_role SET plays = 0 WHERE game_id = ? | | GAMES_UNKNOWN",
            "DELETE FROM player_game_role WHERE game_id = ? | GAMES_UNKNOWN | GAMES_UNKNOWN",
            "DELETE FROM player_game_expected_stats WHERE game_id = ? | GAMES_UNKNOWN | "})
    void aGameWhoseNumbersAreNotInIsSaid(String missing, Skipped role, Skipped epa) {
        db.jdbc.update(missing, gameIn(15));
        run();
        assertThat(signal(smith, ROLE)).isEqualTo(
                role == null ? null : new PlayerSignal(smith, game, ROLE, null, role, null));
        assertThat(signal(smith, EPA)).isEqualTo(
                epa == null ? null : new PlayerSignal(smith, game, EPA, null, epa, null));

        missed(smith, 15);
        run();
        assertThat(signal(smith, ROLE)).as("he did not play in it").isNull();
        assertThat(signal(smith, EPA)).isNull();
    }

    /** Others in the game have a row and he has none: he was thrown nothing, and nobody counted his snaps. */
    @Test
    void aPlayerWithNoRowInAGameThatIsInHadNoChances() {
        db.jdbc.update("DELETE FROM player_game_role WHERE player_id = ? AND game_id = ?", smith, gameIn(15));
        db.jdbc.update("DELETE FROM player_game_expected_stats WHERE player_id = ? AND game_id = ?", smith, gameIn(15));
        run();

        double older = Math.pow(0.5, 1 / 4.0) + Math.pow(0.5, 2 / 4.0);
        Role role = (Role) only(smith).inputs();
        assertThat(role.chancesRatio()).isEqualTo(older / (1 + older), within(1e-12));
        assertThat(role.snapShare()).as("from the other two").isEqualTo(role.typicalSnapShare(), within(1e-4));
        assertThat(role.snapChange()).as("nothing to compare two games with").isNull();
    }

    /** His own numbers are from the job he has had, and the next man's number is about the one he is getting. */
    @Test
    void theNextManHasNoRoleOrEpaOfHisOwn() {
        long barkley = player("Saquon Barkley", "RB", 15);
        long bigsby = player("Tank Bigsby", "RB", 5);
        role(bigsby, 15, 80, 10, 9, 11);
        call(barkley, "QUESTIONABLE", "LIMITED", bigsby);
        run();
        assertThat(signals(bigsby)).extracting(PlayerSignal::signal).containsExactlyInAnyOrder(ROLE, EPA);

        call(barkley, "OUT", "NONE", bigsby);
        run();
        assertThat(only(bigsby).signal()).isEqualTo(TEAMMATE);
    }

    /** What he gains can be too little to have a row. He is the next man all the same. */
    @Test
    void theNextManHasNoneEvenWhenHisNumberIsTooSmallToSay() {
        InjuryRates.NextMan fit = injuryRates.nextMan().get("RB");
        double usual = (fit.start() + 7 * fit.starter() - rates.smallest() / 2) / (1 - fit.his());
        long barkley = player("Saquon Barkley", "RB", 7);
        long bigsby = player("Tank Bigsby", "RB", usual);
        assertThat(InjuryOdds.nextManMultiplier(injuryRates, "RB", usual, 7).orElseThrow()).as("half a tenth").isGreaterThan(1);
        role(bigsby, 15, 100, 10, 9, 20);
        call(barkley, "OUT", "NONE", bigsby);
        run();
        assertThat(signals(bigsby)).isEmpty();
    }

    /** The effects are shares of his usual points, and under one there is next to nothing to take a share of. */
    @Test
    void underOneUsualPointThereIsNoRoleOrEpa() {
        for (double usual : new double[] {0.9, 1}) {
            long receiver = player("Receiver " + usual, "WR", usual);
            for (int week = 13; week <= 15; week++) {
                role(receiver, week, 100, 10, 30, 9);
            }
            run();
            assertThat(signals(receiver)).hasSize(usual < 1 ? 0 : 2);
        }
    }

    // ---- what is kept, and for how long ----------------------------------------------

    /** A 6% cut is 0.7 of a 12-point receiver and 0.06 of a one-point one. */
    @Test
    void aSignalWorthUnderATenthOfAPointHasNoRow() {
        long fifthReceiver = player("Fifth Receiver", "WR", 1);
        roof("outdoors");
        forecast(58, 18, 0);
        run();
        assertThat(only(smith).signal()).isEqualTo(WEATHER);
        assertThat(signals(fifthReceiver)).isEmpty();
    }

    /** The effects were fitted and tested on players with three games or more. */
    @Test
    void aPlayerWithUnderThreeGamesHasNoSignals() {
        db.jdbc.update("UPDATE player_week_projection SET games_used = 2 WHERE player_id = ?", smith);
        line(game, "-7.0", "36.5");
        run();
        assertThat(signals(smith)).isEmpty();
        assertThat(signals(hurts)).isNotEmpty();
    }

    @Test
    void aPlayerWhoseGameHasKickedOffIsLockedAndNeverWrittenAgain() {
        line(game, "-7.0", "36.5");
        run();
        PlayerSignal before = only(smith);
        line(game, "-20.0", "40.0");

        assertThat(run(SUNDAY)).isEqualTo(new WeekSignalJob.Run(2026, 16, 0, 0, 2));
        assertThat(only(smith)).isEqualTo(before);
        assertThat(lockedAt(smith)).isEqualTo(SUNDAY);

        // Moved to Monday after it was locked: what was said before Sunday stands, and the run still works.
        db.jdbc.update("UPDATE games SET kickoff_at = ? WHERE id = ?",
                SUNDAY.plus(Duration.ofDays(1)).atOffset(ZoneOffset.UTC), game);
        long late = player("Late Receiver", "WR", 12);
        run(SUNDAY.plusSeconds(60));
        assertThat(only(smith)).isEqualTo(before);
        assertThat(((Line) only(late).inputs()).teamPoints()).isEqualTo(10);
        assertThat(repository.forWeek(WEEK_16, PROVIDER).asOf()).as("the newest").isEqualTo(SUNDAY.plusSeconds(60));
    }

    @Test
    void runningItAgainChangesNothingAndANewLineReplacesTheOld() {
        line(game, "-7.0", "36.5");
        run();
        var first = db.jdbc.queryForList("SELECT * FROM player_week_signal ORDER BY player_id, signal");
        run();
        assertThat(db.jdbc.queryForList("SELECT * FROM player_week_signal ORDER BY player_id, signal"))
                .isEqualTo(first);

        line(game, "-7.0", "40.5");
        run();
        assertThat(((Line) only(smith).inputs()).teamPoints()).isEqualTo(16.75);

        line(game, "3.0", "43.0");
        run();
        assertThat(signals(smith)).as("back to what it always is").isEmpty();
    }

    /** Its week has no other game, so the job is on week 17 by then and rewrites only that. */
    @Test
    void aGameThatLeavesTheScheduleTakesItsOpenSignalsWithIt() {
        line(game, "-7.0", "36.5");
        run();
        db.delist(game);
        db.game(2026, 17, hou, phi, SUNDAY.plus(Duration.ofDays(7)));
        assertThat(run()).isEqualTo(new WeekSignalJob.Run(2026, 17, 0, 0, 0));
        assertThat(db.jdbc.queryForList("SELECT * FROM player_week_signal")).isEmpty();
    }

    @Test
    void afterTheLastWeekThereIsNothingToDo() {
        line(game, "-7.0", "36.5");
        run();
        assertThat(run(SUNDAY.plus(Duration.ofDays(5)))).isEqualTo(new WeekSignalJob.Run(2026, null, 0, 0, 2));
    }

    /** The projection job has not run for the week, or a player it projected has since been listed at fullback. */
    @Test
    void nobodyToWorkOutIsNotAnError() {
        db.jdbc.update("UPDATE players SET position = 'FB' WHERE id = ?", smith);
        assertThat(run().projected()).isEqualTo(1);
        assertThat(signals(smith)).isEmpty();

        db.jdbc.update("DELETE FROM player_week_projection");
        assertThat(run()).isEqualTo(new WeekSignalJob.Run(2026, 16, 0, 0, 0));
    }

    /** Every reason at once. A tight end has his own effects, and missing his quarterback is not one. */
    @Test
    void oneManCanHaveAllSix() {
        long goedert = player("Dallas Goedert II", "TE", 10);
        line(game, "-7.0", "36.5");
        roof("outdoors");
        forecast(31, 18, 40);
        for (long player : List.of(smith, goedert)) {
            missed(player, 15);
            report(15, player, "Out");
            role(player, 14, 100, 10, 9, 20);
        }
        call(hurts, "OUT", "NONE", null);
        run();

        assertThat(signals(smith)).extracting(PlayerSignal::signal).containsExactlyInAnyOrder(WeekSignal.values());
        assertThat(signals(goedert)).extracting(PlayerSignal::signal)
                .containsExactlyInAnyOrder(LINE, WEATHER, BACK, ROLE, EPA);
    }

    /** Signals multiply one method's stat lines, so another method has none, and none is not "worked out". */
    @Test
    void signalsBelongToTheMethodWhoseLinesTheyMultiply() {
        line(game, "-7.0", "36.5");
        run();
        assertThat(repository.forWeek(WEEK_16, PROVIDER).asOf()).isEqualTo(FRIDAY);
        assertThat(repository.forWeek(WEEK_16, "another-method-v1"))
                .isEqualTo(new WeekSignalRepository.Week(Map.of(), null));
    }

    // ---- the small print ---------------------------------------------------------------

    private WeekSignalJob.Run run() {
        return run(FRIDAY);
    }

    private WeekSignalJob.Run run(Instant now) {
        return new WeekSignalJob(db.jdbc, db.transaction, new TargetWeekResolver(db.jdbc),
                new GameQueryRepository(db.jdbc), new AvailabilityService(db.jdbc), db.regularQuarterbacks(),
                new ScoringProfiles(db.jdbc, new RulesetJson(JsonMapper.shared()), new RulesetValidator()),
                new ProjectionProperties(PROVIDER, true), repository, rates, injuryRates,
                Clock.fixed(now, ZoneOffset.UTC)).run(2026);
    }

    private Effects effects(String position) {
        return rates.of(position);
    }

    private List<PlayerSignal> signals(long player) {
        return repository.forWeek(WEEK_16, PROVIDER).byPlayer().getOrDefault(player, List.of());
    }

    /** Within a rounding error: the weights are powers, and {@code Math.pow}'s last digit depends on the machine. */
    private static void assertDue(PlayerSignal line, double teamPoints, double recentTeamPoints) {
        Line inputs = (Line) line.inputs();
        assertThat(inputs.teamPoints()).isEqualTo(teamPoints);
        assertThat(inputs.recentTeamPoints()).isEqualTo(recentTeamPoints, within(1e-12));
    }

    private PlayerSignal only(long player) {
        assertThat(signals(player)).hasSize(1);
        return signals(player).getFirst();
    }

    /** Null for none. */
    private PlayerSignal signal(long player, WeekSignal signal) {
        return signals(player).stream().filter(s -> s.signal() == signal).findFirst().orElse(null);
    }

    private Instant lockedAt(long player) {
        return db.jdbc.queryForObject("SELECT locked_at FROM player_week_signal WHERE player_id = ?",
                java.sql.Timestamp.class, player).toInstant();
    }

    /** An Eagle who played all three games, and is projected for this one. */
    private long player(String name, String position, double points) {
        long id = db.player(name, position, phi);
        db.projected(2026, 16, id, game, phi, points, 3);
        for (int week = 13; week <= 15; week++) {
            db.roster(2026, week, id, phi, "ACT");
            if ("QB".equals(position)) {
                threw(id, week, points > 10 ? 30 : 1);
            } else {
                db.played(id, gameIn(week), phi);
            }
            db.appearance(id, gameIn(week), phi, 50);
            typical(id, gameIn(week));
        }
        return id;
    }

    /** One game that says nothing new about him. */
    private void typical(long player, long game) {
        var him = db.jdbc.queryForMap("SELECT p.position, s.rec_yd / 10 AS usual FROM player_week_projection s"
                + " JOIN players p ON p.id = s.player_id WHERE s.player_id = ?", player);
        double usual = (Double) him.get("usual");
        role(player, game, 100 * Math.min(1, effects((String) him.get("position")).snaps().typical(usual)), 10,
                typicalEpa(player), usual);
    }

    /** On ten plays. */
    private double typicalEpa(long player) {
        var him = db.jdbc.queryForMap("SELECT p.position, s.rec_yd / 10 AS usual FROM player_week_projection s"
                + " JOIN players p ON p.id = s.player_id WHERE s.player_id = ?", player);
        return 10 * effects((String) him.get("position")).epa().typical((Double) him.get("usual"));
    }

    private void role(long player, int week, double snapPct, int plays, double epa, double chances) {
        role(player, gameIn(week), snapPct, plays, epa, chances);
    }

    /** @param chances what they were worth in Half PPR, as receiving yards */
    private void role(long player, long game, double snapPct, int plays, double epa, double chances) {
        db.jdbc.update("DELETE FROM player_game_role WHERE player_id = ? AND game_id = ?", player, game);
        db.jdbc.update("DELETE FROM player_game_expected_stats WHERE player_id = ? AND game_id = ?", player, game);
        db.jdbc.update("INSERT INTO player_game_role (player_id, game_id, snap_pct, plays, epa) VALUES (?, ?, ?, ?, ?)",
                player, game, snapPct, plays, epa);
        db.jdbc.update("INSERT INTO player_game_expected_stats (player_id, game_id, pass_yd, pass_td, pass_int, pass_2pt,"
                + " rush_yd, rush_td, rush_2pt, rec, rec_yd, rec_td, rec_2pt) VALUES (?, ?, 0, 0, 0, 0, 0, 0, 0, 0, ?, 0, 0)",
                player, game, 10 * chances);
    }

    private void threw(long quarterback, int week, int passes) {
        db.jdbc.update("DELETE FROM player_game_stats WHERE player_id = ? AND week = ?", quarterback, week);
        db.stats(quarterback, gameIn(week), phi, new double[StatKey.COUNT], passes, 0, 0);
    }

    private void missed(long player, int week) {
        db.jdbc.update("DELETE FROM player_game_stats WHERE player_id = ? AND week = ?", player, week);
        db.jdbc.update("DELETE FROM player_game_appearances WHERE player_id = ? AND game_id = ?", player, gameIn(week));
    }

    private void report(int week, long player, String status) {
        db.practiced(2026, week, player, phi, null, status, "Knee");
    }

    /** What the injury job said of him this week, replacing anything it said before. */
    private void call(long player, String reason, String practice, Long next) {
        db.jdbc.update("DELETE FROM player_week_call WHERE player_id = ?", player);
        db.jdbc.update("""
                INSERT INTO player_week_call (season, week, player_id, game_id, team_id, rates, body_part, practice,
                                              reason, odds, cases, plays_multiplier, next_player_id, next_hurt,
                                              generated_at)
                VALUES (2026, 16, ?, ?, ?, 'injury-odds-v1', 'KNEE', ?, ?, 0, 0, 1, ?, ?, now())
                """, player, game, phi, practice, reason, next, next == null ? null : false);
    }

    private long gameIn(int week) {
        return db.jdbc.queryForObject("SELECT id FROM games WHERE season = 2026 AND week = ? AND home_team_id = ?",
                Long.class, week, phi);
    }

    private void line(long game, String spread, String total) {
        db.jdbc.update("UPDATE games SET spread_line = ?, total_line = ? WHERE id = ?",
                spread == null ? null : new BigDecimal(spread), total == null ? null : new BigDecimal(total), game);
    }

    private void roof(String roof) {
        db.jdbc.update("UPDATE games SET roof = ? WHERE id = ?", roof, game);
    }

    /** Newer than any before it, which stay: a forecast is a record. */
    private void forecast(Integer temp, Integer wind, Integer rain) {
        issued = issued.plusSeconds(60);
        db.jdbc.update("""
                INSERT INTO game_forecast (game_id, issued_at, kickoff_at, temp, wind, rain_chance, short_text,
                                           fetched_at)
                VALUES (?, ?, ?, ?, ?, ?, 'Rain', ?)
                """, game, issued.atOffset(ZoneOffset.UTC), SUNDAY.atOffset(ZoneOffset.UTC), temp, wind, rain,
                FRIDAY.atOffset(ZoneOffset.UTC));
    }
}
