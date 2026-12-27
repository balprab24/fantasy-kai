package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.leagues.RankedPlayers.Line;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.HistoricalGame;
import com.fantasykai.projections.JdbcProjectionInputs;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.StartingQuarterbacks;
import com.fantasykai.projections.WeightedAverageProjectionProvider;
import com.fantasykai.query.StreamerQueryRepository;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.Ruleset;
import com.fantasykai.scoring.StatKey;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.streamers.StreamerResults;
import com.fantasykai.streamers.StreamerRows;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Rest-of-season expected points against a real schema: games decide the weeks and the byes,
 * rosters and the injury report decide who plays, and the provider's line decides how much.
 */
class RestOfSeasonTests {

    /** 2030: far from any real season, so nothing loaded locally can leak in. */
    private static final int SEASON = 2030;
    /** Week 3 kicks off after this; weeks 1-2 are history. */
    private static final Instant NOW = Instant.parse("2030-09-20T12:00:00Z");
    private static final ResolvedRuleset REC_YD = ResolvedRuleset.compile(
            new Ruleset(1, Map.of(StatKey.REC_YD, 0.1, StatKey.REC, 1.0), Map.of(), List.of()));

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private RestOfSeason restOfSeason;
    private int buf;
    private int nyj;
    private int mia;

    @BeforeEach
    void seed() {
        db.reset();
        buf = db.team("BUF");
        nyj = db.team("NYJ");
        mia = db.team("MIA");
        restOfSeason = new RestOfSeason(db.jdbc, new JdbcProjectionInputs(db.jdbc),
                new WeightedAverageProjectionProvider(), new AvailabilityService(db.jdbc),
                new StartingQuarterbacks(db.jdbc, new AvailabilityService(db.jdbc), db.regularQuarterbacks()),
                new StreamerQueryRepository(db.jdbc), new StreamerResults(db.jdbc),
                Clock.fixed(NOW, ZoneOffset.UTC));
        // Weeks 1-6. BUF plays every week but week 5 (its bye); NYJ every week; MIA fills in.
        for (int week = 1; week <= 6; week++) {
            Instant kickoff = Instant.parse("2030-09-08T17:00:00Z").plusSeconds(7L * 86400 * (week - 1));
            if (week != 5) {
                db.game(SEASON, week, buf, week == 3 ? mia : nyj, kickoff);
            } else {
                db.game(SEASON, week, nyj, mia, kickoff);
            }
        }
    }

    private long receiver(String name, int team) {
        long id = db.player(name, "WR", team);
        for (int week = 1; week <= 2; week++) {
            long game = db.jdbc.queryForObject("SELECT id FROM games WHERE season = ? AND week = ? "
                    + "AND (home_team_id = ? OR away_team_id = ?)", Long.class, SEASON, week, team, team);
            double[] stats = new double[StatKey.COUNT];
            stats[StatKey.REC.index()] = 5;
            stats[StatKey.REC_YD.index()] = 60;
            db.stats(id, game, team, new HistoricalGame(new SeasonWeek(SEASON, week), stats, 0, 0, 7));
        }
        return id;
    }

    /** Week 3 is being played, and the league's final is in week 6. */
    private static final LeagueWeeks WEEKS = new LeagueWeeks(LeagueWeeks.Phase.PLAYING, 3, 6, List.of(3, 4, 5, 6));

    /** Before Rankings has this week. */
    private Map<Long, Outlook> project(Long... rostered) {
        return project(List.of(), rostered);
    }

    private Map<Long, Outlook> project(List<Line> board, Long... rostered) {
        return restOfSeason.project(SEASON, WEEKS, List.of(rostered), REC_YD, LeagueStreamerRules.DEFAULT, board).players();
    }

    private static Line line(long player, double points, boolean ranked, double yards) {
        double[] usual = new double[StatKey.COUNT];
        usual[StatKey.REC_YD.index()] = yards;
        return new Line(player, points, ranked, new StatLine("WR", usual), null, null, false);
    }

