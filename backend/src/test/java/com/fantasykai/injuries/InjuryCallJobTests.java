package com.fantasykai.injuries;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.scoring.RulesetJson;
import com.fantasykai.scoring.RulesetValidator;
import com.fantasykai.scoring.ScoringProfiles;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Who gets a call, what it says and when it stops changing, against a real database. Week 16 of 2026. */
class InjuryCallJobTests {

    private static final String FULL = "Full Participation in Practice";
    private static final String LIMITED = "Limited Participation in Practice";
    private static final String DNP = "Did Not Participate In Practice";

    /** 8:15 PM Eastern on the 24th, so already the 25th in UTC. */
    private static final Instant THURSDAY_NIGHT = Instant.parse("2026-12-25T01:15:00Z");
    private static final Instant SUNDAY = Instant.parse("2026-12-27T18:00:00Z");
    /** 8:05 PM Eastern on the 23rd, and 6:05 AM on the 24th. */
    private static final Instant WEDNESDAY_EVENING = Instant.parse("2026-12-24T01:05:00Z");
    private static final Instant THURSDAY_MORNING = Instant.parse("2026-12-24T11:05:00Z");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final InjuryRates rates = InjuryRates.load(InjuryRates.CURRENT);
    private int phi;
    private int hou;
    private long game;
    private long barkley;
    private long bigsby;
    private long shipley;

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
        game = db.game(2026, 16, phi, hou, THURSDAY_NIGHT);
        barkley = player("Saquon Barkley", "RB", 15);
        bigsby = player("Tank Bigsby", "RB", 5);
        shipley = player("Will Shipley", "RB", 3);
        chart("RB", null, barkley, bigsby, shipley);
    }

    @Test
    void aHurtPlayerGetsTheOddsOfHisLastPracticeAndTheManBehindHim() {
        db.practiced(2026, 16, barkley, phi, LIMITED, null, "Hamstring");

        InjuryCallJob.Run run = run(WEDNESDAY_EVENING);

        assertThat(run).isEqualTo(new InjuryCallJob.Run(2026, 16, 3, 1, 0));
        InjuryRates.Rate limited = rates.parts().get(BodyPart.HAMSTRING).limited();
        InjuryRates.NextMan fit = rates.nextMan().get("RB");
        assertThat(call(barkley)).containsEntry("reason", "PRACTICE").containsEntry("practice", "LIMITED")
                .containsEntry("odds", limited.rate()).containsEntry("cases", limited.cases())
                .containsEntry("injury", "Hamstring").containsEntry("body_part", "HAMSTRING")
                .containsEntry("plays_multiplier", 1.0).containsEntry("rates", "injury-odds-v1")
                .containsEntry("game_id", game).containsEntry("team_id", phi).containsEntry("locked_at", null)
                .containsEntry("next_player_id", bigsby).containsEntry("next_hurt", false);
        assertThat((Double) call(barkley).get("next_multiplier"))
                .isEqualTo((fit.start() + 5 * fit.his() + 15 * fit.starter()) / 5, within(1e-9));
    }

    @Test
    void theTeamsWordWins() {
        db.practiced(2026, 16, barkley, phi, FULL, "Out", "Knee");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "OUT").containsEntry("odds", 0.0);

        db.practiced(2026, 16, barkley, phi, LIMITED, "Questionable", "Knee");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "QUESTIONABLE")
                .containsEntry("odds", rates.questionable().limited().rate())
                .containsEntry("plays_multiplier", rates.questionableMultiplier());
    }

    /** Another player's status says the team has posted. Another team's says nothing. */
    @Test
    void aPlayerWithNoStatusIsClearedOnlyOnceHisOwnTeamHasPosted() {
        db.practiced(2026, 16, barkley, phi, LIMITED, null, "Knee");
        db.practiced(2026, 16, db.player("Texan", "LB", hou), hou, DNP, "Out", "Knee");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "PRACTICE");

        db.practiced(2026, 16, db.player("Eagle", "LB", phi), phi, DNP, "Out", "Knee");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "CLEARED").containsEntry("odds", rates.cleared().rate());
    }

    /**
     * Sleeper is all there is before the team's first report, and when a man is hurt after it: Jalen Coker,
     * 2026-12-24. The report without him does not make him healthy. Sleeper taking him off does.
     */
    @Test
    void aPlayerOnlySleeperListsIsTooEarlyToSayAndDoesNotGoMissing() {
        db.jdbc.update("UPDATE player_day SET injury_status = 'Questionable', injury_body_part = 'Calf'"
                + " WHERE player_id = ?", barkley);
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "NO_PRACTICE").containsEntry("odds", null)
                .containsEntry("injury", "Calf").containsEntry("body_part", "CALF");

        for (String othersStatus : new String[] {null, "Out"}) {
            db.practiced(2026, 16, db.player("Eagle " + othersStatus, "LB", phi), phi, DNP, othersStatus, "Knee");
            run(WEDNESDAY_EVENING);
            assertThat(call(barkley)).as("his team reported without him, others " + othersStatus)
                    .containsEntry("reason", "NO_PRACTICE").containsEntry("odds", null);
        }

        db.jdbc.update("UPDATE player_day SET injury_status = NULL WHERE player_id = ?", barkley);
        run(WEDNESDAY_EVENING);
        assertThat(calls()).isEmpty();
    }

    /** On Wednesday "Out" can still be last week's. On the day of the game it is the inactives. */
    @Test
    void sleeperRulesAPlayerOutOnTheDayOfTheGameOnly() {
        db.practiced(2026, 16, barkley, phi, LIMITED, "Questionable", "Knee");
        db.jdbc.update("UPDATE player_day SET injury_status = 'Out' WHERE player_id = ?", barkley);
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "QUESTIONABLE");

        chart(THURSDAY_MORNING, "RB", "Out", barkley, bigsby, shipley);
        run(THURSDAY_MORNING);
        assertThat(call(barkley)).containsEntry("reason", "OUT").containsEntry("odds", 0.0);
    }

    @Test
    void aPlayerOnInjuredReserveIsAtZeroAndTheNextManIsStillNamed() {
        db.roster(2026, 16, barkley, phi, "RES");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "RESERVE").containsEntry("odds", 0.0)
                .containsEntry("next_player_id", bigsby);
    }

    /**
     * Sleeper has him on injured reserve this evening and the roster not until morning. His team's report
     * without him does not mean he is healthy, and a practice before it does not give him a chance.
     */
    @Test
    void aPlayerJustPutOnInjuredReserveStaysOnTheList() {
        db.jdbc.update("UPDATE player_day SET injury_status = 'IR' WHERE player_id = ?", barkley);
        db.practiced(2026, 16, db.player("Eagle", "LB", phi), phi, DNP, null, "Knee");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "RESERVE").containsEntry("odds", 0.0);

        db.practiced(2026, 16, barkley, phi, LIMITED, null, "Neck");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "RESERVE");

        db.practiced(2026, 16, barkley, phi, LIMITED, "Questionable", "Neck");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).as("his team's word wins").containsEntry("reason", "QUESTIONABLE");
    }

    /** The rates were counted on players with three games and seven usual points, and speak for no others. */
    @Test
    void nobodyTheRatesWereNotCountedOnGetsACall() {
        db.practiced(2026, 16, bigsby, phi, DNP, "Out", "Knee");
        long twoGames = player("Two Games", "WR", 14);
        db.jdbc.update("UPDATE player_week_projection SET games_used = 2 WHERE player_id = ?", twoGames);
        db.practiced(2026, 16, twoGames, phi, DNP, "Out", "Knee");
        long cut = player("Practice Squad", "WR", 14);
        db.roster(2026, 16, cut, phi, "DEV");
        db.practiced(2026, 16, cut, phi, DNP, "Out", "Knee");

        run(WEDNESDAY_EVENING);
        assertThat(calls()).isEmpty();
    }

    /**
     * Jeremiyah Love, 2026 week 16: on injured reserve with an ankle, back at practice, 6.9 usual points and on
     * 79.9 percent of teams. He was missing. No odds, not even the zero a reserve list gives anyone else.
     */
    @Test
    void aPopularPlayerUnderSevenUsualPointsIsListedWithoutOdds() {
        long love = popular("Jeremiyah Love", "RB", 6.9, "79.9");
        db.roster(2026, 16, love, phi, "RES");
        db.practiced(2026, 16, love, phi, LIMITED, null, "Ankle");
        run(WEDNESDAY_EVENING);
        assertThat(call(love)).containsEntry("reason", "LOW_USUAL").containsEntry("odds", null).containsEntry("cases", 0)
                .containsEntry("status", "RESERVE").containsEntry("injury", "Ankle").containsEntry("practice", "LIMITED")
                .containsEntry("plays_multiplier", 1.0).containsEntry("next_player_id", null);

        db.roster(2026, 16, love, phi, "ACT");
        for (String status : new String[] {null, "Questionable", "Doubtful", "Out"}) {
            db.practiced(2026, 16, love, phi, LIMITED, status, "Ankle");
            run(WEDNESDAY_EVENING);
            assertThat(call(love)).as("listed " + status).containsEntry("reason", "LOW_USUAL").containsEntry("odds", null)
                    .containsEntry("status", status == null ? null : status.toUpperCase());
        }

        db.practiced(2026, 16, love, phi, FULL, null, "Ankle");
        db.practiced(2026, 16, db.player("Eagle", "LB", phi), phi, DNP, "Out", "Knee");
        run(WEDNESDAY_EVENING);
        assertThat(call(love)).as("his team has posted, without him").containsEntry("status", "CLEARED")
                .containsEntry("odds", null);

        db.practiced(2026, 16, love, phi, LIMITED, "Out", "Ankle");
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 70 WHERE player_id = ?", love);
        run(WEDNESDAY_EVENING);
        assertThat(call(love)).as("seven is enough for odds").containsEntry("reason", "OUT").containsEntry("odds", 0.0)
                .containsEntry("status", null);
    }

    /** Too few games to count for odds is no reason to go missing, and nor is a report that came before the injury. */
    @Test
    void aPopularLowScorerOnlySleeperListsIsListedHoweverFewHisGames() {
        long rookie = popular("Rookie", "WR", 6.9, "60.0");
        db.jdbc.update("UPDATE player_week_projection SET games_used = 1 WHERE player_id = ?", rookie);
        db.jdbc.update("UPDATE player_day SET injury_status = 'Questionable', injury_body_part = 'Ankle'"
                + " WHERE player_id = ?", rookie);
        run(WEDNESDAY_EVENING);
        assertThat(call(rookie)).containsEntry("reason", "LOW_USUAL").containsEntry("injury", "Ankle")
                .containsEntry("status", null);

        db.practiced(2026, 16, rookie, phi, DNP, null, "Not injury related - resting player");
        run(WEDNESDAY_EVENING);
        assertThat(call(rookie)).as("rested, and hurt since").containsEntry("injury", "Ankle")
                .containsEntry("body_part", "ANKLE");
    }

    /** Half of the teams or more, on the newest day the list was read, whatever day the rest is from. */
    @Test
    void halfOfTheTeamsIsWhatListsHim() {
        long love = popular("Jeremiyah Love", "RB", 6.9, "50.0");
        db.practiced(2026, 16, love, phi, LIMITED, null, "Ankle");
        run(WEDNESDAY_EVENING);
        assertThat(call(love)).containsEntry("reason", "LOW_USUAL");

        db.charted(love, THURSDAY_MORNING, "RB", 1, "Questionable");
        run(THURSDAY_MORNING);
        assertThat(call(love)).as("Sleeper came in without the list").containsEntry("reason", "LOW_USUAL");

        db.charted(barkley, THURSDAY_MORNING, "RB", 2, null);
        db.jdbc.update("UPDATE player_day SET rostered_pct = 98 WHERE player_id = ? AND seen_on = '2026-12-24'", barkley);
        run(THURSDAY_MORNING);
        assertThat(calls()).as("read again, and he is not on it").isEmpty();

        db.jdbc.update("UPDATE player_day SET rostered_pct = 49.9 WHERE player_id = ?", love);
        run(THURSDAY_MORNING);
        assertThat(calls()).isEmpty();
    }

    /** Healthy, or a day off: Keenan Allen, 2026 week 16, missed a practice to rest. */
    @Test
    void aPopularLowScorerWithNothingWrongIsNotListed() {
        long allen = popular("Keenan Allen", "WR", 6.9, "53.6");
        run(WEDNESDAY_EVENING);
        assertThat(calls()).isEmpty();

        for (String dayOff : List.of("Not injury related - resting player", "Not injury related - personal matter")) {
            db.practiced(2026, 16, allen, phi, DNP, null, dayOff);
            run(WEDNESDAY_EVENING);
            assertThat(calls()).as(dayOff).isEmpty();
        }

        db.practiced(2026, 16, allen, phi, DNP, "Out", "Not injury related - personal matter");
        run(WEDNESDAY_EVENING);
        assertThat(call(allen)).as("he is not playing").containsEntry("status", "OUT");
    }

    /** Hurt, ruled out or on a list is not healthy. Questionable is, and the row says he is hurt too. */
    @Test
    void theNextManIsTheNextHealthyOne() {
        db.practiced(2026, 16, barkley, phi, DNP, null, "Knee");
        db.practiced(2026, 16, bigsby, phi, LIMITED, "Questionable", "Ankle");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("next_player_id", bigsby).containsEntry("next_hurt", true);

        db.practiced(2026, 16, bigsby, phi, DNP, "Out", "Ankle");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("next_player_id", shipley).containsEntry("next_hurt", false);

        db.roster(2026, 16, shipley, phi, "RES");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("next_player_id", null).containsEntry("next_hurt", null)
                .containsEntry("next_multiplier", null);
    }

    /** A practice with nothing wrong is not an injury: rest, or a full practice before any status. */
    @Test
    void aNextManWhoOnlyRestedIsNotHurt() {
        db.practiced(2026, 16, barkley, phi, DNP, null, "Knee");
        db.practiced(2026, 16, bigsby, phi, DNP, null, "Not injury related - resting player");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("next_player_id", bigsby).containsEntry("next_hurt", false);
    }

    /**
     * New England on 2026-12-24: Maye was out and third, DeVito first. "Behind him" was the fourth
     * quarterback. Only one plays, so it is DeVito, with more usual points than Maye or not.
     */
    @Test
    void aQuarterbackRuledOutIsFollowedByTheOneNowStarting() {
        long maye = player("Drake Maye", "QB", 18);
        long devito = player("Tommy DeVito", "QB", 9);
        long morton = player("Behren Morton", "QB", 2);
        db.charted(devito, WEDNESDAY_EVENING, 1, "Questionable");
        db.charted(maye, WEDNESDAY_EVENING, 3, "Out");
        db.charted(morton, WEDNESDAY_EVENING, 4, null);
        db.practiced(2026, 16, maye, phi, DNP, null, "Fibula");
        run(WEDNESDAY_EVENING);
        assertThat(call(maye)).containsEntry("next_player_id", devito);

        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 190 WHERE player_id = ?", devito);
        run(WEDNESDAY_EVENING);
        assertThat(call(maye)).containsEntry("next_player_id", devito).containsEntry("next_multiplier", 1.0);
    }

    /** Moved down or off the chart. A back who is still ahead of him on points was ahead of him before. */
    @Test
    void aBackRuledOutIsFollowedByTheHighestManWhoWasNotAheadOfHim() {
        db.roster(2026, 16, bigsby, phi, "RES");
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 80 WHERE player_id = ?", bigsby);
        long dillon = player("AJ Dillon", "RB", 2);
        db.jdbc.update("DELETE FROM player_day");
        db.charted(barkley, WEDNESDAY_EVENING, "RB", 1, null);
        db.charted(dillon, WEDNESDAY_EVENING, "RB", 2, null);
        db.charted(shipley, WEDNESDAY_EVENING, "RB", 3, null);
        db.charted(bigsby, WEDNESDAY_EVENING, "RB", 5, "IR");
        run(WEDNESDAY_EVENING);
        assertThat(call(bigsby)).containsEntry("next_player_id", dillon);

        db.jdbc.update("UPDATE player_day SET depth_chart_order = NULL, depth_chart_position = NULL"
                + " WHERE player_id = ?", bigsby);
        run(WEDNESDAY_EVENING);
        assertThat(call(bigsby)).as("off the chart").containsEntry("next_player_id", dillon);
    }

    /** Healthy enough to hold his place, so the man behind him is behind him, whoever scores more. */
    @Test
    void aManWhoMayPlayIsFollowedByTheChart() {
        db.practiced(2026, 16, bigsby, phi, LIMITED, null, "Knee");
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 160 WHERE player_id = ?", bigsby);
        run(WEDNESDAY_EVENING);
        assertThat(call(bigsby)).containsEntry("next_player_id", shipley);
    }

    /**
     * Sleeper numbers receivers in one line, and the first three start. Behind any of them is the best of
     * the next three. It was the second receiver, who is already playing.
     */
    @Test
    void behindAReceiverIsTheBestOfTheSecondString() {
        long brown = player("A.J. Brown", "WR", 16);
        long smith = player("DeVonta Smith", "WR", 13);
        long lemon = player("Makai Lemon", "WR", 8);
        long wilson = player("Johnny Wilson", "WR", 3);
        long dotson = player("Jahan Dotson", "WR", 4);
        db.charted(brown, WEDNESDAY_EVENING, "LWR", 1, null);
        db.charted(smith, WEDNESDAY_EVENING, "RWR", 2, null);
        db.charted(lemon, WEDNESDAY_EVENING, "SWR", 3, null);
        db.charted(wilson, WEDNESDAY_EVENING, "LWR", 4, null);
        db.charted(dotson, WEDNESDAY_EVENING, "SWR", 5, null);
        db.charted(player("Dallas Goedert", "TE", 11), WEDNESDAY_EVENING, "TE", 2, null);
        for (long receiver : new long[] {brown, lemon}) {
            db.practiced(2026, 16, receiver, phi, DNP, null, "Hamstring");
        }
        run(WEDNESDAY_EVENING);
        assertThat(call(brown)).containsEntry("next_player_id", dotson);
        assertThat(call(lemon)).containsEntry("next_player_id", dotson);

        // Ruled out, so Sleeper moves everyone up a place and him to the bottom. The answer does not move.
        db.jdbc.update("UPDATE player_day SET depth_chart_order = depth_chart_order - 1 WHERE player_id IN (?, ?, ?, ?)",
                smith, lemon, wilson, dotson);
        db.jdbc.update("UPDATE player_day SET depth_chart_order = 6, injury_status = 'IR' WHERE player_id = ?", brown);
        run(WEDNESDAY_EVENING);
        assertThat(call(brown)).containsEntry("reason", "RESERVE").containsEntry("next_player_id", dotson);
    }

    /** Owner decision 2026-12-24: named, with no number, though both have a fit and a line to multiply. */
    @Test
    void theManBehindAReceiverOrATightEndIsNamedWithoutANumber() {
        for (String position : List.of("WR", "TE", "QB")) {
            long starter = player(position + " starter", position, 14);
            long backup = player(position + " backup", position, 5);
            int second = position.equals("WR") ? 4 : 2;
            db.charted(starter, WEDNESDAY_EVENING, position, 1, null);
            db.charted(backup, WEDNESDAY_EVENING, position, second, null);
            for (int order = 2; order < second; order++) {
                db.charted(player(position + order, position, 6), WEDNESDAY_EVENING, position, order, null);
            }
            db.practiced(2026, 16, starter, phi, DNP, "Out", "Knee");
            run(WEDNESDAY_EVENING);
            assertThat(call(starter)).as(position).containsEntry("next_player_id", backup).containsEntry("next_hurt", false);
            assertThat(call(starter).get("next_multiplier") != null).as(position).isEqualTo(position.equals("QB"));
        }
        db.practiced(2026, 16, barkley, phi, DNP, "Out", "Knee");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley).get("next_multiplier")).isNotNull();
    }

    /** Two in one place on the chart: the one with more usual points. */
    @Test
    void usualPointsBreakATieOnTheChart() {
        db.practiced(2026, 16, barkley, phi, DNP, null, "Knee");
        db.jdbc.update("UPDATE player_day SET depth_chart_order = 2 WHERE player_id = ?", shipley);
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("next_player_id", bigsby);
    }

    /**
     * Philadelphia on 2026-12-24. Hurts was on injured reserve and on no report, Milton on the report, and
     * McKee behind both with a number for each. The fit was tested behind men on the report: Milton's.
     */
    @Test
    void aBackupBehindTwoHurtMenHasOneNumberAndItIsTheOneThatWasTested() {
        long hurts = player("Jalen Hurts", "QB", 16);
        long milton = player("Joe Milton III", "QB", 12);
        long mckee = player("Tanner McKee", "QB", 6);
        db.charted(mckee, WEDNESDAY_EVENING, 1, null);
        db.charted(milton, WEDNESDAY_EVENING, 2, "Out");
        db.charted(hurts, WEDNESDAY_EVENING, 3, "IR");
        db.roster(2026, 16, hurts, phi, "RES");
        db.practiced(2026, 16, milton, phi, DNP, "Out", "Ankle");
        run(WEDNESDAY_EVENING);
        assertNumber(mckee, "QB", 6, 12, hurts, milton);

        // Both on the report, so both were tested: the better player's.
        db.practiced(2026, 16, hurts, phi, DNP, "Out", "Calf");
        run(WEDNESDAY_EVENING);
        assertNumber(mckee, "QB", 6, 16, hurts, milton);

        // Neither is, so neither was: no number.
        db.jdbc.update("DELETE FROM injury_report");
        db.roster(2026, 16, milton, phi, "RES");
        run(WEDNESDAY_EVENING);
        assertNoNumber(mckee, hurts, milton);
    }

    /**
     * Cleveland on 2026-12-24: Watson was on injured reserve and on no report. That was never tested, so his
     * backup is named without a number. A running back's is too.
     */
    @Test
    void aBackupBehindAManWhoIsOnlyOnReserveHasNoNumber() {
        long watson = player("Deshaun Watson", "QB", 15);
        long sanders = player("Shedeur Sanders", "QB", 10);
        db.charted(sanders, WEDNESDAY_EVENING, 1, null);
        db.charted(watson, WEDNESDAY_EVENING, 2, "IR");
        db.roster(2026, 16, watson, phi, "RES");
        db.roster(2026, 16, barkley, phi, "RES");
        run(WEDNESDAY_EVENING);
        assertNoNumber(sanders, watson);
        assertNoNumber(bigsby, barkley);

        // On reserve, and in practice on this week's report: that was tested.
        db.practiced(2026, 16, watson, phi, DNP, "Out", "Knee");
        db.practiced(2026, 16, barkley, phi, DNP, "Out", "Neck");
        run(WEDNESDAY_EVENING);
        assertNumber(sanders, "QB", 10, 15, watson);
        assertNumber(bigsby, "RB", 5, 15, barkley);
    }

    /**
     * Tampa Bay on a Tuesday: Irving was just hurt, so only Sleeper has him, and Gainwell has been on reserve.
     * Irving will be on the report. The number behind him is the one it will be then, not Gainwell's for a day.
     */
    @Test
    void aManHurtTooLatelyForTheReportComesBeforeOneOnReserve() {
        db.jdbc.update("UPDATE player_day SET injury_status = 'Questionable' WHERE player_id = ?", barkley);
        db.roster(2026, 16, bigsby, phi, "RES");
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 80 WHERE player_id = ?", bigsby);
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("reason", "NO_PRACTICE");
        assertNumber(shipley, "RB", 3, 15, barkley, bigsby);

        db.practiced(2026, 16, barkley, phi, DNP, null, "Ankle");
        run(WEDNESDAY_EVENING);
        assertNumber(shipley, "RB", 3, 15, barkley, bigsby);
    }

    /** A report that does not say what he did in practice is not one the fit was tested on. */
    @Test
    void aReportWithoutAPracticeDoesNotSettleWhoseNumberItIs() {
        db.practiced(2026, 16, barkley, phi, null, "Out", "Neck");
        db.practiced(2026, 16, bigsby, phi, DNP, "Out", "Ankle");
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 80 WHERE player_id = ?", bigsby);
        run(WEDNESDAY_EVENING);
        assertNumber(shipley, "RB", 3, 8, barkley, bigsby);
    }

    /** One carry a game, or two games: he is named, and nothing is claimed about his points. */
    @Test
    void aNextManWithTooLittleBehindHimHasNoNumber() {
        db.practiced(2026, 16, barkley, phi, DNP, null, "Knee");
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 9 WHERE player_id = ?", bigsby);
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("next_player_id", bigsby).containsEntry("next_multiplier", null);

        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 50, games_used = 2 WHERE player_id = ?", bigsby);
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).containsEntry("next_player_id", bigsby).containsEntry("next_multiplier", null);

        db.jdbc.update("DELETE FROM player_day");
        run(WEDNESDAY_EVENING);
        assertThat(call(barkley)).as("no chart").containsEntry("next_player_id", null);
    }

    /** At kickoff it is the record. A game still to come keeps moving. */
    @Test
    void aCallLocksAtKickoffAndIsNotTouchedAgain() {
        int det = db.team("DET");
        long later = db.game(2026, 16, det, db.team("NYG"), SUNDAY);
        long gibbs = player("Jahmyr Gibbs", "RB", det, later, 18);
        db.practiced(2026, 16, barkley, phi, LIMITED, "Questionable", "Knee");
        db.practiced(2026, 16, gibbs, det, LIMITED, null, "Knee");
        run(THURSDAY_MORNING);
        Map<String, Object> before = call(barkley);

        db.practiced(2026, 16, barkley, phi, DNP, "Out", "Knee");
        db.practiced(2026, 16, gibbs, det, FULL, null, "Knee");
        assertThat(run(THURSDAY_NIGHT.plusSeconds(60)).locked()).isOne();

        assertThat(call(barkley).get("locked_at")).isEqualTo(java.sql.Timestamp.from(THURSDAY_NIGHT));
        assertThat(call(barkley)).usingRecursiveComparison().ignoringFields("locked_at").isEqualTo(before);
        assertThat(call(gibbs)).containsEntry("practice", "FULL").containsEntry("locked_at", null);
    }

    /** Everything is rebuilt from what is stored, so a second run is the same rows and a cleared man is gone. */
    @Test
    void runningAgainReplacesTheOpenCalls() {
        db.practiced(2026, 16, barkley, phi, LIMITED, null, "Knee");
        run(WEDNESDAY_EVENING);
        List<Map<String, Object>> first = calls();
        run(WEDNESDAY_EVENING);
        assertThat(calls()).isEqualTo(first);

        db.jdbc.update("DELETE FROM injury_report");
        run(WEDNESDAY_EVENING);
        assertThat(calls()).isEmpty();
    }

    @Test
    void aGameTakenOffTheScheduleTakesItsCallsWithIt() {
        db.practiced(2026, 16, barkley, phi, LIMITED, null, "Knee");
        run(WEDNESDAY_EVENING);
        db.delist(game);
        InjuryCallJob.Run run = run(THURSDAY_NIGHT.plusSeconds(60));
        assertThat(run.week()).isNull();
        assertThat(run.locked()).isZero();
        assertThat(calls()).isEmpty();
    }

    /**
     * The playoffs have no rosters or projections, so week 18's stand in. Sleeper says who has come off the
     * reserve list since, and who has gone on it. A man practicing toward a return is still on it.
     */
    @Test
    void aPlayoffWeekGetsOddsFromWeek18sRosterAndLines() {
        Instant wildCard = Instant.parse("2027-01-17T18:00:00Z");
        Instant friday = wildCard.minus(Duration.ofDays(2));
        long last = db.game(2026, 18, phi, hou, Instant.parse("2027-01-10T18:00:00Z"));
        long goedert = db.player("Dallas Goedert", "TE", phi);
        db.roster(2026, 18, barkley, phi, "RES");
        db.roster(2026, 18, bigsby, phi, "RES");
        db.roster(2026, 18, shipley, phi, "ACT");
        db.roster(2026, 18, goedert, phi, "RES");
        for (long player : List.of(barkley, bigsby, shipley, goedert)) {
            db.projected(2026, 18, player, last, phi, 15, 6);
        }
        db.game(2026, 19, "WC", phi, hou, wildCard);
        db.jdbc.update("UPDATE games SET delisted_at = now() WHERE week = 16");
        db.charted(barkley, friday, "RB", 1, "Questionable");
        db.charted(bigsby, friday, "RB", 2, "IR");
        db.charted(shipley, friday, "RB", 3, "IR");
        db.charted(goedert, friday, "TE", 1, null);
        db.practiced(2026, 19, barkley, phi, FULL, null, "Knee");
        db.practiced(2026, 19, bigsby, phi, LIMITED, null, "Knee");

        assertThat(run(friday).week()).isEqualTo(19);
        assertThat(call(barkley)).containsEntry("week", 19).containsEntry("reason", "PRACTICE");
        assertThat(call(bigsby)).as("practicing, not activated").containsEntry("reason", "RESERVE");
        assertThat(call(shipley)).as("put on it since week 18").containsEntry("reason", "RESERVE");
        assertThat(calls()).as("back and healthy").noneMatch(call -> call.get("player_id").equals(goedert));

        db.jdbc.update("DELETE FROM player_day");
        run(friday);
        assertThat(call(bigsby)).as("no Sleeper: the report has him").containsEntry("reason", "PRACTICE");
    }

    // ---- the small print ---------------------------------------------------------------

    /** Every one of these hurt men names him, with the multiplier the fit gives behind this many usual points. */
    private void assertNumber(long next, String position, double usual, double starterUsual, long... hurt) {
        double multiplier = InjuryOdds.nextManMultiplier(rates, position, usual, starterUsual).orElseThrow();
        assertThat(multiplier).isGreaterThan(1);
        for (long player : hurt) {
            assertThat(call(player)).containsEntry("next_player_id", next);
            assertThat((Double) call(player).get("next_multiplier")).isEqualTo(multiplier, within(1e-9));
        }
    }

    /** Every one of these hurt men names him, and nothing is said of what he would score. */
    private void assertNoNumber(long next, long... hurt) {
        for (long player : hurt) {
            assertThat(call(player)).containsEntry("reason", "RESERVE").containsEntry("next_player_id", next)
                    .containsEntry("next_multiplier", null);
        }
    }

    private InjuryCallJob.Run run(Instant now) {
        return new InjuryCallJob(db.jdbc, db.transaction, new TargetWeekResolver(db.jdbc),
                new GameQueryRepository(db.jdbc), new AvailabilityService(db.jdbc),
                new ScoringProfiles(db.jdbc, new RulesetJson(JsonMapper.shared()), new RulesetValidator()),
                new ProjectionProperties("weighted-average-v1", true), new InjuryCallRepository(db.jdbc), rates,
                Clock.fixed(now, ZoneOffset.UTC)).run(2026);
    }

    private long player(String name, String position, double points) {
        return player(name, position, phi, game, points);
    }

    private long player(String name, String position, int team, long game, double points) {
        long id = db.player(name, position, team);
        db.roster(2026, 16, id, team, "ACT");
        db.projected(2026, 16, id, game, team, points, 6);
        return id;
    }

    /** On Wednesday evening's list, at this percent of Sleeper's teams, with nothing wrong with him. */
    private long popular(String name, String position, double points, String percent) {
        long id = player(name, position, points);
        db.charted(id, WEDNESDAY_EVENING, position, 1, null);
        db.jdbc.update("UPDATE player_day SET rostered_pct = ? WHERE player_id = ?", new BigDecimal(percent), id);
        return id;
    }

    private void chart(String position, String firstsInjury, long... inOrder) {
        chart(WEDNESDAY_EVENING, position, firstsInjury, inOrder);
    }

    private void chart(Instant at, String position, String firstsInjury, long... inOrder) {
        for (int i = 0; i < inOrder.length; i++) {
            db.charted(inOrder[i], at, position, i + 1, i == 0 ? firstsInjury : null);
        }
    }

    private Map<String, Object> call(long player) {
        return db.jdbc.queryForMap("SELECT * FROM player_week_call WHERE player_id = ?", player);
    }

    private List<Map<String, Object>> calls() {
        return db.jdbc.queryForList("SELECT * FROM player_week_call ORDER BY player_id");
    }
}
