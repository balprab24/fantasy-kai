package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueProvider.Bracket;
import com.fantasykai.leagues.LeagueProvider.Schedule;
import com.fantasykai.leagues.LeagueSnapshot.RosterEntry;
import com.fantasykai.leagues.LeagueSnapshot.Team;
import com.fantasykai.leagues.LeagueSnapshot.Totals;
import java.sql.Array;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/**
 * Every league table, read and written.
 *
 * <p><strong>Every statement carries {@code user_id = ?}</strong>, as
 * {@code ScoringProfileWriteRepository}'s do: the ownership filter is part of
 * the statement, so another member's id updates, deletes and reads zero rows
 * and there is no check-then-act window. The schema backs it -- each child
 * table reaches its league through {@code (league_id, user_id)}.
 */
@Repository
public class LeagueRepository {

    private final JdbcTemplate jdbc;

    public LeagueRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * A stored league's own columns; JSON columns stay text for the service to read.
     *
     * @param externalUserId whose account on the platform it was read through, or how it was read without one
     */
    public record LeagueRow(long id, String externalUserId, String platform, String externalLeagueId,
            int season, String name, int numTeams, String leagueType, Long scoringProfileId,
            String scoringNote, String rosterSlots, Integer playoffTeams, Integer playoffWeekStart,
            Integer lastWeek, Integer tradeDeadline, String myTeamExternalId, String unmodeled, Instant syncedAt) {}

    public record TeamRow(String externalTeamId, String name, String managerName,
            int wins, int losses, int ties, Totals totals) {}

    /**
     * A roster spot with what our player master knows about it; null fields when unmatched.
     *
     * @param defenseTeamId our id for the team, when the spot is a team defense
     */
    public record RosterRow(String externalTeamId, String externalPlayerId, String slot,
            Long playerId, String name, String position, String team, String espnId, Integer defenseTeamId) {

        /** Whom a lineup is solved with; null when he is matched to nobody. */
        Long candidate() {
            return defenseTeamId == null ? playerId : (Long) TeamDefense.candidate(defenseTeamId);
        }

        String candidatePosition() {
            return defenseTeamId == null ? position : TeamDefense.POSITION;
        }

        String candidateName() {
            return defenseTeamId == null ? name : TeamDefense.name(externalPlayerId);
        }
    }

    /** @param bracket null in the regular season, and when the platform did not say */
    public record MatchupRow(int week, String externalTeamId, String opponentExternalTeamId, Bracket bracket) {}

    /** The columns an import or a sync writes, apart from its keys. */
    public record LeagueFields(String name, int numTeams, String leagueType, Long scoringProfileId,
            String scoringNote, String rosterSlots, Integer playoffTeams, Integer playoffWeekStart,
            Integer lastWeek, Integer tradeDeadline, String myTeamExternalId, String unmodeled, Instant syncedAt) {}

    private static final String LEAGUE_COLUMNS = """
            id, (SELECT c.external_user_id FROM league_connections c
                  WHERE c.id = leagues.connection_id AND c.user_id = leagues.user_id) AS external_user_id,
            platform, external_league_id, season, name, num_teams, league_type,
            scoring_profile_id, scoring_note, roster_slots::text AS roster_slots, playoff_teams,
            playoff_week_start, last_week, trade_deadline, my_team_external_id,
            unmodeled_scoring::text AS unmodeled_scoring, synced_at
            """;

    private static final RowMapper<LeagueRow> LEAGUE = (rs, n) -> new LeagueRow(
            rs.getLong("id"), rs.getString("external_user_id"), rs.getString("platform"),
            rs.getString("external_league_id"), rs.getInt("season"), rs.getString("name"),
            rs.getInt("num_teams"), rs.getString("league_type"),
            rs.getObject("scoring_profile_id", Long.class), rs.getString("scoring_note"),
            rs.getString("roster_slots"), rs.getObject("playoff_teams", Integer.class),
            rs.getObject("playoff_week_start", Integer.class), rs.getObject("last_week", Integer.class),
            rs.getObject("trade_deadline", Integer.class), rs.getString("my_team_external_id"),
            rs.getString("unmodeled_scoring"), rs.getTimestamp("synced_at").toInstant());

