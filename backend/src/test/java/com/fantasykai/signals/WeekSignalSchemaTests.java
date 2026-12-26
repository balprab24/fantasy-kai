package com.fantasykai.signals;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.signals.WeekSignal.Skipped;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;

/** V16 and V17's part of it, held to what they promise: each promise proved by trying to break it. */
class WeekSignalSchemaTests {

    private static final Instant KICKOFF = Instant.parse("2026-12-27T18:00:00Z");

    /** What each signal's multiplier is made from, as SQL. */
    private static final Map<WeekSignal, String> INPUTS = Map.of(
            WeekSignal.LINE, "team_points = 14.75, recent_team_points = 23.1",
            WeekSignal.WEATHER, "issued_at = now(), temp = 31, wind = 18",
            WeekSignal.BACK, "missed_week = 15, listed = 'QUESTIONABLE'",
            WeekSignal.TEAMMATE, "teammate_id = (SELECT max(id) FROM players), listed = 'OUT'",
            WeekSignal.ROLE, "snap_share = 0.7, typical_snap_share = 0.62, snap_change = -0.1, chances_ratio = 1.08",
            WeekSignal.EPA, "epa_per_play = 0.31, typical_epa = 0.12");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private long player;
    private long game;

    @BeforeEach
    void seed() {
        db.reset();
        int team = db.team("PHI");
        player = db.player("Runner", "RB", team);
        db.player("Quarterback", "QB", team);
        game = db.game(2026, 16, team, db.team("HOU"), KICKOFF);
    }

    /** The two that say points are a team's, from a betting line. */
    @Test
    void noColumnCouldHoldAPlayersPoints() {
        assertThat(db.jdbc.queryForList("SELECT column_name FROM information_schema.columns"
                + " WHERE table_name = 'player_week_signal'", String.class))
                .filteredOn(column -> column.matches(".*(point|pts|fantasy|score).*"))
                .containsExactlyInAnyOrder("team_points", "recent_team_points");
    }

    @ParameterizedTest
    @EnumSource(WeekSignal.class)
    void everySignalIsOneTheTableTakesWithItsOwnInputsAndNoOthers(WeekSignal signal) {
        insert(signal);
        INPUTS.forEach((other, inputs) -> {
            if (other != signal) {
                refused(inputs);
            }
        });
        refused("skipped = 'NO_LINE'");
        refused("multiplier = NULL");
        refused("multiplier = NULL, skipped = 'NO_LINE'");
    }

    @ParameterizedTest
    @EnumSource(Skipped.class)
    void aSkippedSignalSaysWhyAndHasNothingElse(Skipped why) {
        for (WeekSignal signal : WeekSignal.values()) {
            skip(signal, why);
            INPUTS.values().forEach(this::refused);
            refused("multiplier = 1.1");
            refused("skipped = NULL");
            db.jdbc.update("DELETE FROM player_week_signal");
        }
    }

