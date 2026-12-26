package com.fantasykai.signals;

import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.signals.SignalInputs.Back;
import com.fantasykai.signals.SignalInputs.Epa;
import com.fantasykai.signals.SignalInputs.Line;
import com.fantasykai.signals.SignalInputs.Role;
import com.fantasykai.signals.SignalInputs.Teammate;
import com.fantasykai.signals.SignalInputs.Weather;
import com.fantasykai.signals.WeekSignal.Skipped;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** {@code player_week_signal} (V16, V19). Only ever writes an open row; the table's trigger holds that too. */
@Repository
public class WeekSignalRepository {

    /**
     * @param byPlayer a player with no signals is absent
     * @param asOf     when the newest was worked out; null when none have been, which is not that none apply
     */
    public record Week(Map<Long, List<PlayerSignal>> byPlayer, Instant asOf) {}

    /** At its kickoff, whatever week it is: a signal is locked however late the job next runs. */
    private static final String LOCK_KICKED_OFF = """
            UPDATE player_week_signal s
               SET locked_at = g.kickoff_at
              FROM games g
             WHERE g.id = s.game_id AND s.locked_at IS NULL AND g.kickoff_at <= ?
            """;

    private static final String WITHDRAW_DELISTED = """
            DELETE FROM player_week_signal s
             USING games g
             WHERE g.id = s.game_id AND g.delisted_at IS NOT NULL AND s.locked_at IS NULL
            """;

    private static final String INSERT = """
            INSERT INTO player_week_signal (season, week, provider, player_id, signal, game_id, rates, multiplier,
                                            skipped, team_points, recent_team_points, issued_at, temp, wind,
                                            rain_chance, missed_week, teammate_id, listed, snap_share,
                                            typical_snap_share, snap_change, chances_ratio, epa_per_play,
                                            typical_epa, generated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """;

    private static final String WEEK = """
            SELECT s.*, t.full_name AS teammate, t.position AS teammate_position
              FROM player_week_signal s
              LEFT JOIN players t ON t.id = s.teammate_id
             WHERE s.season = ? AND s.week = ? AND s.provider = ?
            """;

    private final JdbcTemplate jdbc;

    public WeekSignalRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** @param provider whose usual stat lines they multiply */
    public Week forWeek(SeasonWeek week, String provider) {
        Map<Long, List<PlayerSignal>> byPlayer = new HashMap<>();
        Instant[] asOf = new Instant[1];
        jdbc.query(WEEK, rs -> {
            PlayerSignal signal = read(rs);
            byPlayer.computeIfAbsent(signal.playerId(), id -> new ArrayList<>()).add(signal);
            Instant generatedAt = rs.getObject("generated_at", OffsetDateTime.class).toInstant();
            asOf[0] = asOf[0] == null || generatedAt.isAfter(asOf[0]) ? generatedAt : asOf[0];
        }, week.season(), week.week(), provider);
        return new Week(byPlayer, asOf[0]);
    }

    private static PlayerSignal read(ResultSet rs) throws SQLException {
        WeekSignal signal = WeekSignal.valueOf(rs.getString("signal"));
        String skipped = rs.getString("skipped");
        return new PlayerSignal(rs.getLong("player_id"), rs.getLong("game_id"), signal,
                rs.getObject("multiplier", Double.class), skipped == null ? null : Skipped.valueOf(skipped),
                skipped != null ? null : switch (signal) {
                    case LINE -> new Line(rs.getDouble("team_points"), rs.getDouble("recent_team_points"));
                    case WEATHER -> new Weather(rs.getObject("temp", Integer.class),
                            rs.getObject("wind", Integer.class), rs.getObject("rain_chance", Integer.class),
                            rs.getObject("issued_at", OffsetDateTime.class).toInstant());
                    case BACK -> new Back(rs.getInt("missed_week"), listed(rs));
                    case TEAMMATE -> new Teammate(rs.getLong("teammate_id"), rs.getString("teammate"),
                            rs.getString("teammate_position"), listed(rs));
                    case ROLE -> new Role(rs.getObject("snap_share", Double.class),
                            rs.getObject("typical_snap_share", Double.class),
                            rs.getObject("snap_change", Double.class), rs.getObject("chances_ratio", Double.class));
                    case EPA -> new Epa(rs.getDouble("epa_per_play"), rs.getDouble("typical_epa"));
                });
    }

    private static AvailabilityStatus listed(ResultSet rs) throws SQLException {
        return AvailabilityStatus.valueOf(rs.getString("listed"));
    }

    void withdrawDelisted() {
        jdbc.update(WITHDRAW_DELISTED);
    }

    /** Run after {@link #withdrawDelisted}: a game that left the schedule never becomes part of the record. */
    int lockKickedOff(Instant now) {
        return jdbc.update(LOCK_KICKED_OFF, utc(now));
    }

    /** Whoever has a locked row for the week: he is never written again. */
    Set<Long> locked(SeasonWeek week, String provider) {
        return new HashSet<>(jdbc.queryForList("SELECT DISTINCT player_id FROM player_week_signal"
                + " WHERE season = ? AND week = ? AND provider = ? AND locked_at IS NOT NULL", Long.class,
                week.season(), week.week(), provider));
    }

    /** Inside the caller's transaction, so a failure leaves the previous signals as they were. */
    void replaceOpen(SeasonWeek week, String provider, String rates, List<PlayerSignal> signals, Instant now) {
        jdbc.update("DELETE FROM player_week_signal WHERE season = ? AND week = ? AND provider = ?"
                + " AND locked_at IS NULL", week.season(), week.week(), provider);
        jdbc.batchUpdate(INSERT, signals.stream().map(s -> {
            Line line = s.inputs() instanceof Line l ? l : null;
            Weather weather = s.inputs() instanceof Weather w ? w : null;
            Back back = s.inputs() instanceof Back b ? b : null;
            Teammate teammate = s.inputs() instanceof Teammate t ? t : null;
            Role role = s.inputs() instanceof Role r ? r : null;
            Epa epa = s.inputs() instanceof Epa e ? e : null;
            AvailabilityStatus listed = back != null ? back.status() : teammate != null ? teammate.status() : null;
            return new Object[] {week.season(), week.week(), provider, s.playerId(), s.signal().name(), s.gameId(),
                    rates, s.multiplier(), s.skipped() == null ? null : s.skipped().name(),
                    line == null ? null : line.teamPoints(), line == null ? null : line.recentTeamPoints(),
                    weather == null ? null : utc(weather.issuedAt()), weather == null ? null : weather.temp(),
                    weather == null ? null : weather.wind(), weather == null ? null : weather.rainChance(),
                    back == null ? null : back.missedWeek(), teammate == null ? null : teammate.playerId(),
                    listed == null ? null : listed.name(), role == null ? null : role.snapShare(),
                    role == null ? null : role.typicalSnapShare(), role == null ? null : role.snapChange(),
                    role == null ? null : role.chancesRatio(), epa == null ? null : epa.perPlay(),
                    epa == null ? null : epa.typical(), utc(now)};
        }).toList());
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