    /** The member's connection to a platform account, created on first import. */
    public long upsertConnection(long userId, String platform, String externalUserId) {
        return jdbc.queryForObject("""
                INSERT INTO league_connections (user_id, platform, external_user_id)
                VALUES (?, ?, ?)
                ON CONFLICT ON CONSTRAINT uq_league_connections_account
                DO UPDATE SET status = 'ACTIVE', last_error = NULL
                RETURNING id
                """, Long.class, userId, platform, externalUserId);
    }

    /**
     * @throws LeagueConflictException when the member already imported it for
     *     this season -- caught from the unique constraint, not pre-checked
     */
    public long insertLeague(long userId, long connectionId, String platform, String externalLeagueId,
            int season, LeagueFields f) {
        try {
            return jdbc.queryForObject("""
                    INSERT INTO leagues (user_id, connection_id, platform, external_league_id, season,
                        name, num_teams, league_type, scoring_profile_id, scoring_note, roster_slots,
                        playoff_teams, playoff_week_start, last_week, trade_deadline, my_team_external_id,
                        unmodeled_scoring, synced_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?::jsonb, ?)
                    RETURNING id
                    """, Long.class, userId, connectionId, platform, externalLeagueId, season,
                    f.name(), f.numTeams(), f.leagueType(), f.scoringProfileId(), f.scoringNote(),
                    f.rosterSlots(), f.playoffTeams(), f.playoffWeekStart(), f.lastWeek(), f.tradeDeadline(),
                    f.myTeamExternalId(), f.unmodeled(), Timestamp.from(f.syncedAt()));
        } catch (DuplicateKeyException e) {
            throw new LeagueConflictException("You already imported this league for " + season + ".");
        }
    }

    public boolean updateLeague(long leagueId, long userId, LeagueFields f) {
        return jdbc.update("""
                UPDATE leagues SET name = ?, num_teams = ?, league_type = ?, scoring_profile_id = ?,
                       scoring_note = ?, roster_slots = ?::jsonb, playoff_teams = ?,
                       playoff_week_start = ?, last_week = ?, trade_deadline = ?, my_team_external_id = ?,
                       unmodeled_scoring = ?::jsonb, synced_at = ?
                 WHERE id = ? AND user_id = ?
                """, f.name(), f.numTeams(), f.leagueType(), f.scoringProfileId(), f.scoringNote(),
                f.rosterSlots(), f.playoffTeams(), f.playoffWeekStart(), f.lastWeek(), f.tradeDeadline(),
                f.myTeamExternalId(), f.unmodeled(), Timestamp.from(f.syncedAt()), leagueId, userId) == 1;
    }