    /** One wrong column at a time, on a row of the signal it belongs to. */
    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "LINE | week = 19", "LINE | week = 0", "LINE | multiplier = 0", "LINE | multiplier = -0.5",
            "LINE | signal = 'MATCHUP', team_points = NULL, recent_team_points = NULL",
            "LINE | multiplier = 'NaN'", "LINE | multiplier = 'infinity'",
            "LINE | team_points = NULL", "LINE | recent_team_points = NULL", "LINE | listed = 'OUT'",
            "WEATHER | issued_at = NULL", "WEATHER | temp = NULL, wind = NULL",
            "BACK | missed_week = NULL", "BACK | missed_week = 16", "BACK | missed_week = 0", "BACK | listed = NULL",
            "BACK | listed = 'AVAILABLE'", "TEAMMATE | teammate_id = player_id", "TEAMMATE | teammate_id = NULL",
            "TEAMMATE | listed = NULL", "TEAMMATE | listed = 'QUESTIONABLE'", "TEAMMATE | teammate_id = 999999",
            "ROLE | snap_share = NULL", "ROLE | typical_snap_share = NULL",
            "ROLE | snap_share = NULL, typical_snap_share = NULL, snap_change = NULL, chances_ratio = NULL",
            "EPA | epa_per_play = NULL", "EPA | typical_epa = NULL"})
    void aRowThatMakesNoSenseIsRefused(WeekSignal signal, String wrong) {
        insert(signal);
        refused(wrong);
    }

    /** A quarterback's snaps do not count, and a second game has nothing to be compared with. */
    @ParameterizedTest
    @ValueSource(strings = {"snap_share = NULL, typical_snap_share = NULL, snap_change = NULL", "snap_change = NULL",
            "chances_ratio = NULL"})
    void aRoleCanBeMadeOfLessThanAllOfIt(String without) {
        insert(WeekSignal.ROLE);
        assertThat(db.jdbc.update("UPDATE player_week_signal SET " + without)).isOne();
    }

    @Test
    void aReasonNobodyKnowsIsRefused() {
        skip(WeekSignal.LINE, Skipped.NO_LINE);
        refused("skipped = 'BECAUSE'");
    }

    @Test
    void aLockedSignalRefusesUpdateDeleteAndUnlocking() {
        insert(WeekSignal.LINE);
        lock();
        for (String change : new String[] {"UPDATE player_week_signal SET multiplier = 1",
                "UPDATE player_week_signal SET locked_at = NULL", "DELETE FROM player_week_signal"}) {
            assertThatThrownBy(() -> db.jdbc.update(change)).as(change)
                    .isInstanceOf(DataAccessException.class).hasMessageContaining("never rewritten");
        }
    }

    @Test
    void anOpenSignalCanBeChangedLockedAndDeleted() {
        insert(WeekSignal.LINE);
        assertThat(db.jdbc.update("UPDATE player_week_signal SET multiplier = 1.2")).isOne();
        assertThat(db.jdbc.update("DELETE FROM player_week_signal")).isOne();
        insert(WeekSignal.LINE);
        assertThat(lock()).isOne();
    }

    /** One transaction, with a reason, and what it replaced is kept. Another table's reason does not do. */
    @Test
    void aRepairNeedsItsOwnReasonAndKeepsTheOldRow() {
        insert(WeekSignal.LINE);
        lock();
        for (String setting : new String[] {"fantasykai.projection_repair_reason = 'the wrong key (test)'",
                "fantasykai.call_repair_reason = 'the wrong key (test)'", "fantasykai.signal_repair_reason = 'oops'"}) {
            assertThatThrownBy(() -> repair(setting)).as(setting).isInstanceOf(DataAccessException.class);
        }

        repair("fantasykai.signal_repair_reason = 'filed under the wrong player (test)'");
        assertThat(db.jdbc.queryForObject("SELECT multiplier FROM player_week_signal", Double.class)).isEqualTo(1.5);
        assertThat(db.jdbc.queryForMap("SELECT operation, reason, old_row ->> 'multiplier' AS multiplier"
                + " FROM player_week_signal_repairs"))
                .containsEntry("operation", "UPDATE").containsEntry("multiplier", "0.9")
                .containsEntry("reason", "filed under the wrong player (test)");

        assertThatThrownBy(() -> db.jdbc.update("DELETE FROM player_week_signal"))
                .as("the reason ended with its transaction").hasMessageContaining("never rewritten");
    }

    @Test
    void noApplicationCodeSetsTheRepairReason() throws IOException {
        try (var files = Files.walk(Path.of("src/main/java"))) {
            assertThat(files.filter(path -> path.toString().endsWith(".java")).filter(path -> {
                try {
                    return Files.readString(path).contains("signal_repair_reason");
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            }).toList()).isEmpty();
        }
    }

    private void refused(String change) {
        assertThatThrownBy(() -> db.jdbc.update("UPDATE player_week_signal SET " + change)).as(change)
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private void repair(String setting) {
        db.transaction.executeWithoutResult(status -> {
            db.jdbc.execute("SET LOCAL " + setting);
            db.jdbc.update("UPDATE player_week_signal SET multiplier = 1.5");
        });
    }

    private int lock() {
        return db.jdbc.update("UPDATE player_week_signal SET locked_at = ?", KICKOFF.atOffset(ZoneOffset.UTC));
    }

    /** A good row: skipped first, because a multiplier and its inputs have to arrive together. */
    private void insert(WeekSignal signal) {
        skip(signal, Skipped.NO_LINE);
        db.jdbc.update("UPDATE player_week_signal SET skipped = NULL, multiplier = 0.9, " + INPUTS.get(signal));
    }

    private void skip(WeekSignal signal, Skipped why) {
        db.jdbc.update("""
                INSERT INTO player_week_signal (season, week, provider, player_id, signal, game_id, rates, skipped,
                                                generated_at)
                VALUES (2026, 16, 'weighted-average-v1', ?, ?, ?, 'week-signals-v2', ?, now())
                """, player, signal.name(), game, why.name());
    }
}
