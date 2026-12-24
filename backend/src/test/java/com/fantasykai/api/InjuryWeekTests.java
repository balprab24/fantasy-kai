package com.fantasykai.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fantasykai.api.InjuryWeek.Hurt;
import com.fantasykai.injuries.BodyPart;
import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.injuries.Practice;
import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.CurrentTargetWeek;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.projections.ProjectionProperties;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.query.InjuryQueryRepository;
import com.fantasykai.query.InjuryQueryRepository.PracticeDay;
import com.fantasykai.scoring.NoSuchProfileException;
import com.fantasykai.scoring.RulesetJson;
import com.fantasykai.scoring.RulesetValidator;
import com.fantasykai.scoring.ScoringProfiles;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** {@code GET /api/v1/injuries} against a real database, from stored calls. ReadApiTests has its HTTP half. */
class InjuryWeekTests {

    private static final Instant NOW = Instant.parse("2026-12-24T18:00:00Z");
    private static final Instant THURSDAY_NIGHT = Instant.parse("2026-12-25T01:15:00Z");
    private static final Instant SUNDAY = Instant.parse("2026-12-27T18:00:00Z");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final InjuryRates rates = InjuryRates.load(InjuryRates.CURRENT);
    private int phi;
    private int hou;
    private long game;
    private long barkley;
    private long bigsby;

    @BeforeEach
    void seed() {
        db.reset();
        db.jdbc.update("DELETE FROM scoring_profiles WHERE user_id IS NOT NULL");
        phi = db.team("PHI");
        hou = db.team("HOU");
        game = db.game(2026, 16, phi, hou, THURSDAY_NIGHT);
        barkley = db.player("Saquon Barkley", "RB", phi);
        bigsby = db.player("Tank Bigsby", "RB", phi);
        db.projected(2026, 16, barkley, game, phi, 13, 6);
        db.projected(2026, 16, bigsby, game, phi, 1.9, 6);
    }

    @Test
    void aCallCarriesItsOddsItsCasesAndBothMensPoints() {
        call(barkley, 16, game, "PRACTICE", 0.4, 500, 1, bigsby, 3.5);

        Hurt hurt = only();
        assertThat(hurt.player().name()).isEqualTo("Saquon Barkley");
        assertThat(hurt.player().team()).isEqualTo("PHI");
        assertThat(hurt.opponent()).isEqualTo("HOU");
        assertThat(hurt.home()).isTrue();
        assertThat(hurt.odds()).isEqualTo(0.4);
        assertThat(hurt.cases()).isEqualTo(500);
        assertThat(hurt.ifHePlays()).isEqualTo(new InjuryWeek.Plays(13, 13.0));
        assertThat(hurt.nextMan().player().name()).isEqualTo("Tank Bigsby");
        assertThat(hurt.nextMan().usual()).isEqualTo(1.9);
        assertThat(hurt.nextMan().ifHeSits()).as("1.9 x 3.5").isEqualTo(6.65);
        assertThat(hurt.reportUrl()).isEqualTo("https://www.nfl.com/injuries/league/2026/reg16");

        InjuryRates.Table knee = rates.parts().get(BodyPart.KNEE);
        assertThat(hurt.afterPractice().limited())
                .isEqualTo(new InjuryWeek.Odds(knee.limited().rate(), knee.limited().cases()));
        assertThat(hurt.afterPractice().none().odds()).isLessThan(hurt.afterPractice().full().odds());
    }