    /** How many of the member's leagues are read through that connection. */
    public int countThrough(long userId, String platform, String externalUserId) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM leagues l JOIN league_connections c ON c.id = l.connection_id
                 WHERE l.user_id = ? AND c.user_id = l.user_id AND c.platform = ? AND c.external_user_id = ?
                """, Integer.class, userId, platform, externalUserId);
    }

    /** From now on the league is read through this connection. The one it leaves goes too, with no league left on it. */
    public void reconnect(long leagueId, long userId, long connectionId) {
        jdbc.update("UPDATE leagues SET connection_id = ? WHERE id = ? AND user_id = ?", connectionId, leagueId, userId);
        jdbc.update("""
                DELETE FROM league_connections c WHERE c.user_id = ? AND c.id <> ?
                   AND c.platform = (SELECT l.platform FROM leagues l WHERE l.id = ? AND l.user_id = ?)
                   AND NOT EXISTS (SELECT 1 FROM leagues l WHERE l.connection_id = c.id)
                """, userId, connectionId, leagueId, userId);
    }

    /** Teams and rosters as one snapshot: the old one is gone only if the new one is written. */
    public void replaceSnapshot(long leagueId, long userId, List<Team> teams,
            List<RosterEntry> roster, Map<String, Long> playerIds) {
        jdbc.update("DELETE FROM league_rosters WHERE league_id = ? AND user_id = ?", leagueId, userId);
        jdbc.update("DELETE FROM league_teams WHERE league_id = ? AND user_id = ?", leagueId, userId);
        jdbc.batchUpdate("""
                INSERT INTO league_teams (league_id, user_id, external_team_id, name, manager_name,
                    wins, losses, ties, points_for, points_against, streak)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, teams.stream().map(t -> new Object[] {leagueId, userId, t.externalTeamId(),
                t.name(), t.managerName(), t.wins(), t.losses(), t.ties(), t.totals().pointsFor(),
                t.totals().pointsAgainst(), t.totals().streak()}).toList());
        jdbc.batchUpdate("""
                INSERT INTO league_rosters (league_id, user_id, external_team_id, external_player_id,
                    player_id, slot)
                VALUES (?, ?, ?, ?, ?, ?)
                """, roster.stream().map(r -> new Object[] {leagueId, userId, r.externalTeamId(),
                r.externalPlayerId(), playerIds.get(r.externalPlayerId()), r.slot()}).toList());
    }

    /** These weeks are about to be written again. */
    public void removeSchedule(long leagueId, long userId, Collection<Integer> weeks) {
        for (String delete : List.of("DELETE FROM league_matchups WHERE league_id = ? AND user_id = ? AND week = ANY (?)",
                "DELETE FROM league_byes WHERE league_id = ? AND user_id = ? AND week = ANY (?)")) {
            jdbc.update(delete, ps -> {
                ps.setLong(1, leagueId);
                ps.setLong(2, userId);
                ps.setArray(3, ps.getConnection().createArrayOf("integer", weeks.toArray()));
            });
        }
    }

    /** A stored week is kept and only gaps are filled. */
    public void addSchedule(long leagueId, long userId, Schedule schedule) {
        List<Object[]> games = new ArrayList<>();
        schedule.games().forEach((week, pairings) -> pairings.forEach(p -> games.add(new Object[] {
                leagueId, userId, week, p.externalTeamId(), p.opponentExternalTeamId(),
                p.bracket() == null ? null : p.bracket().name()})));
        jdbc.batchUpdate("""
                INSERT INTO league_matchups (league_id, user_id, week, external_team_id,
                    opponent_external_team_id, bracket)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """, games);
        List<Object[]> byes = new ArrayList<>();
        schedule.byes().forEach((week, teams) -> teams.forEach(team -> byes.add(new Object[] {leagueId, userId, week, team})));
        jdbc.batchUpdate("""
                INSERT INTO league_byes (league_id, user_id, week, external_team_id) VALUES (?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """, byes);
    }

    public Set<Integer> storedWeeks(long leagueId, long userId) {
        return new HashSet<>(jdbc.queryForList(
                "SELECT DISTINCT week FROM league_matchups WHERE league_id = ? AND user_id = ?",
                Integer.class, leagueId, userId));
    }

    public Optional<LeagueRow> find(long leagueId, long userId) {
        return jdbc.query("SELECT " + LEAGUE_COLUMNS + " FROM leagues WHERE id = ? AND user_id = ?",
                LEAGUE, leagueId, userId).stream().findFirst();
    }

    public List<LeagueRow> findAll(long userId) {
        return jdbc.query("SELECT " + LEAGUE_COLUMNS
                + " FROM leagues WHERE user_id = ? ORDER BY season DESC, name, id", LEAGUE, userId);
    }

    /** league id by external id, for marking what discovery found as already imported. */
    public Map<String, Long> importedIds(long userId, String platform, int season) {
        Map<String, Long> ids = new HashMap<>();
        jdbc.query("""
                SELECT external_league_id, id FROM leagues
                 WHERE user_id = ? AND platform = ? AND season = ?
                """, rs -> {
            ids.put(rs.getString("external_league_id"), rs.getLong("id"));
        }, userId, platform, season);
        return ids;
    }

    /** The standings. Level records go by points scored, as both platforms do it unless a league chose another way. */
    public List<TeamRow> teams(long leagueId, long userId) {
        return jdbc.query("""
                SELECT external_team_id, name, manager_name, wins, losses, ties, points_for, points_against, streak
                  FROM league_teams WHERE league_id = ? AND user_id = ?
                 ORDER BY wins DESC, ties DESC, losses, points_for DESC NULLS LAST, name
                """, (rs, n) -> new TeamRow(rs.getString("external_team_id"), rs.getString("name"),
                rs.getString("manager_name"), rs.getInt("wins"), rs.getInt("losses"),
                rs.getInt("ties"), new Totals(rs.getBigDecimal("points_for"), rs.getBigDecimal("points_against"),
                        rs.getObject("streak", Integer.class))), leagueId, userId);
    }

    public List<RosterRow> roster(long leagueId, long userId) {
        return jdbc.query("""
                SELECT r.external_team_id, r.external_player_id, r.slot, p.id AS player_id,
                       p.full_name, p.position, t.abbr, p.external_ids->>'espn' AS espn_id,
                       defense.id AS defense_team_id
                  FROM league_rosters r
                  LEFT JOIN players p ON p.id = r.player_id
                  LEFT JOIN teams t ON t.id = p.team_id
                  -- Sleeper names a defense by its team, and calls the Rams LAR where our games have LA.
                  LEFT JOIN teams defense ON r.player_id IS NULL
                       AND defense.abbr = CASE r.external_player_id WHEN 'LAR' THEN 'LA' ELSE r.external_player_id END
                 WHERE r.league_id = ? AND r.user_id = ?
                 ORDER BY r.external_team_id, r.external_player_id
                """, (rs, n) -> new RosterRow(rs.getString("external_team_id"),
                rs.getString("external_player_id"), rs.getString("slot"),
                rs.getObject("player_id", Long.class), rs.getString("full_name"),
                rs.getString("position"), rs.getString("abbr"), rs.getString("espn_id"),
                rs.getObject("defense_team_id", Integer.class)),
                leagueId, userId);
    }

    public List<MatchupRow> matchups(long leagueId, long userId) {
        return jdbc.query("""
                SELECT week, external_team_id, opponent_external_team_id, bracket FROM league_matchups
                 WHERE league_id = ? AND user_id = ? ORDER BY week, external_team_id
                """, (rs, n) -> new MatchupRow(rs.getInt("week"), rs.getString("external_team_id"),
                rs.getString("opponent_external_team_id"),
                rs.getString("bracket") == null ? null : Bracket.valueOf(rs.getString("bracket"))), leagueId, userId);
    }

    /** By week, the teams in the playoffs with nobody to play. */
    public Map<Integer, Set<String>> byes(long leagueId, long userId) {
        Map<Integer, Set<String>> byes = new HashMap<>();
        jdbc.query("SELECT week, external_team_id FROM league_byes WHERE league_id = ? AND user_id = ?", rs -> {
            byes.computeIfAbsent(rs.getInt("week"), week -> new HashSet<>()).add(rs.getString("external_team_id"));
        }, leagueId, userId);
        return byes;
    }

    /** @return false when the league is not the member's or has no such team */
    public boolean setMyTeam(long leagueId, long userId, String externalTeamId) {
        return jdbc.update("""
                UPDATE leagues SET my_team_external_id = ?
                 WHERE id = ? AND user_id = ?
                   AND EXISTS (SELECT 1 FROM league_teams
                                WHERE league_id = ? AND user_id = ? AND external_team_id = ?)
                """, externalTeamId, leagueId, userId, leagueId, userId, externalTeamId) == 1;
    }

    /** @param scoringProfileId the deleted league's profile, for the caller to remove; may be null */
    public record Deleted(Long scoringProfileId) {}

    /**
     * Deletes the league (its teams, rosters and schedule cascade) and, when it
     * was the account's last league, the connection too.
     *
     * @return empty when nothing was deleted -- not found and not yours are the same answer
     */
    public Optional<Deleted> delete(long leagueId, long userId) {
        List<Object[]> deleted = jdbc.query("""
                DELETE FROM leagues WHERE id = ? AND user_id = ?
                RETURNING connection_id, scoring_profile_id
                """, (rs, n) -> new Object[] {rs.getLong("connection_id"),
                rs.getObject("scoring_profile_id", Long.class)}, leagueId, userId);
        if (deleted.isEmpty()) {
            return Optional.empty();
        }
        jdbc.update("""
                DELETE FROM league_connections c WHERE c.id = ? AND c.user_id = ?
                   AND NOT EXISTS (SELECT 1 FROM leagues l WHERE l.connection_id = c.id)
                """, deleted.getFirst()[0], userId);
        return Optional.of(new Deleted((Long) deleted.getFirst()[1]));
    }

    /**
     * By platform, written out whole: a key bound as a parameter would not use the index each of them has, and a
     * platform that is not here has no players of ours to find.
     */
    private static final Map<String, String> PLAYERS_BY_ID = Map.of(
            "sleeper", """
                SELECT external_ids->>'sleeper' AS external_id, min(id) AS player_id
                  FROM players WHERE external_ids->>'sleeper' = ANY (?)
                 GROUP BY 1 HAVING count(*) = 1
                """,
            "espn", """
                SELECT external_ids->>'espn' AS external_id, min(id) AS player_id
                  FROM players WHERE external_ids->>'espn' = ANY (?)
                 GROUP BY 1 HAVING count(*) = 1
                """);

    /**
     * Our player id for each of the platform's ids that resolves unambiguously: a reviewed
     * override first (S0's order), then the id the daily crosswalk stored --
     * refused when two players carry it.
     */
    public Map<String, Long> resolvePlayerIds(String platform, Collection<String> externalIds) {
        Map<String, Long> resolved = new HashMap<>();
        if (externalIds.isEmpty()) {
            return resolved;
        }
        Object[] ids = externalIds.toArray();
        jdbc.query(PLAYERS_BY_ID.get(platform), ps -> ps.setArray(1, textArray(ps.getConnection(), ids)),
                rs -> {
                    resolved.put(rs.getString("external_id"), rs.getLong("player_id"));
                });
        jdbc.query("""
                SELECT external_id, player_id FROM player_id_overrides
                 WHERE platform = ? AND external_id = ANY (?)
                """, ps -> {
                    ps.setString(1, platform);
                    ps.setArray(2, textArray(ps.getConnection(), ids));
                },
                rs -> {
                    resolved.put(rs.getString("external_id"), rs.getLong("player_id"));
                });
        return resolved;
    }

    /**
     * Of these players, the ones this platform's rosters would have been matched to. Of anybody else it cannot be said
     * that no team has him: he could be a spot on a roster we know only by the platform's number.
     */
    public Set<Long> recognized(String platform, Collection<Long> playerIds) {
        Map<Long, String> external = new HashMap<>();
        Long[] ids = playerIds.toArray(Long[]::new);
        jdbc.query("""
                SELECT p.id, COALESCE(o.external_id, p.external_ids->>?) AS external_id
                  FROM players p
                  LEFT JOIN player_id_overrides o ON o.platform = ? AND o.player_id = p.id
                 WHERE p.id = ANY (?)
                """, ps -> {
                    ps.setString(1, platform);
                    ps.setString(2, platform);
                    ps.setArray(3, ps.getConnection().createArrayOf("bigint", ids));
                },
                rs -> {
                    if (rs.getString("external_id") != null) {
                        external.put(rs.getLong("id"), rs.getString("external_id"));
                    }
                });
        Map<String, Long> resolved = resolvePlayerIds(platform, new HashSet<>(external.values()));
        Set<Long> recognized = new HashSet<>();
        external.forEach((id, his) -> {
            if (id.equals(resolved.get(his))) {
                recognized.add(id);
            }
        });
        return recognized;
    }

    private static Array textArray(java.sql.Connection connection, Object[] values)
            throws java.sql.SQLException {
        return connection.createArrayOf("text", values);
    }
}
