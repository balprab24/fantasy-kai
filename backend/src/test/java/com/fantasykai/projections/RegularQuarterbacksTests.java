package com.fantasykai.projections;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projections.RegularQuarterbacks.PastGame;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.signals.WeekSignals;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Who a team's regular quarterback is once he is healthy again, and what that is read from. */
class RegularQuarterbacksTests {

    private static final SeasonWeek WEEK_16 = new SeasonWeek(2026, 16);
    private static final Instant SUNDAY = Instant.parse("2026-12-27T18:00:00Z");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private int phi;
    private int hou;
    private long hurts;
    private long mckee;

    // ---- the rule. Newest game first: who threw the most, and who missed it hurt ------------------

    /** Out four games, which is all a reserve list needs to make his stand-in the regular by the plain count. */
    @Test
    void aStarterWhoWasOutForWeeksIsStillTheRegularOnceHeIsHealthy() {
        List<PastGame<String>> games = games(4, game("McKee", "Hurts"), 4, game("Hurts"));
        assertThat(WeekSignals.regularQuarterback(games.stream().map(PastGame::threwMost).toList())).contains("McKee");
        assertThat(returning("McKee", games)).isEqualTo("Hurts");

        assertThat(returning("McKee", games(7, game("McKee", "Hurts"), 1, game("Hurts")))).isEqualTo("Hurts");
        assertThat(returning("McKee", games(8, game("McKee", "Hurts"), 0, game("Hurts"))))
                .as("none of the eight is left to say so").isNull();
    }

    /** He was never hurt, so the chart has the other man first because the team does. */
    @Test
    void aBenchedStarterIsNotReturning() {
        assertThat(returning("McKee", games(1, game("McKee"), 7, game("Hurts")))).isNull();
        assertThat(returning("McKee", games(0, game("McKee"), 8, game("Hurts")))).as("benched since the last one").isNull();
    }

    /** Healthy for the last game and the other man played it. Before that he was out, and before that he started. */
    @Test
    void norIsOneWhoSatOutTheLastGameHealthy() {
        List<PastGame<String>> games = new ArrayList<>(List.of(game("McKee")));
        games.addAll(games(1, game("McKee", "Hurts"), 6, game("Hurts")));
        assertThat(returning("McKee", games)).isNull();
    }

    /** He came back and played, and the chart is still where it was. */
    @Test
    void oneWhoPlayedTheLastGameIsReturningUntilTheChartSaysSo() {
        List<PastGame<String>> games = new ArrayList<>(List.of(game("Hurts")));
        games.addAll(games(4, game("McKee", "Hurts"), 3, game("Hurts")));
        assertThat(returning("McKee", games)).isEqualTo("Hurts");
        assertThat(returning("Hurts", games)).as("the chart has him first, and McKee only filled in").isNull();
    }

    /**
     * McKee started five for Hurts, missed one of them hurt himself, and Hurts is first on the chart again. Five of
     * the seven games McKee was healthy for were his, but the two they were both healthy for were Hurts's.
     */
    @Test
    void aStandInWhoWasHurtOnceIsNotTheRegular() {
        List<PastGame<String>> games = new ArrayList<>(games(3, game("McKee", "Hurts"), 1, game("Payton", "Hurts", "McKee")));
        games.addAll(games(2, game("McKee", "Hurts"), 2, game("Hurts")));
        assertThat(returning("Hurts", games)).isNull();
        assertThat(returning("Payton", games)).as("behind Payton, McKee is ahead of Hurts").isEqualTo("McKee");
    }

    /** Each threw while the other was hurt, and neither is first now. */
    @Test
    void ofTwoWhoFitItIsTheOneWhoThrewInTheNewerGame() {
        List<PastGame<String>> games = games(3, game("Hurts", "McKee"), 5, game("McKee", "Hurts"));
        assertThat(returning("Payton", games)).isEqualTo("Hurts");
        assertThat(RegularQuarterbacks.healthyAgain("McKee"::equals, "Payton", games)).contains("McKee");
    }

