package com.fantasykai.injuries;

import com.fantasykai.injuries.InjuryOdds.Call;
import com.fantasykai.injuries.InjuryOdds.Reason;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Writes {@code player_week_call} (V14, V15). Only ever an open row; the table's trigger holds that too. */
@Repository
class InjuryCallRepository {

    /** The man who gets the work. {@code multiplier} is null when there is no number worth giving. */
    record NextMan(long playerId, boolean hurt, Double multiplier) {}

    /**
     * One row to write.
     *
     * @param status  only without odds for want of usual points, and null there when he has none yet. On
     *                any other row the reason says it
     * @param nextMan null when the chart does not say, or there are no odds for want of usual points
     */
    record PlayerCall(long playerId, long gameId, int teamId, String injury, BodyPart part, Practice last,
            Call call, Reason status, double playsMultiplier, NextMan nextMan) {

        PlayerCall withNextMan(NextMan other) {
            return new PlayerCall(playerId, gameId, teamId, injury, part, last, call, status, playsMultiplier, other);
        }
    }

    /** At its kickoff, whatever week it is: a call is locked however late the job next runs. */
    private static final String LOCK_KICKED_OFF = """
            UPDATE player_week_call c
               SET locked_at = g.kickoff_at
              FROM games g
             WHERE g.id = c.game_id AND c.locked_at IS NULL AND g.kickoff_at <= ?
            """;

    private static final String WITHDRAW_DELISTED = """
            DELETE FROM player_week_call c
             USING games g
             WHERE g.id = c.game_id AND g.delisted_at IS NOT NULL AND c.locked_at IS NULL
            """;

    private static final String INSERT = """
            INSERT INTO player_week_call (season, week, player_id, game_id, team_id, rates, injury, body_part,
                                          practice, reason, odds, cases, plays_multiplier, next_player_id,
                                          next_hurt, next_multiplier, generated_at, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """;

    private final JdbcTemplate jdbc;

    InjuryCallRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    void withdrawDelisted() {
        jdbc.update(WITHDRAW_DELISTED);
    }

    /** Run after {@link #withdrawDelisted}: a game that left the schedule never becomes part of the record. */
    int lockKickedOff(Instant now) {
        return jdbc.update(LOCK_KICKED_OFF, utc(now));
    }

    Set<Long> locked(int season, int week) {
        return new HashSet<>(jdbc.queryForList("SELECT player_id FROM player_week_call"
                + " WHERE season = ? AND week = ? AND locked_at IS NOT NULL", Long.class, season, week));
    }

    /** Inside the caller's transaction, so a failure leaves the previous calls as they were. */
    void replaceOpen(int season, int week, String rates, List<PlayerCall> calls, Instant now) {
        jdbc.update("DELETE FROM player_week_call WHERE season = ? AND week = ? AND locked_at IS NULL", season, week);
        jdbc.batchUpdate(INSERT, calls.stream().map(c -> new Object[] {season, week, c.playerId(), c.gameId(),
                c.teamId(), rates, c.injury(), c.part().name(), c.last() == null ? null : c.last().name(),
                c.call().reason().name(), c.call().odds(), c.call().cases(), c.playsMultiplier(),
                c.nextMan() == null ? null : c.nextMan().playerId(),
                c.nextMan() == null ? null : c.nextMan().hurt(),
                c.nextMan() == null ? null : c.nextMan().multiplier(), utc(now),
                c.status() == null ? null : c.status().name()}).toList());
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
