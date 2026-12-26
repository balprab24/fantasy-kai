package com.fantasykai.streamers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.projections.AvailabilityService;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.query.GameQueryRepository;
import com.fantasykai.query.StreamerQueryRepository;
import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.streamers.StreamerForm.Matchup;
import com.fantasykai.streamers.StreamerForm.TeamGame;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;

/**
 * The job on a real schema. Philadelphia beat Houston 24 to 14 in week 15: Houston's score is six by its defense, on a
 * fumble, and two on a safety. They meet again in week 16 with a line, and in week 17 without one.
 */
class StreamerJobTests {

    private static final Instant WEEK_15 = Instant.parse("2026-12-20T18:00:00Z");
    private static final Instant WEEK_16 = Instant.parse("2026-12-27T18:00:00Z");
    private static final Instant WEEK_17 = Instant.parse("2027-01-03T18:00:00Z");
    private static final Instant THURSDAY = Instant.parse("2026-12-24T11:05:00Z");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final StreamerModel model = StreamerModel.load(StreamerModel.CURRENT);
    private int phi;
    private int hou;
    private long played;
    private long next;
    private long later;
    private long elliott;
    private long fairbairn;

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
        played = db.game(2026, 15, phi, hou, WEEK_15);
        db.jdbc.update("UPDATE games SET home_score = 24, away_score = 14 WHERE id = ?", played);
        next = db.game(2026, 16, phi, hou, WEEK_16);
        db.jdbc.update("UPDATE games SET spread_line = 3, total_line = 44, roof = 'outdoors' WHERE id = ?", next);
        later = db.game(2026, 17, hou, phi, WEEK_17);
        defended("Eagle", phi, 3, 1, 90, 0, 0, 280);
        defended("Texan", hou, 2, 0, 110, 1, 1, 330);
        elliott = kicker("Jake Elliott", phi, 2, 1);
        fairbairn = kicker("Ka'imi Fairbairn", hou, 1, 3);
    }

    /** One man with all of his team's stats: what it made on defense, and what its offense gave away. */
    private void defended(String name, int team, double sacks, int interceptions, int rushed, int fumbleTd, int safeties,
            int yardsAllowed) {
        long id = db.player(name, "LB", team);
        db.played(id, played, team);
        db.jdbc.update("UPDATE player_game_stats SET def_sacks = ?, def_int = ?, rush_yd = ?, pass_att = 30, pass_td = 2"
                + " WHERE player_id = ?", sacks, interceptions, rushed, id);
        db.jdbc.update("INSERT INTO defense_game_stats (team_id, game_id, fumble_td, safeties, yards_allowed)"
                + " VALUES (?, ?, ?, ?, ?)", team, played, fumbleTd, safeties, yardsAllowed);
    }

    /** He made so many from 40 to 49, each from 44, and one from there was missed. */
    private long kicker(String name, int team, int made, int extra) {
        long id = db.player(name, "K", team);
        db.roster(2026, 15, id, team, "ACT");
        db.played(id, played, team);
        db.jdbc.update("UPDATE player_game_stats SET fg_att = ?, fg_made = ?, fg_made_40_49 = ?, pat_att = ?, pat_made = ?"
                + " WHERE player_id = ?", made + 1, made, made, extra, extra, id);
        db.jdbc.update("INSERT INTO kicker_game_stats VALUES (?, ?, 0, 0, 0, 1, 0, 0, ?, ?)", id, played, 44 * made, 14 * made);
        return id;
    }

    /** The line, the last meeting and the wind go in; the model's own line comes out. */
    @Test
    void aDefenseAndAKickerAreProjectedFromWhatIsStored() {
        db.jdbc.update("INSERT INTO game_forecast (game_id, issued_at, kickoff_at, wind, fetched_at)"
                + " SELECT id, now(), kickoff_at, 12, now() FROM games WHERE id = ?", next);

        StreamerJob.Run run = run(THURSDAY);

        assertThat(run).isEqualTo(new StreamerJob.Run(2026, 16, 4, 4, 4, 0));
        // Philadelphia allowed 14, less 6 for the fumble and 2 for the safety: 6 pays 7, where 10 would pay 4. Houston passed for 280 less 110 rushing.
        double[] line = new double[StreamerStat.COUNT];
        line[StreamerStat.SACKS.ordinal()] = 3;
        line[StreamerStat.INTERCEPTIONS.ordinal()] = 1;
        line[StreamerStat.POINTS_ALLOWED.ordinal()] = 6;
        line[StreamerStat.YARDS_ALLOWED.ordinal()] = 280;
        StreamerForm<Long> form = new StreamerForm<>(model.halfLife());
        form.played("PHI", TeamGame.of(line, 2, 0, 240, 2, 30));
        form.played("HOU", TeamGame.of(new double[StreamerStat.COUNT], 3, 0, 170, 2, 30));
        double[] inputs = form.defense("PHI", "HOU", new Matchup(true, 3, 44, false, 12), Double.NaN);
        assertThat(inputs).startsWith(20.5, 3, 1, 3, 0, (170 + 40) / 33.0, 3, 1);
        Map<String, Object> stored = defense(phi, 16);
        assertThat(stored).containsEntry("opponent_points", 20.5).containsEntry("sacks_given_up", 3.0);
        for (StreamerStat stat : StreamerStat.values()) {
            if (!stat.kicking()) {
                assertThat((Double) stored.get(stat.json())).as(stat.json())
                        .isEqualTo(model.defenseLine(inputs)[stat.ordinal()], within(1e-9));
            }
        }

        // 23.5 expected, 44 in all, outdoors in 12 miles an hour, at home, three tries: 2 x 4, 1 extra, less the miss.
        double[] kicker = model.kickerLine(new double[] {23.5, 44, 0, 12, 1, 3, 8});
        assertThat(kicker(elliott, 16)).containsEntry("team_points", 23.5).containsEntry("wind", 12.0)
                .containsEntry("indoors", false);
        assertThat((Double) kicker(elliott, 16).get("fg_made_40_49"))
                .isEqualTo(kicker[StreamerStat.FG_MADE_40_49.ordinal()], within(1e-9));
        assertThat((Double) kicker(elliott, 16).get("pat_made"))
                .isEqualTo(kicker[StreamerStat.PAT_MADE.ordinal()], within(1e-9));
    }

    /** Pressure and pace from the last meeting, the forecast, and a starter who is out: each reaches the model as itself. */
    @Test
    void whatV3AddedGoesInToo() {
        db.jdbc.update("INSERT INTO team_game_plays VALUES (?, ?, 40, 10, 20, 640), (?, ?, 30, 3, 10, 280)", hou, played, phi, played);
        db.jdbc.update("INSERT INTO game_forecast (game_id, issued_at, kickoff_at, wind, temp, rain_chance, fetched_at)"
                + " SELECT id, now(), kickoff_at, 12, 30, 40, now() FROM games WHERE id = ?", next);
        long starter = db.player("Starter", "CB", phi);
        long reserve = db.player("On A Reserve List", "S", phi);
        long backup = db.player("Backup", "LB", phi);
        for (long man : List.of(starter, reserve, backup)) {
            db.jdbc.update("INSERT INTO defense_game_snaps VALUES (?, ?, ?, ?)", man, played, phi, man == backup ? 49.99 : 50);
            db.roster(2026, 16, man, phi, man == reserve ? "RES" : "ACT");
            if (man != reserve) {
                db.injury(2026, 16, man, phi, "Out");
            }
        }

        run(THURSDAY);

        assertThat(defense(phi, 16)).containsEntry("pressure_allowed", .25).containsEntry("opponent_pace", 32.0)
                .containsEntry("own_pace", 28.0).containsEntry("indoors", false).containsEntry("wind", 12.0)
                .containsEntry("temp", 30.0).containsEntry("rain_chance", 40.0).containsEntry("starters_out", 2);
        assertThat(defense(phi, 17)).as("a man who is Out this week is back, and one on a reserve list is not")
                .containsEntry("starters_out", 1).containsEntry("temp", null).containsEntry("rain_chance", null);
        assertThat(defense(hou, 16)).as("nobody stored who plays for them").containsEntry("starters_out", null)
                .containsEntry("pressure_allowed", .1);

        // The last meeting as v3's own inputs: ten degrees under 40, and a 40% chance of rain.
        StreamerForm<Long> form = new StreamerInputs(db.jdbc, new AvailabilityService(db.jdbc), db.regularQuarterbacks(),
                Clock.systemUTC())
                .form(model.halfLife());
        double[] inputs = form.defense("PHI", "HOU", new Matchup(true, 3, 44, false, 12, 30, .4), 2);
        assertThat(java.util.Arrays.copyOfRange(inputs, 9, 17)).containsExactly(.25, 32, 28, 0, 12, 10, .4, 2);
        assertThat((Double) defense(phi, 16).get("sacks"))
                .isEqualTo(model.defenseLine(inputs)[StreamerStat.SACKS.ordinal()], within(1e-9));
    }

    /** Indoors there is no wind, cold or rain, whatever the forecast for the city says. */
    @Test
    void aForecastDoesNotReachADome() {
        db.jdbc.update("UPDATE games SET roof = 'dome' WHERE id = ?", next);
        db.jdbc.update("INSERT INTO game_forecast (game_id, issued_at, kickoff_at, wind, temp, rain_chance, fetched_at)"
                + " SELECT id, now(), kickoff_at, 30, 5, 100, now() FROM games WHERE id = ?", next);
        run(THURSDAY);
        assertThat(defense(phi, 16)).containsEntry("indoors", true).containsEntry("wind", null).containsEntry("temp", null)
                .containsEntry("rain_chance", null);
        StreamerForm<Long> form = new StreamerInputs(db.jdbc, new AvailabilityService(db.jdbc), db.regularQuarterbacks(),
                Clock.systemUTC())
                .form(model.halfLife());
        assertThat(java.util.Arrays.copyOfRange(form.defense("PHI", "HOU", new Matchup(true, 3, 44, true, 30, 5, 1), 0), 12, 16))
                .containsExactly(1, 0, 0, 0);
    }

    /**
     * The week this model takes over in. Thursday's game kicked off under v2, and its rows are what we said. Sunday's v2
     * rows were still open, so v3's take their place, and nobody is listed twice.
     */
    @Test
    void aWeekThatStartedUnderTheLastModelKeepsWhatItSaid() {
        int dal = db.team("DAL");
        int nyg = db.team("NYG");
        db.game(2026, 16, dal, nyg, THURSDAY.plusSeconds(3600));
        db.jdbc.update("UPDATE games SET home_score = 1, away_score = 2 WHERE id = ?", db.game(2026, 14, dal, nyg, WEEK_15.minusSeconds(604_800)));
        for (int team : new int[] {dal, nyg}) {
            db.jdbc.update("INSERT INTO defense_game_stats SELECT ?, id, 0, 0, 300 FROM games WHERE week = 14", team);
            long man = db.player("Man " + team, "LB", team);
            db.played(man, db.jdbc.queryForObject("SELECT id FROM games WHERE week = 14", Long.class), team);
            db.jdbc.update("UPDATE player_game_stats SET pass_att = 30 WHERE player_id = ?", man);
        }
        run(THURSDAY);
        db.jdbc.update("UPDATE defense_week_projection SET provider = 'streamers-v2'");
        db.jdbc.update("UPDATE kicker_week_projection SET provider = 'streamers-v2'");

        run(THURSDAY.plusSeconds(7200));

        assertThat(db.jdbc.queryForList("SELECT t.abbr || ' ' || p.week || ' ' || p.provider FROM defense_week_projection p"
                + " JOIN teams t ON t.id = p.team_id ORDER BY 1", String.class)).containsExactly("DAL 16 streamers-v2",
                "HOU 16 streamers-v3", "HOU 17 streamers-v3", "NYG 16 streamers-v2", "PHI 16 streamers-v3", "PHI 17 streamers-v3");
        StreamerQueryRepository rows = new StreamerQueryRepository(db.jdbc);
        assertThat(rows.defenses(2026, 16, StreamerModel.CURRENT)).extracting(d -> d.projected().team())
                .containsExactlyInAnyOrder("DAL", "NYG", "HOU", "PHI");
        assertThat(rows.kickers(2026, 16, StreamerModel.CURRENT)).hasSize(2);
        assertThat(rows.lines(2026, 16, 17, StreamerModel.CURRENT).defenses().get(dal))
                .extracting(StreamerQueryRepository.WeekLine::provider).containsExactly("streamers-v2");
        assertThat(rows.lines(2026, 16, 17, StreamerModel.CURRENT).defenses().get(phi)).hasSize(2);
    }

    /**
     * Philadelphia went for it on 2 of 2 at a short one and kicked on a long one. The league, both teams together, went on 2 of
     * 4 of the short ones and 0 of 1 of the long: 2 of 3 against (.5 + .5 + 0) of 3. Last week's game was in 2025.
     */
    @Test
    void goingForItIsBesideTheLeagueInTheSameSituations() {
        db.jdbc.update("INSERT INTO team_game_plays VALUES (?, ?, 1, 0, 1, 30), (?, ?, 1, 0, 1, 30)", phi, played, hou, played);
        db.jdbc.update("INSERT INTO team_game_fourth_downs VALUES (?, ?, '1 far early', 2, 2), (?, ?, '6+ far early', 1, 0),"
                + " (?, ?, '1 far early', 2, 0)", phi, played, phi, played, hou, played);
        run(THURSDAY);
        assertThat((Double) kicker(elliott, 16).get("goes_for_it")).isEqualTo(2 / 3.0, within(1e-12));
        assertThat((Double) kicker(elliott, 16).get("goes_for_it_normal")).isEqualTo(1 / 3.0, within(1e-12));
        assertThat(kicker(fairbairn, 16)).containsEntry("goes_for_it", 0.0);
        assertThat((Double) kicker(fairbairn, 16).get("goes_for_it_normal")).isEqualTo(.5, within(1e-12));
    }

    /** An older game counts for less, and a season is judged by itself and the one before it. */
    @Test
    void lastSeasonsFourthDownsCountForLess() {
        long old = db.game(2024, 15, phi, hou, Instant.parse("2024-12-15T18:00:00Z"));
        db.jdbc.update("INSERT INTO team_game_plays VALUES (?, ?, 1, 0, 1, 30), (?, ?, 1, 0, 1, 30)", phi, played, phi, old);
        db.jdbc.update("INSERT INTO team_game_fourth_downs VALUES (?, ?, '1 far early', 1, 1), (?, ?, '1 far early', 1, 0)",
                phi, played, phi, old);
        run(THURSDAY);
        double weight = Math.pow(.5, 1 / model.halfLife());
        assertThat((Double) kicker(elliott, 16).get("goes_for_it")).isEqualTo(1 / (1 + weight), within(1e-12));
        assertThat((Double) kicker(elliott, 16).get("goes_for_it_normal")).as("2024 is not 2026's normal")
                .isEqualTo(1 / (1 + weight), within(1e-12));
    }

    /** Elliott made 2 of 3 from the forties and Fairbairn 1 of 2, so kickers make 3 of 5 from there. */
    @Test
    void hisAccuracyIsByDistanceBesideTheLeagues() {
        run(THURSDAY);
        List<StreamerQueryRepository.KickerRow> rows = new StreamerQueryRepository(db.jdbc).kickers(2026, 16, StreamerModel.CURRENT);
        assertThat(rows).filteredOn(k -> k.playerId() == elliott).singleElement().satisfies(k -> {
            assertThat(k.facts().accuracy()).as("only from where he has tried").singleElement().satisfies(from -> {
                assertThat(from.distance()).isEqualTo("40-49");
                assertThat(from.made()).isEqualTo(2);
                assertThat(from.tries()).isEqualTo(3);
                assertThat(from.normal()).isEqualTo(.6, within(1e-12));
            });
            assertThat(k.facts().goesForIt()).as("no fourth downs stored is not a team that never goes for it").isNull();
        });
    }

    /** The facts are beside the projection and not in it: every number of the line is the same with them and without. */
    @Test
    void noFactMovesAProjection() {
        String lines = "SELECT to_jsonb(p) - '{goes_for_it,goes_for_it_normal,accuracy,generated_at}'::text[] FROM"
                + " kicker_week_projection p UNION ALL SELECT to_jsonb(p) - '{opponent_backup_qb,generated_at}'::text[]"
                + " FROM defense_week_projection p ORDER BY 1";
        long starter = quarterback("Starter", hou, 30);
        run(THURSDAY);
        List<String> before = db.jdbc.queryForList(lines, String.class);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", false);
        db.jdbc.update("INSERT INTO team_game_fourth_downs VALUES (?, ?, '1 far early', 2, 2)", phi, played);
        db.injury(2026, 16, starter, hou, "Out");
        run(THURSDAY);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", true);
        assertThat(db.jdbc.queryForList(lines, String.class)).isEqualTo(before);
    }

    private long quarterback(String name, int team, int passes) {
        long id = db.player(name, "QB", team);
        db.roster(2026, 15, id, team, "ACT");
        db.roster(2026, 16, id, team, "ACT");
        if (passes > 0) {
            db.played(id, played, team);
            db.jdbc.update("UPDATE player_game_stats SET pass_att = ? WHERE player_id = ?", passes, id);
        }
        return id;
    }

    /** Out this week is a backup this week. On a reserve list it is one for the weeks after too. */
    @Test
    void aBackupStartsWhenTheRegularQuarterbackIsOut() {
        long starter = quarterback("Starter", hou, 30);
        long backup = quarterback("Backup", hou, 5);
        db.injury(2026, 16, backup, hou, "Out");
        run(THURSDAY);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", false);
        assertThat(defense(hou, 16)).as("nobody stored who throws for Philadelphia").containsEntry("opponent_backup_qb", null);

        db.injury(2026, 16, starter, hou, "Doubtful");
        run(THURSDAY);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", true);
        assertThat(defense(phi, 17)).containsEntry("opponent_backup_qb", false);

        db.roster(2026, 16, starter, hou, "RES");
        run(THURSDAY);
        assertThat(defense(phi, 17)).containsEntry("opponent_backup_qb", true);
    }

    /** Sleeper rules him out on Sunday morning, after the last report. The same word on Thursday is about last week. */
    @Test
    void sleeperCanRuleHimOutOnTheDay() {
        long starter = quarterback("Starter", hou, 30);
        db.charted(starter, THURSDAY, 1, "Out");
        run(THURSDAY);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", false);
        Instant sunday = WEEK_16.minusSeconds(3600);
        db.charted(starter, sunday, 1, "Out");
        run(sunday);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", true);
        assertThat(defense(phi, 17)).containsEntry("opponent_backup_qb", false);
    }

    /** Hurt five weeks ago after three starts: the man who has thrown since is still the backup. Benched, he is not. */
    @Test
    void aStandInDoesNotBecomeTheRegularOneByStartingLong() {
        long starter = quarterback("Starter", hou, 0);
        long backup = quarterback("Backup", hou, 30);
        int other = db.team("DAL");
        for (int week = 7; week < 15; week++) {
            long game = db.game(2026, week, hou, other, WEEK_15.minusSeconds((15 - week) * 604_800L));
            long threw = week < 11 ? starter : backup;
            db.played(threw, game, hou);
            db.jdbc.update("UPDATE player_game_stats SET pass_att = 30 WHERE player_id = ? AND game_id = ?", threw, game);
            db.roster(2026, week, starter, hou, week < 11 ? "ACT" : "RES");
        }
        db.roster(2026, 15, starter, hou, "RES");
        db.roster(2026, 16, starter, hou, "RES");
        run(THURSDAY);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", true);

        db.jdbc.update("UPDATE roster_week SET status = 'ACT' WHERE player_id = ?", starter);
        run(THURSDAY);
        assertThat(defense(phi, 16)).as("he was benched, so the other one is the regular quarterback").containsEntry("opponent_backup_qb", false);
    }

    /** Seattle on December 25, 2026: Lock started twice for a hurt Darnold, then was hurt himself. Darnold is back. */
    @Test
    void aStandInWhoIsHurtHimselfWasNeverTheRegularOne() {
        long darnold = quarterback("Darnold", hou, 30);
        long lock = quarterback("Lock", hou, 0);
        int other = db.team("DAL");
        for (int week = 8; week < 15; week++) {
            long game = db.game(2026, week, hou, other, WEEK_15.minusSeconds((15 - week) * 604_800L));
            boolean lockStarts = week == 10 || week == 11;
            db.played(lockStarts ? lock : darnold, game, hou);
            db.jdbc.update("UPDATE player_game_stats SET pass_att = 30 WHERE game_id = ?", game);
            db.roster(2026, week, darnold, hou, "ACT");
            db.roster(2026, week, lock, hou, week > 11 ? "RES" : "ACT");
            if (lockStarts) {
                db.injury(2026, week, darnold, hou, "Out");
            }
        }
        db.roster(2026, 15, lock, hou, "RES");
        db.roster(2026, 16, lock, hou, "RES");
        run(THURSDAY);
        assertThat(defense(phi, 16)).containsEntry("opponent_backup_qb", false);
        assertThat(defense(phi, 17)).containsEntry("opponent_backup_qb", false);

        db.injury(2026, 16, darnold, hou, "Out");
        run(THURSDAY);
        assertThat(defense(phi, 16)).as("with both of them out it is somebody's first start").containsEntry("opponent_backup_qb", true);
    }

    /** Week 17 has no line and no forecast. Both are unknown, and an unknown is an average game and never a zero. */
    @Test
    void aGameWithoutALineIsProjectedAsAnAverageOne() {
        run(THURSDAY);
        assertThat(defense(phi, 17)).containsEntry("opponent_points", null);
        assertThat(kicker(elliott, 17)).containsEntry("team_points", null).containsEntry("wind", null);
        double allowed = (Double) defense(phi, 17).get("points_allowed");
        assertThat(allowed).isBetween(12.0, 30.0);
        assertThat((Double) defense(phi, 16).get("points_allowed")).isLessThan(allowed);
    }

    /** The first step is the average team's and the last is short of the row's own by recent form alone. */
    @Test
    void theReasonsLeadFromTheAverageToTheProjection() {
        run(THURSDAY);
        var row = new StreamerQueryRepository(db.jdbc).defenses(2026, 16, StreamerModel.CURRENT).stream()
                .filter(d -> d.projected().team().equals("PHI")).findFirst().orElseThrow();
        assertThat(row.projected().steps()).extracting(StreamerQueryRepository.Step::reason)
                .containsExactly("AVERAGE", "LINE", "OPPONENT", "PRESSURE", "PACE", "WEATHER", "STARTERS_OUT");
        assertThat(row.projected().steps().getFirst().line()).isEqualTo(model.defenseLine(model.defenseTypical()));
        assertThat(row.projected().home()).isTrue();
        assertThat(row.projected().opponent()).isEqualTo("HOU");
        assertThat(new StreamerQueryRepository(db.jdbc).kickers(2026, 16, StreamerModel.CURRENT))
                .allSatisfy(k -> assertThat(k.projected().steps()).extracting(StreamerQueryRepository.Step::reason)
                        .containsExactly("AVERAGE", "LINE", "WEATHER"));
    }

    @Test
    void aMovingRoofNobodyHasCalledIsClosed_andACalledOneIsNot() {
        db.jdbc.update("UPDATE games SET roof = NULL, stadium_id = 'HOU00' WHERE id = ?", next);
        run(THURSDAY);
        assertThat(kicker(elliott, 16)).containsEntry("indoors", true).containsEntry("wind", null);

        db.jdbc.update("UPDATE games SET roof = 'open' WHERE id = ?", next);
        run(THURSDAY);
        assertThat(kicker(elliott, 16)).containsEntry("indoors", false).containsEntry("wind", null);
    }

    /** Out is about one week: the man behind him kicks in 16, and he is back in 17. A reserve list lasts. */
    @Test
    void theKickerIsTheHealthyOneHighestOnTheChart() {
        long backup = db.player("Backup Kicker", "K", phi);
        db.roster(2026, 15, backup, phi, "ACT");
        db.charted(elliott, THURSDAY, "K", 1, null);
        db.charted(backup, THURSDAY, "K", 2, null);
        run(THURSDAY);
        assertThat(kickers(phi)).containsExactly(elliott, elliott);

        db.injury(2026, 16, elliott, phi, "Out");
        run(THURSDAY);
        assertThat(kickers(phi)).containsExactly(backup, elliott);

        db.jdbc.update("UPDATE player_day SET injury_status = 'IR' WHERE player_id = ?", elliott);
        run(THURSDAY);
        assertThat(kickers(phi)).containsExactly(backup, backup);
    }

    /** On a Tuesday Sleeper's "Out" is still last week's. On the day of the game it is this one's. */
    @Test
    void lastWeeksOutDoesNotNameTheBackup() {
        long backup = db.player("Backup Kicker", "K", phi);
        db.roster(2026, 15, backup, phi, "ACT");
        db.charted(elliott, THURSDAY, "K", 1, "Out");
        db.charted(backup, THURSDAY, "K", 2, null);
        run(THURSDAY);
        assertThat(kickers(phi)).containsExactly(elliott, elliott);

        Instant inactives = WEEK_16.minusSeconds(4500);
        db.charted(elliott, inactives, "K", 1, "Out");
        db.charted(backup, inactives, "K", 2, null);
        run(inactives);
        assertThat(kickers(phi)).containsExactly(backup, elliott);
    }

    /** Two on the roster and no chart: the one who kicked last. When neither did, nobody is named. */
    @Test
    void withoutAChartItIsTheLastManToKick() {
        long signed = db.player("Just Signed", "K", phi);
        db.roster(2026, 15, signed, phi, "ACT");
        run(THURSDAY);
        assertThat(kickers(phi)).containsExactly(elliott, elliott);

        db.roster(2026, 15, elliott, phi, "CUT");
        run(THURSDAY);
        assertThat(kickers(phi)).containsExactly(signed, signed);

        db.roster(2026, 15, db.player("Also Signed", "K", phi), phi, "ACT");
        run(THURSDAY);
        assertThat(kickers(phi)).isEmpty();
        assertThat(kickers(hou)).as("nobody else is affected").containsExactly(fairbairn, fairbairn);
    }

    @Test
    void runningAgainChangesNothing() {
        run(THURSDAY);
        List<Map<String, Object>> first = rows();
        run(THURSDAY);
        assertThat(rows()).isEqualTo(first).hasSize(8);
    }

    /** From kickoff it is the record of what we said, whatever is read afterwards. */
    @Test
    void aProjectionLocksAtKickoffAndIsNotTouchedAgain() {
        run(THURSDAY);
        Map<String, Object> before = defense(phi, 16);
        db.jdbc.update("UPDATE games SET total_line = 60 WHERE id = ?", next);
        db.jdbc.update("UPDATE games SET total_line = 50, spread_line = 1 WHERE id = ?", later);

        StreamerJob.Run run = run(WEEK_16.plusSeconds(60));

        assertThat(run.locked()).isEqualTo(4);
        assertThat(run.kickers()).as("week 17's").isEqualTo(2);
        assertThat(defense(phi, 16).get("locked_at")).isEqualTo(java.sql.Timestamp.from(WEEK_16));
        assertThat(defense(phi, 16)).usingRecursiveComparison().ignoringFields("locked_at").isEqualTo(before);
        assertThat(defense(phi, 17)).containsEntry("opponent_points", 25.5).containsEntry("locked_at", null);
        assertThat(run(WEEK_16.plusSeconds(120)).locked()).isZero();
    }

    /** A man who has kicked for one team this week, and signs for another that has yet to play, gets no second row. */
    @Test
    void aManOnTheRecordForAWeekIsNotProjectedAgainInIt() {
        int dal = db.team("DAL");
        int nyg = db.team("NYG");
        db.game(2026, 16, dal, nyg, WEEK_16.plusSeconds(86_400));
        run(THURSDAY);
        db.roster(2026, 15, elliott, dal, "ACT");
        run(WEEK_16.plusSeconds(60));
        assertThat(kickers(phi)).containsExactly(elliott);
        assertThat(kickers(dal)).isEmpty();
    }

    @Test
    void aGameTakenOffTheScheduleTakesItsRowsWithIt() {
        run(THURSDAY);
        db.delist(next);
        assertThat(run(WEEK_16.plusSeconds(60)).locked()).isZero();
        assertThat(db.jdbc.queryForObject("SELECT count(*) FROM defense_week_projection WHERE week = 16", Integer.class))
                .isZero();
    }

    @Test
    void afterTheLastWeekThereIsNothingToDo() {
        db.jdbc.update("UPDATE games SET kickoff_at = ? WHERE id IN (?, ?)", WEEK_15.atOffset(ZoneOffset.UTC), next, later);
        assertThat(run(WEEK_17)).isEqualTo(new StreamerJob.Run(2026, null, 0, 0, 0, 0));
    }

    @Test
    void aLockedRowIsOnlyChangedByARepairWithItsReason() {
        run(THURSDAY);
        run(WEEK_16.plusSeconds(60));
        for (String table : List.of("kicker_week_projection", "defense_week_projection")) {
            for (String change : List.of("UPDATE " + table + " SET locked_at = NULL WHERE week = 16",
                    "DELETE FROM " + table + " WHERE week = 16")) {
                assertThatThrownBy(() -> db.jdbc.update(change)).as(change).isInstanceOf(DataAccessException.class)
                        .hasMessageContaining("never rewritten");
            }
            db.transaction.executeWithoutResult(status -> {
                db.jdbc.execute("SET LOCAL fantasykai.streamer_repair_reason = 'filed under the wrong team (test)'");
                db.jdbc.update("DELETE FROM " + table + " WHERE week = 16 AND team_id = ?", phi);
            });
        }
        assertThat(db.jdbc.queryForList("SELECT table_name FROM streamer_projection_repairs ORDER BY id", String.class))
                .containsExactly("kicker_week_projection", "defense_week_projection");
    }

    @Test
    void noApplicationCodeSetsTheRepairReason() throws IOException {
        try (var files = Files.walk(Path.of("src/main/java"))) {
            for (Path file : files.filter(path -> path.toString().endsWith(".java")).toList()) {
                assertThat(Files.readString(file)).as(file.toString()).doesNotContain("streamer_repair_reason");
            }
        }
    }

    private StreamerJob.Run run(Instant now) {
        Clock clock = Clock.fixed(now, ZoneOffset.UTC);
        return new StreamerJob(db.jdbc, db.transaction, new TargetWeekResolver(db.jdbc), new GameQueryRepository(db.jdbc),
                new StreamerInputs(db.jdbc, new AvailabilityService(db.jdbc), db.regularQuarterbacks(), clock), new StreamerRepository(db.jdbc), model,
                clock).run(2026);
    }

    private Map<String, Object> defense(int team, int week) {
        return db.jdbc.queryForMap("SELECT * FROM defense_week_projection WHERE team_id = ? AND week = ?", team, week);
    }

    private Map<String, Object> kicker(long player, int week) {
        return db.jdbc.queryForMap("SELECT * FROM kicker_week_projection WHERE player_id = ? AND week = ?", player, week);
    }

    private List<Long> kickers(int team) {
        return db.jdbc.queryForList("SELECT player_id FROM kicker_week_projection WHERE team_id = ? ORDER BY week",
                Long.class, team);
    }

    private List<Map<String, Object>> rows() {
        List<Map<String, Object>> rows = db.jdbc.queryForList(
                "SELECT to_jsonb(p)::text AS row FROM kicker_week_projection p ORDER BY week, team_id");
        rows.addAll(db.jdbc.queryForList(
                "SELECT to_jsonb(p)::text AS row FROM defense_week_projection p ORDER BY week, team_id"));
        return rows;
    }
}