    /** He is behind on the chart and hurt, or has left. Either way he is not one of the healthy men behind the first. */
    @Test
    void onlyAHealthyManBehindTheFirstCanBe() {
        List<PastGame<String>> games = games(4, game("McKee", "Hurts"), 4, game("Hurts"));
        assertThat(RegularQuarterbacks.healthyAgain("Payton"::equals, "McKee", games)).isEmpty();
    }

    /** On a Tuesday Monday's stats are not in, so nobody is known to have missed it or to have played it. */
    @Test
    void aGameNobodyKnowsAboutSaysNothing() {
        List<PastGame<String>> back = new ArrayList<>(List.of(new PastGame<>(null, Set.of())));
        back.addAll(games(3, game("McKee", "Hurts"), 4, game("Hurts")));
        assertThat(returning("McKee", back)).isEqualTo("Hurts");

        List<PastGame<String>> hurt = new ArrayList<>(List.of(new PastGame<>(null, Set.of("Hurts"))));
        hurt.addAll(games(0, game("McKee"), 7, game("Hurts")));
        assertThat(returning("McKee", hurt)).as("nobody can say yet that he missed it").isNull();
        assertThat(returning("McKee", List.of(new PastGame<>(null, Set.of("Hurts"))))).isNull();
        assertThat(returning("McKee", List.of())).isNull();
    }