    /**
     * The multiplier is on the stats, so a bonus is earned on the new line: 86 yards to 129 crosses 100.
     * Multiplying the points would have said 12.9.
     */
    @Test
    void theMultiplierIsOnTheStatLineUnderTheCallersOwnScoring() {
        long owner = member("owner");
        long profile = db.jdbc.queryForObject("""
                INSERT INTO scoring_profiles (user_id, name, rules) VALUES (?, 'Century', ?::jsonb) RETURNING id
                """, Long.class, owner, """
                {"version":1,"base":{"rec_yd":0.1},"bonuses":[{"stat":"rec_yd","gte":100,"points":3}]}""");
        db.jdbc.update("UPDATE player_week_projection SET rec_yd = 86 WHERE player_id = ?", bigsby);
        call(barkley, 16, game, "QUESTIONABLE", 0.7, 90, 0.5, bigsby, 1.5);

        Hurt hurt = controller(NOW).week(2026, 16, profile, owner).players().getFirst();
        assertThat(hurt.nextMan().usual()).isEqualTo(8.6);
        assertThat(hurt.nextMan().ifHeSits()).isEqualTo(15.9);
        assertThat(hurt.ifHePlays()).as("130 yards has the bonus and 65 does not")
                .isEqualTo(new InjuryWeek.Plays(16, 6.5));

        assertThatThrownBy(() -> controller(NOW).week(2026, 16, profile, member("someone else")))
                .isInstanceOf(NoSuchProfileException.class);
    }

    @Test
    void whatIsNotKnownIsNull() {
        call(barkley, 16, game, "NO_PRACTICE", null, 0, 1, null, null);
        assertThat(only().odds()).isNull();
        assertThat(only().nextMan()).isNull();
        assertThat(only().practice()).isEmpty();
        assertThat(only().afterPractice()).as("what practice would make of it").isNotNull();

        db.jdbc.update("UPDATE player_week_call SET reason = 'OUT', odds = 0, next_player_id = ?, next_hurt = true",
                bigsby);
        assertThat(only().afterPractice()).isNull();
        assertThat(only().nextMan().usual()).isEqualTo(1.9);
        assertThat(only().nextMan().ifHeSits()).isNull();
        assertThat(only().nextMan().hurt()).isTrue();
    }

    /**
     * The newest day the list was read, which is not always the newest day: Sleeper's other lists can come
     * in without it. Then a man it leaves out is unknown, and nothing after the game or a week old counts.
     */
    @Test
    void percentRosteredIsFromTheNewestDayTheListWasRead() {
        call(barkley, 16, game, "PRACTICE", 0.4, 500, 1, bigsby, 3.5);
        rostered(barkley, "2026-12-16", "50.0");
        assertThat(only().rosteredPct()).as("eight days before the game").isNull();

        rostered(barkley, "2026-12-22", "98.4");
        rostered(bigsby, "2026-12-22", "9.0");
        rostered(barkley, "2026-12-23", null);
        rostered(bigsby, "2026-12-23", null);
        assertThat(only().rosteredPct()).isEqualByComparingTo("98.4");
        assertThat(only().nextMan().rosteredPct()).isEqualByComparingTo("9.0");

        rostered(barkley, "2026-12-24", "97.1");
        rostered(bigsby, "2026-12-24", null);
        rostered(barkley, "2026-12-25", "11.0");
        assertThat(only().rosteredPct()).as("Thursday night is still the 24th").isEqualByComparingTo("97.1");
        assertThat(only().nextMan().rosteredPct()).as("read, and he is not on it").isNull();
    }