    /** 5 catches and 60 yards a game under 1 + 0.1/yd: 11 a week, 0 on the bye. */
    @Test
    void aPlayerScoresHisLineEveryWeekExceptHisBye() {
        long player = receiver("Steady Receiver", buf);

        Outlook outlook = project(player).get(player);

        assertThat(outlook.status()).isEqualTo(RestOfSeason.Status.PROJECTED);
        assertThat(outlook.perGame().total()).isCloseTo(11.0, within(1e-9));
        assertThat(outlook.weekly()).containsExactly(Map.entry(3, 11.0), Map.entry(4, 11.0),
                Map.entry(5, 0.0), Map.entry(6, 11.0));
        assertThat(outlook.usual()).isEqualTo(outlook.perGame().total());
        assertThat(outlook.points()).as("a week, his bye counted").isCloseTo(8.25, within(1e-9));
    }

    /** This week is Rankings' number, whatever moved it. The rest are his usual line, which nothing about this week moves. */
    @Test
    void thisWeekIsRankingsNumberAndTheRestAreHisUsualOne() {
        long moved = receiver("Moved By The Weather", buf);
        long out = receiver("Off The Board", buf);
        long bye = receiver("Not On This Board", nyj);

        var players = project(List.of(line(moved, 13.7, true, 90), line(out, 9.9, false, 120)), moved, out, bye);

        assertThat(players.get(moved).weekly()).containsExactly(Map.entry(3, 13.7), Map.entry(4, 9.0),
                Map.entry(5, 0.0), Map.entry(6, 9.0));
        assertThat(players.get(out).week(3)).as("Rankings leaves him off: he does not play").isZero();
        assertThat(players.get(out).week(4)).isCloseTo(12.0, within(1e-9));
        assertThat(players.get(bye).week(3)).as("no line on this week's board").isZero();
        assertThat(players.get(bye).week(5)).isCloseTo(11.0, within(1e-9));
    }

    /** A free man has to have a number too, or nobody could be told to pick him up. */
    @Test
    void everybodyInTheLeagueAndOutsideItIsRankedByWhatIsLeft() {
        long mine = receiver("On A Team", buf);
        long free = receiver("On No Team", nyj);
        long retired = db.player("On No Roster", "WR", mia);
        db.roster(SEASON, 3, mine, buf, "ACT");
        db.roster(SEASON, 3, free, nyj, "ACT");

        var players = project(mine);

        assertThat(players).containsKeys(mine, free).doesNotContainKey(retired);
        assertThat(players.get(free).rank()).as("NYJ has no game in week 3, and BUF none in week 5; NYJ sits week 3 only")
                .isNotNull();
        assertThat(List.of(players.get(mine).rank(), players.get(free).rank())).containsExactlyInAnyOrder(1, 2);
    }

    @Test
    void outMissesTheFirstWeekOnly_reserveMissesThemAll() {
        long out = receiver("Out This Week", buf);
        long reserve = receiver("On Injured Reserve", nyj);
        db.roster(SEASON, 3, out, buf, "ACT");
        db.injury(SEASON, 3, out, buf, "Out");
        db.roster(SEASON, 3, reserve, nyj, "RES");

        var players = project(out, reserve);

        assertThat(players.get(out).availability()).isEqualTo(AvailabilityStatus.OUT);
        assertThat(players.get(out).weekly()).containsExactly(Map.entry(3, 0.0), Map.entry(4, 11.0),
                Map.entry(5, 0.0), Map.entry(6, 11.0));
        assertThat(players.get(reserve).weekly().values()).containsOnly(0.0);
    }

    @Test
    void questionableAndDoubtfulPlay_noProbabilityIsInvented() {
        assertThat(RestOfSeason.plays(3, 3, buf, AvailabilityStatus.QUESTIONABLE, Map.of(3, Set.of(buf)))).isTrue();
        assertThat(RestOfSeason.plays(3, 3, buf, AvailabilityStatus.DOUBTFUL, Map.of(3, Set.of(buf)))).isTrue();
        assertThat(RestOfSeason.plays(3, 3, null, AvailabilityStatus.AVAILABLE, Map.of(3, Set.of(buf))))
                .as("no team, no game").isFalse();
        assertThat(RestOfSeason.plays(4, 3, buf, AvailabilityStatus.NOT_ON_ROSTER, Map.of(4, Set.of(buf)))).isFalse();
    }