    // ---- what it is read from ------------------------------------------------------------------

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
        hurts = db.player("Jalen Hurts", "QB", phi);
        mckee = db.player("Tanner McKee", "QB", phi);
    }

    /** Every way to have missed it hurt, one a game, and after them every way not to have. */
    @Test
    void missedHurtIsListedHurtOrOnAReserveListAndNotOnTheField() {
        long[] game = new long[16];
        for (int week = 8; week <= 15; week++) {
            game[week] = played(2026, week, mckee);
            db.roster(2026, week, hurts, phi, week == 15 ? "RES" : week == 9 ? "INA" : "ACT");
        }
        db.injury(2026, 14, hurts, phi, "Out");
        db.injury(2026, 13, hurts, phi, "Doubtful");
        db.injury(2026, 12, hurts, phi, "Questionable");
        db.injury(2026, 11, hurts, phi, "Questionable");
        threw(hurts, game[11], 1);
        db.injury(2026, 10, hurts, phi, "Questionable");
        db.appearance(hurts, game[10], phi, 1);
        db.injury(2026, 8, hurts, phi, null);
        // Neither is a game he missed: one was somebody else's, and the other came off the schedule.
        int dal = db.team("DAL");
        db.game(2026, 11, hou, dal, SUNDAY.minus(Duration.ofDays(35)));
        db.delist(db.game(2026, 10, phi, dal, SUNDAY.minus(Duration.ofDays(42))));

        assertThat(eagles()).extracting(PastGame::missedHurt).containsExactly(Set.of(hurts), Set.of(hurts),
                Set.of(hurts), Set.of(hurts), Set.of(), Set.of(), Set.of(), Set.of());
        assertThat(eagles()).extracting(PastGame::threwMost).containsOnly(mckee);
    }

    /** Hurt with Houston in week 14, and Philadelphia's since. A receiver is nobody's quarterback, whoever he threw to. */
    @Test
    void aTeamsGamesAreItsOwnQuarterbacks() {
        long fourteen = played(2026, 14, mckee);
        played(2026, 15, mckee);
        db.roster(2026, 14, hurts, hou, "RES");
        db.roster(2026, 15, hurts, phi, "RES");
        long smith = db.player("DeVonta Smith", "WR", phi);
        threw(smith, fourteen, 60);
        db.roster(2026, 15, smith, phi, "RES");
        long stroud = db.player("C.J. Stroud", "QB", hou);
        db.stats(stroud, fourteen, hou, new double[StatKey.COUNT], 40, 0, 0);
        threw(mckee, db.game(2026, 13, phi, db.team("DAL"), SUNDAY.minus(Duration.ofDays(21))), 0);

        assertThat(eagles()).as("and in the oldest he only ran").containsExactly(new PastGame<>(mckee, Set.of(hurts)),
                new PastGame<>(mckee, Set.of()), new PastGame<>(null, Set.of()));
        assertThat(db.regularQuarterbacks().read(WEEK_16).get(hou))
                .containsExactly(new PastGame<>(null, Set.of()), new PastGame<>(stroud, Set.of(hurts)));
    }

    /** Last season's games are his team's too, but what he missed then is not this season's injury. */
    @Test
    void lastSeasonsGamesSayWhoThrewAndNotWhoWasHurt() {
        played(2025, 17, hurts);
        played(2025, 18, mckee);
        db.roster(2025, 18, hurts, phi, "RES");
        db.game(2025, 19, "WC", phi, hou, SUNDAY.minus(Duration.ofDays(350)));
        played(2026, 1, hurts);
        db.delist(played(2026, 2, mckee));
        for (int week = 9; week <= 15; week++) {
            db.game(2026, week, phi, hou, SUNDAY.minus(Duration.ofDays(7L * (16 - week))));
        }
        played(2026, 16, mckee);

        assertThat(db.regularQuarterbacks().read(new SeasonWeek(2026, 3)).get(phi)).containsExactly(
                new PastGame<>(hurts, Set.of()), new PastGame<>(mckee, Set.of()), new PastGame<>(hurts, Set.of()));
        assertThat(eagles()).as("the last eight, and seven of them have no stats").hasSize(8)
                .endsWith(new PastGame<>(hurts, Set.of())).startsWith(new PastGame<>(null, Set.of()));
    }

    /** The board asks on every request. What it hears is up to a minute old, and another week is another question. */
    @Test
    void theLastGamesAreReadOnceAMinute() {
        Instant[] now = {SUNDAY};
        RegularQuarterbacks regulars = new RegularQuarterbacks(db.jdbc, new Clock() {
            @Override
            public Instant instant() {
                return now[0];
            }

            @Override
            public ZoneId getZone() {
                return ZoneOffset.UTC;
            }

            @Override
            public Clock withZone(ZoneId zone) {
                return this;
            }
        }, 60);
        assertThat(regulars.lastGames(WEEK_16)).isEmpty();
        played(2026, 15, mckee);
        now[0] = SUNDAY.plusSeconds(59);
        assertThat(regulars.lastGames(WEEK_16)).isEmpty();
        assertThat(regulars.lastGames(new SeasonWeek(2026, 17))).isNotEmpty();
        assertThat(regulars.lastGames(WEEK_16)).as("asking for another week costs this one nothing").isEmpty();
        now[0] = SUNDAY.plusSeconds(60);
        assertThat(regulars.lastGames(WEEK_16)).isNotEmpty().isEqualTo(regulars.read(WEEK_16));

        played(2026, 14, mckee);
        now[0] = SUNDAY.minusSeconds(3600);
        assertThat(regulars.lastGames(WEEK_16).get(phi)).as("a clock put back does not make it newer").hasSize(2);
    }

    private static PastGame<String> game(String threwMost, String... missedHurt) {
        return new PastGame<>(threwMost, Set.of(missedHurt));
    }

    private static List<PastGame<String>> games(int newer, PastGame<String> newest, int older, PastGame<String> oldest) {
        List<PastGame<String>> games = new ArrayList<>();
        for (int i = 0; i < newer; i++) {
            games.add(newest);
        }
        for (int i = 0; i < older; i++) {
            games.add(oldest);
        }
        return games;
    }

    /** With everybody but {@code first} healthy behind him. */
    private static String returning(String first, List<PastGame<String>> games) {
        return RegularQuarterbacks.healthyAgain(name -> !name.equals(first), first, games).orElse(null);
    }

    private List<PastGame<Long>> eagles() {
        return db.regularQuarterbacks().read(WEEK_16).get(phi);
    }

    /** A game Philadelphia played, with {@code quarterback} throwing the most. */
    private long played(int season, int week, long quarterback) {
        long game = db.game(season, week, phi, hou, SUNDAY.minus(Duration.ofDays(7L * (16 - week) + 364L * (2026 - season))));
        threw(quarterback, game, 30);
        return game;
    }

    private void threw(long player, long game, int passes) {
        db.stats(player, game, phi, new double[StatKey.COUNT], passes, 0, 0);
    }
}
