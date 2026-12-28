package com.fantasykai.leagues;

import com.fantasykai.query.ScoringPosition;
import com.fantasykai.query.StatColumns;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringEngine;
import com.fantasykai.scoring.StatLine;
import com.fantasykai.streamers.StreamerResults;
import com.fantasykai.streamers.StreamerResults.Results;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** A week's games, and what was scored in the ones whose stats we have. */
@Component
class WeekPlayed {

    /**
     * One team's game.
     *
     * @param kickoff null when the schedule has no date for it
     */
    record Game(long id, String opponent, boolean home, Instant kickoff) {

        boolean startedBy(Instant now) {
            return kickoff != null && !kickoff.isAfter(now);
        }
    }

    /**
     * Points under one league's rules, unrounded.
     *
     * @param points by candidate. One who is not in it, in a game that is in {@code games}, scored nothing
     * @param games  whose players' stats are in
     * @param kicks  whose kickers' and defenses' stats are in
     */
    record Scores(Map<Long, Double> points, Set<Long> games, Set<Long> kicks) {

        static final Scores NONE = new Scores(Map.of(), Set.of(), Set.of());

        /** Null while the stats of his game are not in. */
        Double of(long candidate, String position, long game) {
            boolean kicking = "K".equals(position) || TeamDefense.POSITION.equals(position);
            return (kicking ? kicks : games).contains(game) ? points.getOrDefault(candidate, 0.0) : null;
        }
    }

    private static final String GAMES = """
            SELECT g.id, g.home_team_id, g.away_team_id, home.abbr AS home, away.abbr AS away, g.kickoff_at
              FROM games g
              JOIN teams home ON home.id = g.home_team_id
              JOIN teams away ON away.id = g.away_team_id
             WHERE g.season = ? AND g.week = ? AND g.season_type = 'REG' AND g.delisted_at IS NULL
            """;

    private static final String STATS = """
            SELECT s.player_id, s.game_id, p.position, %s
              FROM player_game_stats s
              JOIN players p ON p.id = s.player_id
              JOIN games g ON g.id = s.game_id AND g.season_type = 'REG'
             WHERE s.season = ? AND s.week = ?
            """.formatted(StatColumns.SELECT_LIST);

    private final JdbcTemplate jdbc;
    private final StreamerResults streamers;

    WeekPlayed(JdbcTemplate jdbc, StreamerResults streamers) {
        this.jdbc = jdbc;
        this.streamers = streamers;
    }

    /** By our team id. A team that is not in it has a bye. */
    Map<Integer, Game> games(int season, int week) {
        Map<Integer, Game> games = new HashMap<>();
        jdbc.query(GAMES, rs -> {
            long id = rs.getLong("id");
            OffsetDateTime at = rs.getObject("kickoff_at", OffsetDateTime.class);
            Instant kickoff = at == null ? null : at.toInstant();
            games.put(rs.getInt("home_team_id"), new Game(id, rs.getString("away"), true, kickoff));
            games.put(rs.getInt("away_team_id"), new Game(id, rs.getString("home"), false, kickoff));
        }, season, week);
        return games;
    }

    Scores scores(int season, int week, ResolvedRuleset rules, LeagueStreamerRules kdst) {
        Map<Long, Double> points = new HashMap<>();
        Set<Long> games = new HashSet<>();
        jdbc.query(STATS, rs -> {
            games.add(rs.getLong("game_id"));
            String position = rs.getString("position");
            if (ScoringPosition.ALL.contains(position)) {
                points.put(rs.getLong("player_id"),
                        ScoringEngine.score(new StatLine(position, StatColumns.readValues(rs)), rules));
            }
        }, season, week);
        Results kicking = streamers.of(season, week, week);
        kicking.kickers().forEach((id, his) ->
                points.put(id, kdst.kickers().kicker(his.getFirst().line()).total()));
        kicking.defenses().forEach((team, its) ->
                points.put(TeamDefense.candidate(team), kdst.defenses().defense(its.getFirst().line()).total()));
        return new Scores(points, games, kicking.games());
    }

    /** When stats were last read; null for never. */
    Instant updatedAt() {
        OffsetDateTime at = jdbc.queryForObject(
                "SELECT max(finished_at) FROM ingest_runs WHERE status = 'SUCCESS' AND source = ?", OffsetDateTime.class,
                com.fantasykai.ingest.StatIngestor.SOURCE);
        return at == null ? null : at.toInstant();
    }
}