    @Test
    void aRookieWithNoGameIsFlagged_aKickerIsNotModelledBeforeTheFirstRun() {
        long rookie = db.player("First Snap Pending", "RB", buf);
        long kicker = db.player("Kicker", "K", buf);

        var players = project(rookie, kicker);

        assertThat(players.get(rookie).status()).isEqualTo(RestOfSeason.Status.NO_PROJECTION);
        assertThat(players.get(kicker).status()).isEqualTo(RestOfSeason.Status.NOT_MODELED);
        assertThat(players.get(rookie).week(3)).isZero();
        assertThat(players.get(rookie).usual()).as("not 0: we do not know").isNull();
        assertThat(players.get(kicker).usual()).isNull();
    }

    /** His line is another one every week. No line is 0: his bye, or a week somebody else kicks. */
    @Test
    void aKickerAndADefenseHaveALineForEachWeek() {
        long kicker = db.player("Kicker", "K", buf);
        long cut = db.player("Cut Kicker", "K", buf);
        long bills = TeamDefense.candidate(buf);
        long week3 = db.jdbc.queryForObject("SELECT id FROM games WHERE season = ? AND week = 3", Long.class, SEASON);
        new StreamerRows(SEASON).defense(3, buf, week3, 14.0).defense(4, buf, week3, 28.0)
                .kicker(3, kicker, buf, week3, 20).kicker(6, kicker, buf, week3, 30).save(db.jdbc, NOW);

        var projection = restOfSeason.project(SEASON, WEEKS, List.of(kicker, cut, bills), REC_YD,
                LeagueStreamerRules.DEFAULT, List.of());

        Outlook defense = projection.players().get(bills);
        assertThat(defense.status()).isEqualTo(RestOfSeason.Status.PROJECTED);
        assertThat(defense.week(3)).isGreaterThan(defense.week(4) + 2);
        assertThat(defense.week(5)).isZero();
        assertThat(defense.usual()).as("an average game").isCloseTo((defense.week(3) + defense.week(4)) / 2, within(1e-9));
        assertThat(defense.points()).as("a week, over all four").isCloseTo((defense.week(3) + defense.week(4)) / 4, within(1e-9));
        assertThat(projection.players().get(kicker).week(6)).isGreaterThan(projection.players().get(kicker).week(3));
        assertThat(projection.players().get(kicker).week(4)).isZero();
        assertThat(projection.players().get(cut).status()).isEqualTo(RestOfSeason.Status.NO_PROJECTION);
        assertThat(projection.notProjected()).isEmpty();

        // The league's own table: allowing 14 to 20 is worth 20 more here.
        LeagueStreamerRules rich = LeagueStreamerRules.of(Map.of("pts_allow_14_20", 21.0));
        assertThat(rich.kickersOwn()).isFalse();
        assertThat(rich.defensesOwn()).isTrue();
        var own = restOfSeason.project(SEASON, WEEKS, List.of(bills), REC_YD, rich, List.of());
        assertThat(own.players().get(bills).week(3)).isBetween(3.0, 21.0);
    }

    /** A week-3 stat row (a Thursday game, say) is not history for week 3's projection. */
    @Test
    void theFirstRemainingWeekIsNeverItsOwnHistory() {
        long player = receiver("Thursday Receiver", buf);
        long week3 = db.jdbc.queryForObject("SELECT id FROM games WHERE season = ? AND week = 3", Long.class, SEASON);
        double[] big = new double[StatKey.COUNT];
        big[StatKey.REC.index()] = 15;
        big[StatKey.REC_YD.index()] = 250;
        db.stats(player, week3, buf, new HistoricalGame(new SeasonWeek(SEASON, 3), big, 0, 0, 20));

        Outlook outlook = project(player).get(player);

        assertThat(outlook.perGame().total()).isCloseTo(11.0, within(1e-9));
    }
}
