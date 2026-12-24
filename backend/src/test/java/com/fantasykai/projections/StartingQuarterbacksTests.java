package com.fantasykai.projections;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projections.StartingQuarterbacks.Quarterback;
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
            new StartingQuarterbacks(db.jdbc, new AvailabilityService(db.jdbc));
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
                Map.entry("PHI", new Quarterback(hurts, "Jalen Hurts")),
                Map.entry("HOU", new Quarterback(stroud, "C.J. Stroud")));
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

    private Long philadelphia() {
        Quarterback quarterback = starting.forWeek(2026, 16).get("PHI");
        return quarterback == null ? null : quarterback.playerId();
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
