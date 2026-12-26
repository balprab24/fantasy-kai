package com.fantasykai.ingest;

import java.util.HashMap;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** The id lookups the ingestors share: gsis or pfr id to player, abbreviation to team, nflverse's game id to game. */
final class Lookups {

    private Lookups() {}

    /** Players by nflverse gsis id -- the only key a feed row is tied to a player by, never a name. */
    static Map<String, Long> players(JdbcTemplate jdbc) {
        Map<String, Long> players = new HashMap<>();
        jdbc.query("SELECT gsis_id, id FROM players WHERE gsis_id IS NOT NULL",
                rs -> {
                    players.put(rs.getString(1), rs.getLong(2));
                });
        return players;
    }

    /** The snap counts name players by Pro Football Reference's id. */
    static Map<String, Long> playersByPfr(JdbcTemplate jdbc) {
        Map<String, Long> players = new HashMap<>();
        // JdbcTemplate reads the ? of jsonb's own "has this key" as a parameter.
        jdbc.query("SELECT external_ids ->> 'pfr', id FROM players WHERE external_ids ->> 'pfr' IS NOT NULL", rs -> {
            players.put(rs.getString(1), rs.getLong(2));
        });
        return players;
    }

    static Map<String, Long> games(JdbcTemplate jdbc, int season) {
        Map<String, Long> games = new HashMap<>();
        jdbc.query("SELECT nflverse_game_id, id FROM games WHERE season = ?", rs -> {
            games.put(rs.getString(1), rs.getLong(2));
        }, season);
        return games;
    }

    static Map<String, Integer> teams(JdbcTemplate jdbc) {
        Map<String, Integer> teams = new HashMap<>();
        jdbc.query("SELECT abbr, id FROM teams", rs -> {
            teams.put(rs.getString(1), rs.getInt(2));
        });
        return teams;
    }
}