    /** Jeremiyah Love, 2026 week 16: injured reserve, practicing, 6.9 usual points, on 79.9 percent of teams. */
    @Test
    void aPopularPlayerUnderSevenUsualPointsHasEverythingButOdds() {
        long love = db.player("Jeremiyah Love", "RB", phi);
        db.projected(2026, 16, love, game, phi, 6.9, 6);
        call(love, 16, game, "LOW_USUAL", null, 0, 1, null, null);
        db.jdbc.update("UPDATE player_week_call SET status = 'RESERVE', injury = 'Ankle', body_part = 'ANKLE'");
        rostered(love, "2026-12-24", "79.9");
        day(love, "2026-12-24", "Limited Participation in Practice", null);

        Hurt hurt = only();
        assertThat(hurt.reason()).isEqualTo(InjuryOdds.Reason.LOW_USUAL);
        assertThat(hurt.note())
                .isEqualTo("We only give odds for players who usually score 7 or more points in Half PPR.");
        assertThat(hurt.odds()).isNull();
        assertThat(hurt.afterPractice()).as("odds by another name").isNull();
        assertThat(hurt.nextMan()).isNull();

        assertThat(hurt.status()).isEqualTo(AvailabilityStatus.RESERVE);
        assertThat(hurt.injury()).isEqualTo("Ankle");
        assertThat(hurt.rosteredPct()).isEqualByComparingTo("79.9");
        assertThat(hurt.ifHePlays()).isEqualTo(new InjuryWeek.Plays(6.9, null));
        assertThat(hurt.practice()).containsExactly(
                new PracticeDay(LocalDate.parse("2026-12-24"), "Knee", Practice.LIMITED, null));
        assertThat(hurt.reportUrl()).isEqualTo("https://www.nfl.com/injuries/league/2026/reg16");
    }

    /** A status is in one place in the response whatever the odds rest on, and a note only where there are none. */
    @Test
    void everyPlayerHasHisStatusAndOnlyALowScorerHasANote() {
        call(barkley, 16, game, "PRACTICE", 0.4, 500, 1, null, null);
        assertThat(only().status()).isNull();
        assertThat(only().note()).isNull();
        for (String reason : java.util.List.of("RESERVE", "OUT", "DOUBTFUL", "QUESTIONABLE")) {
            db.jdbc.update("UPDATE player_week_call SET reason = ?", reason);
            assertThat(only().status()).hasToString(reason);
            assertThat(only().note()).isNull();
        }
        db.jdbc.update("UPDATE player_week_call SET reason = 'LOW_USUAL', odds = NULL");
        assertThat(only().status()).isNull();
        assertThat(only().note()).isNotNull();
    }

    /** An empty week is one nobody has made calls for, and says so. */
    @Test
    void aWeekWithNoCallsHasNoTime() {
        assertThat(controller(NOW).week(2026, 16, null, null)).isEqualTo(new InjuryWeek(2026, 16, null, java.util.List.of()));
        call(barkley, 16, game, "PRACTICE", 0.4, 500, 1, null, null);
        InjuryWeek week = controller(NOW).week(2026, 16, null, null);
        assertThat(week.updatedAt()).isNotNull().isEqualTo(week.players().getFirst().updatedAt());
    }

    /** Thursday 8:15 PM Eastern is Friday in UTC: the 24th counts and the 25th does not. */
    @Test
    void practiceIsByTheDayWeReadItAndStopsAtTheGame() {
        call(barkley, 16, game, "PRACTICE", 0.4, 500, 1, null, null);
        day("2026-12-25", "Did Not Participate In Practice", "Out");
        day("2026-12-24", "Limited Participation in Practice", "Questionable");
        day("2026-12-23", null, null);

        assertThat(only().practice()).containsExactly(
                new PracticeDay(LocalDate.parse("2026-12-23"), "Knee", null, null),
                new PracticeDay(LocalDate.parse("2026-12-24"), "Knee", Practice.LIMITED, "Questionable"));
    }

    @Test
    void theOrderIsKickoffAndADelistedGameIsGone() {
        int det = db.team("DET");
        long sunday = db.game(2026, 16, det, db.team("NYG"), SUNDAY);
        long gibbs = db.player("Jahmyr Gibbs", "RB", det);
        db.jdbc.update("UPDATE players SET full_name = 'Aaron Gibbs' WHERE id = ?", gibbs);
        call(gibbs, 16, sunday, "PRACTICE", 0.4, 500, 1, null, null);
        call(barkley, 16, game, "PRACTICE", 0.4, 500, 1, null, null);

        assertThat(controller(NOW).week(2026, 16, null, null).players()).extracting(h -> h.player().id())
                .containsExactly(barkley, gibbs);
        db.delist(game);
        assertThat(controller(NOW).week(2026, 16, null, null).players()).extracting(h -> h.player().id())
                .containsExactly(gibbs);
    }

