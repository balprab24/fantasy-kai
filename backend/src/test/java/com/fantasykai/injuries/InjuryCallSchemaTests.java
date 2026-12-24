package com.fantasykai.injuries;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fantasykai.projections.ProjectionDatabase;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;

/** V14 and V15, held to what they promise: each promise proved by trying to break it. */
class InjuryCallSchemaTests {

    private static final Instant KICKOFF = Instant.parse("2026-12-25T01:15:00Z");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private long player;
    private long backup;
    private long game;
    private int team;

    @BeforeEach
    void seed() {
        db.reset();
        team = db.team("PHI");
        player = db.player("Starter", "RB", team);
        backup = db.player("Backup", "RB", team);
        game = db.game(2026, 16, team, db.team("HOU"), KICKOFF);
    }

    @Test
    void noColumnCouldHoldPoints() {
        assertThat(db.jdbc.queryForList("SELECT column_name FROM information_schema.columns"
                + " WHERE table_name = 'player_week_call'", String.class))
                .isNotEmpty().noneMatch(column -> column.matches(".*(point|pts|fantasy|score).*"));
    }

    @Test
    void aLockedCallRefusesUpdateDeleteAndUnlocking() {
        insert(KICKOFF);
        for (String change : new String[] {"UPDATE player_week_call SET odds = 1",
                "UPDATE player_week_call SET locked_at = NULL", "DELETE FROM player_week_call"}) {
            assertThatThrownBy(() -> db.jdbc.update(change)).as(change)
                    .isInstanceOf(DataAccessException.class).hasMessageContaining("never rewritten");
        }
    }

    @Test
    void anOpenCallCanBeChangedLockedAndDeleted() {
        insert(null);
        assertThat(db.jdbc.update("UPDATE player_week_call SET odds = 0.6")).isOne();
        assertThat(db.jdbc.update("DELETE FROM player_week_call")).isOne();
        insert(null);
        assertThat(db.jdbc.update("UPDATE player_week_call SET locked_at = now()")).isOne();
    }

    /** One transaction, with a reason, and what it replaced is kept. A projection's reason does not do. */
    @Test
    void aRepairNeedsItsOwnReasonAndKeepsTheOldRow() {
        insert(KICKOFF);
        for (String setting : new String[] {"fantasykai.projection_repair_reason = 'the wrong key (test)'",
                "fantasykai.call_repair_reason = 'oops'"}) {
            assertThatThrownBy(() -> repair(setting)).as(setting).isInstanceOf(DataAccessException.class);
        }

        repair("fantasykai.call_repair_reason = 'filed under the wrong player (test)'");
        assertThat(db.jdbc.queryForObject("SELECT odds FROM player_week_call", Double.class)).isEqualTo(0.9);
        assertThat(db.jdbc.queryForMap("SELECT operation, reason, old_row ->> 'odds' AS odds"
                + " FROM player_week_call_repairs"))
                .containsEntry("operation", "UPDATE").containsEntry("odds", "0.5")
                .containsEntry("reason", "filed under the wrong player (test)");

        assertThatThrownBy(() -> db.jdbc.update("DELETE FROM player_week_call"))
                .as("the reason ended with its transaction").hasMessageContaining("never rewritten");
    }

    @Test
    void noApplicationCodeSetsTheRepairReason() throws IOException {
        try (var files = Files.walk(Path.of("src/main/java"))) {
            assertThat(files.filter(path -> path.toString().endsWith(".java")).filter(path -> {
                try {
                    return Files.readString(path).contains("call_repair_reason");
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            }).toList()).isEmpty();
        }
    }

    /** What each check refuses, one wrong column at a time. */
    @ParameterizedTest
    @ValueSource(strings = {"week = 23", "odds = 1.01", "odds = 'NaN'", "odds = NULL", "reason = 'NO_PRACTICE'",
            "reason = 'Out'", "practice = 'Full'", "cases = -1", "plays_multiplier = 1.1", "plays_multiplier = 0",
            "next_multiplier = 0.99", "next_multiplier = 'NaN'", "next_multiplier = 'infinity'",
            "reason = 'LOW_USUAL'", "status = 'OUT'",
            "reason = 'LOW_USUAL', odds = NULL, status = 'AVAILABLE'", "next_player_id = player_id", "next_player_id = NULL", "next_hurt = NULL"})
    void aRowThatMakesNoSenseIsRefused(String wrong) {
        insert(null);
        assertThatThrownBy(() -> db.jdbc.update("UPDATE player_week_call SET " + wrong))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void everyReasonAndPracticeTheCodeHasIsOneTheTableTakes() {
        insert(null);
        for (InjuryOdds.Reason reason : InjuryOdds.Reason.values()) {
            db.jdbc.update("UPDATE player_week_call SET reason = ?, odds = ?", reason.name(),
                    reason == InjuryOdds.Reason.NO_PRACTICE || reason == InjuryOdds.Reason.LOW_USUAL
                            ? null : 0.5);
        }
        for (String status : new String[] {"RESERVE", "OUT", "DOUBTFUL", "QUESTIONABLE", "CLEARED", null}) {
            db.jdbc.update("UPDATE player_week_call SET reason = 'LOW_USUAL', odds = NULL, status = ?", status);
        }
        for (Practice practice : Practice.values()) {
            db.jdbc.update("UPDATE player_week_call SET practice = ?", practice.name());
        }
        for (BodyPart part : BodyPart.values()) {
            db.jdbc.update("UPDATE player_week_call SET body_part = ?", part.name());
        }
    }

    private void repair(String setting) {
        db.transaction.executeWithoutResult(status -> {
            db.jdbc.execute("SET LOCAL " + setting);
            db.jdbc.update("UPDATE player_week_call SET odds = 0.9");
        });
    }

    private void insert(Instant lockedAt) {
        db.jdbc.update("""
                INSERT INTO player_week_call (season, week, player_id, game_id, team_id, rates, injury, body_part,
                                              practice, reason, odds, cases, plays_multiplier, next_player_id,
                                              next_hurt, next_multiplier, generated_at, locked_at)
                VALUES (2026, 16, ?, ?, ?, 'injury-odds-v1', 'Knee', 'KNEE', 'LIMITED', 'PRACTICE', 0.5, 10, 1, ?,
                        false, 1.5, now(), ?)
                """, player, game, team, backup, lockedAt == null ? null : lockedAt.atOffset(ZoneOffset.UTC));
    }
}
