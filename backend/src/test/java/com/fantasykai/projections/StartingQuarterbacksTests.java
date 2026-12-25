package com.fantasykai.projections;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projections.StartingQuarterbacks.Quarterback;
import com.fantasykai.projections.StartingQuarterbacks.Starters;
import com.fantasykai.scoring.StatKey;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Which quarterback a team is shown with, against a real database. The cases are week 16 of 2026's. */
class StartingQuarterbacksTests {

    /** 8:15 PM Eastern on the 24th, so already the 25th in UTC. */
    private static final Instant KICKOFF = Instant.parse("2026-12-25T01:15:00Z");
    private static final Instant WEDNESDAY = Instant.parse("2026-12-24T01:00:00Z");
    private static final Instant THURSDAY = KICKOFF.minus(Duration.ofMinutes(15));

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final StartingQuarterbacks starting =
            new StartingQuarterbacks(db.jdbc, new AvailabilityService(db.jdbc), db.regularQuarterbacks());
    private int phi;
    private int hou;
    private long hurts;
    private long mckee;
    private long payton;

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
        db.game(2026, 16, phi, hou, KICKOFF);
        hurts = quarterback("Jalen Hurts", phi);
        mckee = quarterback("Tanner McKee", phi);
        payton = quarterback("Cole Payton", phi);
    }

    @Test
    void theHighestOnTheChartPlays() {
        chart(THURSDAY, null, null, null);
        long stroud = quarterback("C.J. Stroud", hou);
        db.charted(stroud, THURSDAY, 1, null);

        assertThat(starting.forWeek(2026, 16)).containsOnly(
                Map.entry("PHI", new Starters(new Quarterback(hurts, "Jalen Hurts"), null)),
                Map.entry("HOU", new Starters(new Quarterback(stroud, "C.J. Stroud"), null)));
    }

    /** Every word Sleeper had on 2026-12-24 that is not Questionable, and COV. */
    @ParameterizedTest
    @ValueSource(strings = {"IR", "Out", "PUP", "NA", "Doubtful", "Sus", "COV"})
    void aHurtStarterGivesWayToTheNextOnTheChart(String injury) {
        chart(THURSDAY, injury, null, null);
        assertThat(philadelphia()).isEqualTo(mckee);
    }

    /** Joe Burrow was Questionable on 2026-12-24. The backup is not the answer to that. */
    @Test
    void aQuestionableStarterStillPlays() {
        db.injury(2026, 16, hurts, phi, "Questionable");
        chart(THURSDAY, "Questionable", null, null);
        assertThat(philadelphia()).isEqualTo(hurts);
    }

    /** nflverse can rule him out before Sleeper does: the morning pull is newer than last night's chart. */
    @Test
    void theOfficialReportAndTheRosterRuleHimOutToo() {
        db.injury(2026, 16, hurts, phi, "Out");
        chart(THURSDAY, null, null, null);
        assertThat(philadelphia()).isEqualTo(mckee);

        db.roster(2026, 16, mckee, phi, "DEV");
        assertThat(philadelphia()).isEqualTo(payton);

        db.injury(2026, 16, payton, phi, "Doubtful");
        assertThat(philadelphia()).isNull();
    }

    /** One day at a time: he was first yesterday, and is off today's chart. */
    @Test
    void onlyTheNewestDayCounts() {
        chart(WEDNESDAY, null, null, null);
        db.charted(hurts, THURSDAY, null, null);
        db.charted(mckee, THURSDAY, 2, null);
        assertThat(philadelphia()).isEqualTo(mckee);
    }

    /** Hurt in the game, and out on the chart read that evening: he still started it. */
    @Test
    void aChartReadAfterKickoffDoesNotCount() {
        chart(WEDNESDAY, null, null, null);
        chart(KICKOFF.plus(Duration.ofHours(2)), "Out", null, null);
        assertThat(philadelphia()).isEqualTo(hurts);
    }

    /**
     * A week old is the last one there is on a Tuesday, for a Monday game: the page has moved to the
     * new week, and Sleeper is next read that evening.
     */
    @Test
    void aChartCountsForAWeekAndNoLonger() {
        chart(KICKOFF.minus(Duration.ofDays(8)), null, null, null);
        assertThat(philadelphia()).isNull();

        chart(KICKOFF.minus(Duration.ofDays(7)), null, null, null);
        assertThat(philadelphia()).isEqualTo(hurts);
    }

    /** Nobody is guessed: no chart, nobody on it, nobody healthy, and two level at the top. */
    @Test
    void whenTheChartDoesNotSayTheTeamIsAbsent() {
        assertThat(starting.forWeek(2026, 16)).isEmpty();

        db.charted(hurts, WEDNESDAY, null, null);
        assertThat(philadelphia()).isNull();

        chart(THURSDAY, "IR", "Out", "Out");
        assertThat(philadelphia()).isNull();

        db.jdbc.update("UPDATE player_day SET injury_status = NULL, depth_chart_order = 1 WHERE seen_at = ?",
                Timestamp.from(THURSDAY));
        assertThat(philadelphia()).isNull();
    }

    /** A receiver's place is on a receivers' chart: order 1 there says nothing about quarterback. */
    @Test
    void aPlaceOnAnotherPositionsChartDoesNotCount() {
        chart(THURSDAY, null, null, null);
        db.jdbc.update("UPDATE player_day SET depth_chart_position = 'TE' WHERE player_id = ?", hurts);
        assertThat(philadelphia()).isEqualTo(mckee);
    }

    /** nflverse numbers the playoffs from 19, and a regular-season week is 1 to 18. */
    @Test
    void aPlayoffWeekHasNoAnswerRatherThanAnError() {
        db.game(2026, 19, "WC", phi, hou, KICKOFF.plus(Duration.ofDays(21)));
        assertThat(starting.forWeek(2026, 19)).isEmpty();
    }

    // ---- the backups -----------------------------------------------------------------

    /** Not on the chart, or not in Sleeper's list at all, is still not starting. */
    @Test
    void everyHealthyQuarterbackButTheStarterHasSomebodyStartingInsteadOfHim() {
        chart(THURSDAY, null, null, null);
        db.jdbc.update("UPDATE player_day SET depth_chart_order = NULL WHERE player_id = ?", payton);
        long signedToday = quarterback("Signed Today", phi);
        long stroud = quarterback("C.J. Stroud", hou);

        Quarterback starter = new Quarterback(hurts, "Jalen Hurts");
        assertThat(insteadOf()).as("and Houston has no chart, so nobody there is a backup")
                .containsOnly(Map.entry(mckee, starter), Map.entry(payton, starter), Map.entry(signedToday, starter))
                .doesNotContainKey(stroud);
    }

    /** Drake Maye on 2026-12-24: out, and third, behind the man starting for him. Puka Nacua was off his chart. */
    @ParameterizedTest
    @ValueSource(strings = {"3", "NULL"})
    void aHurtStarterSleeperHasMovedDownIsNotABackup(String place) {
        chart(THURSDAY, "Out", null, null);
        db.jdbc.update("UPDATE player_day SET depth_chart_order = " + place + " WHERE player_id = ?", hurts);
        assertThat(insteadOf()).containsOnly(Map.entry(payton, new Quarterback(mckee, "Tanner McKee")));
    }

    /** Doubtful on the official report alone. It says so beside his name, and he may yet start. */
    @Test
    void aDoubtfulStarterAndTheManBehindHimAreBothLeftAlone() {
        db.injury(2026, 16, hurts, phi, "Doubtful");
        chart(THURSDAY, null, null, null);
        assertThat(insteadOf()).containsOnly(Map.entry(payton, new Quarterback(mckee, "Tanner McKee")));
    }

    /** Two level at the top: nobody is guessed to start, so nobody is said to sit. */
    @Test
    void whereTheChartDoesNotSayNobodyIsABackup() {
        assertThat(insteadOf()).as("no chart").isEmpty();
        chart(THURSDAY, null, null, null);
        db.jdbc.update("UPDATE player_day SET depth_chart_order = 1");
        assertThat(insteadOf()).isEmpty();
    }

    // ---- the regular one, healthy again ------------------------------------------------

    /**
     * As Drake Maye will be: out four games, healthy, and third on a chart that still has his stand-in first. Both
     * count until Sleeper moves him, and the man between them is still a backup.
     */
    @Test
    void theRegularStarterCountsAsWellUntilTheChartPutsHimBackOnTop() {
        mckeeHasStartedSinceHurtsWas("RES");
        db.charted(hurts, WEDNESDAY, 3, null);
        db.charted(mckee, WEDNESDAY, 1, null);
        db.charted(payton, WEDNESDAY, 2, null);

        Quarterback stoodIn = new Quarterback(mckee, "Tanner McKee");
        assertThat(starting.forWeek(2026, 16))
                .containsOnly(Map.entry("PHI", new Starters(stoodIn, new Quarterback(hurts, "Jalen Hurts"))));
        assertThat(insteadOf()).containsOnly(Map.entry(payton, stoodIn));

        chart(THURSDAY, null, null, null);
        Quarterback starter = new Quarterback(hurts, "Jalen Hurts");
        assertThat(starting.forWeek(2026, 16)).containsOnly(Map.entry("PHI", new Starters(starter, null)));
        assertThat(insteadOf()).containsOnly(Map.entry(mckee, starter), Map.entry(payton, starter));
    }

    /** Off the chart altogether, as Puka Nacua was, or not in that day's list at all. */
    @Test
    void whereSleeperHasHimDoesNotMatter() {
        mckeeHasStartedSinceHurtsWas("RES");
        db.charted(mckee, THURSDAY, 1, null);
        assertThat(starting.forWeek(2026, 16).get("PHI").returning()).isEqualTo(new Quarterback(hurts, "Jalen Hurts"));

        db.charted(hurts, THURSDAY, null, null);
        assertThat(starting.forWeek(2026, 16).get("PHI").returning()).isEqualTo(new Quarterback(hurts, "Jalen Hurts"));
    }

    /** By either feed. He is not ranked for being hurt, so nobody is said to start instead of him. */
    @Test
    void whileHeIsStillHurtHeDoesNotCount() {
        mckeeHasStartedSinceHurtsWas("RES");
        db.charted(hurts, WEDNESDAY, 2, "Out");
        db.charted(mckee, WEDNESDAY, 1, null);
        assertThat(starting.forWeek(2026, 16).get("PHI").returning()).isNull();

        db.charted(hurts, THURSDAY, 2, null);
        db.charted(mckee, THURSDAY, 1, null);
        db.injury(2026, 16, hurts, phi, "Out");
        assertThat(starting.forWeek(2026, 16).get("PHI").returning()).isNull();
        assertThat(insteadOf()).containsOnlyKeys(payton);
    }

    /** The same games without an injury: he was benched, and the chart is right. */
    @Test
    void aBenchedStarterIsABackup() {
        mckeeHasStartedSinceHurtsWas("ACT");
        db.charted(hurts, THURSDAY, 2, null);
        db.charted(mckee, THURSDAY, 1, null);
        assertThat(starting.forWeek(2026, 16).get("PHI").returning()).isNull();
        assertThat(insteadOf()).containsOnlyKeys(hurts, payton);
    }

    /** Weeks 8 to 15: Hurts threw in the first four, and McKee in the four Hurts was listed {@code status} for. */
    private void mckeeHasStartedSinceHurtsWas(String status) {
        for (int week = 8; week <= 15; week++) {
            long game = db.game(2026, week, phi, hou, KICKOFF.minus(Duration.ofDays(7L * (16 - week))));
            db.stats(week < 12 ? hurts : mckee, game, phi, new double[StatKey.COUNT], 30, 0, 0);
            db.roster(2026, week, hurts, phi, week < 12 ? "ACT" : status);
        }
    }

    private Map<Long, Quarterback> insteadOf() {
        AvailabilityService availability = new AvailabilityService(db.jdbc);
        SeasonWeek week = new SeasonWeek(2026, 16);
        var roster = availability.roster(week);
        return starting.startingInsteadOf(week, roster, availability.forWeek(week, roster));
    }

    private Long philadelphia() {
        Starters starters = starting.forWeek(2026, 16).get("PHI");
        return starters == null ? null : starters.first().playerId();
    }

    private long quarterback(String name, int team) {
        long id = db.player(name, "QB", team);
        db.roster(2026, 16, id, team, "ACT");
        return id;
    }

    /** Hurts, McKee, Payton: first, second and fourth, as Philadelphia's three. */
    private void chart(Instant at, String hurtsInjury, String mckeeInjury, String paytonInjury) {
        db.charted(hurts, at, 1, hurtsInjury);
        db.charted(mckee, at, 2, mckeeInjury);
        db.charted(payton, at, 4, paytonInjury);
    }
}
