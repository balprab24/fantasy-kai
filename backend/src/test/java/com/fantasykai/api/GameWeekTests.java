package com.fantasykai.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.api.GameWeek.Game;
import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.CurrentTargetWeek;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.projections.StartingQuarterbacks;
import com.fantasykai.projections.StartingQuarterbacks.Quarterback;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.query.GameRow.Roof;
import com.fantasykai.scoring.StatKey;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** {@code GET /api/v1/games} against a real database. ReadApiTests has its HTTP half. */
class GameWeekTests {

    private static final Instant NOW = Instant.parse("2026-12-24T18:00:00Z");
    private static final Instant THURSDAY_NIGHT = Instant.parse("2026-12-25T01:15:00Z");
    private static final Instant SUNDAY = Instant.parse("2026-12-27T18:00:00Z");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private int phi;
    private int hou;

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
    }

    /** Houston by 7 of 36.5 is 21.75 to 14.75: nothing is rounded here, and the visitors come first. */
    @Test
    void aTeamsPointsAreHalfTheTotalMovedByHalfTheSpread() {
        line(game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home"), "-7.0", "36.5");

        Game game = only(16);
        assertThat(game.away().team()).isEqualTo("HOU");
        assertThat(game.away().expected()).isEqualByComparingTo("21.75");
        assertThat(game.home().expected()).isEqualByComparingTo("14.75");
        assertThat(game.spreadLine()).isEqualByComparingTo("-7");
        assertThat(game.stadium()).isEqualTo(new GameWeek.Stadium("PHI00", "Lincoln Financial Field"));
    }

    /** A pick'em is a spread of 0, and a line that is not out is not a spread of 0. */
    @Test
    void aLineThatIsNotOutLeavesThePointsUnknown() {
        long game = game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        assertThat(only(16).home().expected()).isNull();

        line(game, null, "40.0");
        assertThat(only(16).home().expected()).isNull();
        assertThat(only(16).totalLine()).isEqualByComparingTo("40");

        line(game, "0.0", "40.0");
        assertThat(only(16).home().expected()).isEqualByComparingTo("20");
        assertThat(only(16).away().expected()).isEqualByComparingTo("20");
    }

    /** The older issue is read last here, as a weather.gov cache can do. */
    @Test
    void theForecastIsTheNewestIssuedNotTheNewestRead() {
        long game = game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        forecast(game, THURSDAY_NIGHT, NOW.minusSeconds(3600), 58, 10, 97, NOW.minusSeconds(1800));
        forecast(game, THURSDAY_NIGHT, NOW.minusSeconds(9 * 3600), 40, 30, 5, NOW);

        GameWeek.Forecast newest = new GameWeek.Forecast(58, 10, 97, "Rain", NOW.minusSeconds(3600));
        assertThat(only(16).forecast()).isEqualTo(newest);

        // Once it is final too: the page shows the last forecast there was.
        db.jdbc.update("UPDATE games SET away_score = 17, home_score = 20 WHERE id = ?", game);
        assertThat(only(16).home().score()).isEqualTo(20);
        assertThat(only(16).forecast()).isEqualTo(newest);
    }

    @Test
    void aGameThatMovedDoesNotKeepTheOldTimesForecast() {
        long game = game(16, phi, hou, SUNDAY, "PHI00", "Home");
        forecast(game, THURSDAY_NIGHT, NOW, 58, 10, 97, NOW);

        assertThat(only(16).forecast()).isNull();
    }

    @Test
    void aValueWeatherGovDidNotGiveStaysUnknown() {
        long game = game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        forecast(game, THURSDAY_NIGHT, NOW, null, null, null, NOW);

        assertThat(only(16).forecast().wind()).isNull();
        assertThat(only(16).forecast().rainChance()).isNull();
    }

    /** Owner decision 2026-12-23: a moving roof's weather is saved, and counts once the roof is known open. */
    @Test
    void weatherCountsUnderAMovingRoofOnlyWhenItIsKnownOpen() {
        long game = game(16, hou, phi, THURSDAY_NIGHT, "HOU00", "Home");
        forecast(game, THURSDAY_NIGHT, NOW, 58, 10, 97, NOW);
        assertThat(only(16).roof()).isEqualTo(Roof.RETRACTABLE);
        assertThat(only(16).forecast()).isNull();

        roof(game, "closed");
        assertThat(only(16).roof()).isEqualTo(Roof.INDOORS);
        assertThat(only(16).forecast()).isNull();

        roof(game, "open");
        assertThat(only(16).roof()).isEqualTo(Roof.OUTDOORS);
        assertThat(only(16).forecast()).isNotNull();
    }

    /** 2026's Philadelphia at Jacksonville: London, filed under the home team's own stadium. */
    @Test
    void aGameAbroadHasNoStadiumOfOursHoweverItIsFiled() {
        game(3, phi, hou, NOW.minusSeconds(90L * 86400), "PHI00", "Home");
        roof(game(5, phi, hou, SUNDAY, "PHI00", "Neutral"), "outdoors");
        game(6, phi, hou, SUNDAY, "LON00", "Neutral");

        for (int week : new int[] {5, 6}) {
            Game game = only(week);
            assertThat(game.abroad()).as("week " + week).isTrue();
            assertThat(game.stadium()).isNull();
            assertThat(game.roof()).isNull();
        }
        assertThat(only(3).abroad()).isFalse();
    }

    @Test
    void aDelistedGameIsNotInTheWeekAndAGameWithNoTimeIsLast() {
        db.delist(game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home"));
        long later = game(16, hou, phi, null, "HOU00", "Home");
        long sunday = game(16, db.team("DET"), db.team("NYG"), SUNDAY, "DET00", "Home");

        assertThat(controller(NOW).week(2026, 16).games()).extracting(Game::id).containsExactly(sunday, later);
    }

    /** StartingQuarterbacksTests has who he is. This is whose he is, and that no chart is no name. */
    @Test
    void eachSideCarriesItsOwnQuarterback() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        long stroud = db.player("C.J. Stroud", "QB", hou);
        db.roster(2026, 16, stroud, hou, "ACT");
        db.charted(stroud, NOW, 1, null);

        assertThat(only(16).away().quarterback()).isEqualTo(new Quarterback(stroud, "C.J. Stroud"));
        assertThat(only(16).away().returningQuarterback()).isNull();
        assertThat(only(16).home().quarterback()).isNull();
        assertThat(only(16).home().returningQuarterback()).isNull();
    }

    /** Stroud threw in week 14, missed week 15 hurt, and is healthy with Davis Mills still first on the chart. */
    @Test
    void aSideNamesItsReturningQuarterbackBesideTheOneTheChartHasFirst() {
        long stroud = db.player("C.J. Stroud", "QB", hou);
        long mills = db.player("Davis Mills", "QB", hou);
        for (int week = 14; week <= 15; week++) {
            long game = game(week, phi, hou, THURSDAY_NIGHT.minus(Duration.ofDays(7L * (16 - week))), "PHI00", "Home");
            db.stats(week == 14 ? stroud : mills, game, hou, new double[StatKey.COUNT], 30, 0, 0);
        }
        db.roster(2026, 15, stroud, hou, "RES");
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        db.roster(2026, 16, stroud, hou, "ACT");
        db.roster(2026, 16, mills, hou, "ACT");
        db.charted(mills, NOW, 1, null);
        db.charted(stroud, NOW, 2, null);

        assertThat(only(16).away().quarterback()).isEqualTo(new Quarterback(mills, "Davis Mills"));
        assertThat(only(16).away().returningQuarterback()).isEqualTo(new Quarterback(stroud, "C.J. Stroud"));
        assertThat(only(16).home().returningQuarterback()).isNull();

        db.injury(2026, 16, stroud, hou, "Questionable");
        assertThat(only(16).away().quarterback()).isEqualTo(new Quarterback(mills, "Davis Mills"));
        assertThat(only(16).away().returningQuarterback()).as("with a game status, only the one it has first").isNull();
    }

    /** The regular season's week is the one the projections are on; then the playoffs, then none. */
    @Test
    void withoutAWeekItIsTheOneBeingPlayed() {
        game(16, phi, hou, THURSDAY_NIGHT, "PHI00", "Home");
        game(17, hou, phi, THURSDAY_NIGHT.plus(Duration.ofDays(7)), "HOU00", "Home");
        Instant wildCard = Instant.parse("2027-01-17T18:00:00Z");
        db.game(2026, 19, "WC", phi, hou, wildCard);

        assertThat(controller(NOW).week(null, null).week()).isEqualTo(16);
        assertThat(controller(wildCard.minusSeconds(86400)).week(null, null).week()).isEqualTo(19);
        GameWeek over = controller(wildCard.plus(Duration.ofDays(1))).week(null, null);
        assertThat(over.week()).isNull();
        assertThat(over.season()).isEqualTo(2026);
        assertThat(over.games()).isEmpty();
    }

    private Game only(int week) {
        var games = controller(NOW).week(2026, week).games();
        assertThat(games).hasSize(1);
        return games.getFirst();
    }

    private GameController controller(Instant now) {
        IngestProperties ingest = new IngestProperties(null, null, null, 2020, null, false, false, false, null);
        GameQueryRepository games = new GameQueryRepository(db.jdbc);
        return new GameController(games,
                new StartingQuarterbacks(db.jdbc, new AvailabilityService(db.jdbc), db.regularQuarterbacks()),
                new CurrentWeek(new CurrentTargetWeek(new TargetWeekResolver(db.jdbc), 0), games, ingest,
                        Clock.fixed(now, ZoneOffset.UTC)));
    }

    private long game(int week, int home, int away, Instant kickoff, String stadium, String location) {
        long id = db.game(2026, week, home, away, kickoff);
        db.jdbc.update("UPDATE games SET stadium_id = ?, location = ? WHERE id = ?", stadium, location, id);
        return id;
    }

    private void line(long game, String spread, String total) {
        db.jdbc.update("UPDATE games SET spread_line = ?, total_line = ? WHERE id = ?",
                spread == null ? null : new BigDecimal(spread), new BigDecimal(total), game);
    }

    private void roof(long game, String roof) {
        db.jdbc.update("UPDATE games SET roof = ? WHERE id = ?", roof, game);
    }

    private void forecast(long game, Instant kickoff, Instant issued, Integer temp, Integer wind, Integer rain,
            Instant fetched) {
        db.jdbc.update("""
                INSERT INTO game_forecast (game_id, issued_at, kickoff_at, temp, wind, rain_chance, short_text, fetched_at)
                VALUES (?, ?, ?, ?, ?, ?, 'Rain', ?)
                """, game, Timestamp.from(issued), Timestamp.from(kickoff), temp, wind, rain, Timestamp.from(fetched));
    }
}