    /** No projections after week 18: odds and a next man, and no points for either. */
    @Test
    void aPlayoffWeekHasOddsAndNoPoints() {
        long wildCard = db.game(2026, 19, "WC", hou, phi, Instant.parse("2027-01-17T18:00:00Z"));
        call(barkley, 19, wildCard, "PRACTICE", 0.4, 500, 1, bigsby, 2.0);
        db.jdbc.update("UPDATE games SET delisted_at = now() WHERE week = 16");

        InjuryWeek week = controller(Instant.parse("2027-01-15T18:00:00Z")).week(null, null, null, null);
        assertThat(week.week()).isEqualTo(19);
        Hurt hurt = week.players().getFirst();
        assertThat(hurt.home()).isFalse();
        assertThat(hurt.ifHePlays()).isNull();
        assertThat(hurt.nextMan().usual()).isNull();
        assertThat(hurt.nextMan().ifHeSits()).isNull();
        assertThat(hurt.reportUrl()).endsWith("/2026/post1");
    }

    @Test
    void withNoWeekLeftThereIsNobody() {
        InjuryWeek over = controller(Instant.parse("2027-02-20T18:00:00Z")).week(null, null, null, null);
        assertThat(over).isEqualTo(new InjuryWeek(2026, null, null, java.util.List.of()));
    }

    private Hurt only() {
        var players = controller(NOW).week(2026, 16, null, null).players();
        assertThat(players).hasSize(1);
        return players.getFirst();
    }

    private InjuryController controller(Instant now) {
        IngestProperties ingest = new IngestProperties(null, null, 2020, null, false, false, false, null);
        return new InjuryController(new InjuryQueryRepository(db.jdbc),
                new ScoringProfiles(db.jdbc, new RulesetJson(JsonMapper.shared()), new RulesetValidator()),
                new ProjectionProperties("weighted-average-v1", true),
                new CurrentWeek(new CurrentTargetWeek(new TargetWeekResolver(db.jdbc), 0),
                        new GameQueryRepository(db.jdbc), ingest, Clock.fixed(now, ZoneOffset.UTC)));
    }

    private long member(String name) {
        return ApiFixture.memberId(db.jdbc, name.replace(' ', '-') + "@example.com");
    }

    private void day(String seenOn, String practice, String status) {
        day(barkley, seenOn, practice, status);
    }

    private void day(long player, String seenOn, String practice, String status) {
        db.jdbc.update("""
                INSERT INTO injury_day (season, week, player_id, seen_on, practice_status, report_status,
                                        practice_injury, seen_at)
                VALUES (2026, 16, ?, ?::date, ?, ?, 'Knee', now())
                """, player, seenOn, practice, status);
    }

    private void rostered(long player, String seenOn, String percent) {
        db.jdbc.update("INSERT INTO player_day (player_id, seen_on, rostered_pct, seen_at) VALUES (?, ?::date, ?, now())",
                player, seenOn, percent == null ? null : new java.math.BigDecimal(percent));
    }

    private void call(long player, int week, long game, String reason, Double odds, int cases, double plays,
            Long next, Double nextMultiplier) {
        db.jdbc.update("""
                INSERT INTO player_week_call (season, week, player_id, game_id, team_id, rates, injury, body_part,
                                              reason, odds, cases, plays_multiplier, next_player_id, next_hurt,
                                              next_multiplier, generated_at)
                SELECT 2026, ?, id, ?, team_id, 'injury-odds-v1', 'Knee', 'KNEE', ?, ?, ?, ?, ?, ?, ?, now()
                  FROM players WHERE id = ?
                """, week, game, reason, odds, cases, plays, next, next == null ? null : false, nextMultiplier, player);
    }
}
