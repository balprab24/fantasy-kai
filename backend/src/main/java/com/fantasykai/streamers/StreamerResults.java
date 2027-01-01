package com.fantasykai.streamers;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** What kickers and defenses did in games that are over, for the league that scores it. The projections start from the same lines. */
@Component
public class StreamerResults {

    /** @param line indexed by {@link com.fantasykai.scoring.StreamerStat} */
    public record Result(int week, long gameId, double[] line) {}

    /**
     * Oldest first.
     *
     * @param kickers  by our player id. One who did not kick in a game has nothing for it
     * @param defenses by our team id
     * @param games    those whose stats are in: a kicker with nothing for one of them did not kick
     */
    public record Results(Map<Long, List<Result>> kickers, Map<Integer, List<Result>> defenses, Set<Long> games) {}

    private final JdbcTemplate jdbc;

    public StreamerResults(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The regular season's weeks {@code from} to {@code to}. */
    public Results of(int season, int from, int to) {
        Map<Integer, List<Result>> defenses = new HashMap<>();
        Set<Long> games = new HashSet<>();
        jdbc.query(StreamerInputs.GAMES_OF, rs -> {
            games.add(rs.getLong("game_id"));
            defenses.computeIfAbsent(rs.getInt("team_id"), id -> new ArrayList<>())
                    .add(new Result(rs.getInt("week"), rs.getLong("game_id"), StreamerInputs.game(rs).defense()));
        }, season, from, to);
        Map<Long, List<Result>> kickers = new HashMap<>();
        jdbc.query(StreamerInputs.KICKS_OF, rs -> {
            kickers.computeIfAbsent(rs.getLong("player_id"), id -> new ArrayList<>())
                    .add(new Result(rs.getInt("week"), rs.getLong("game_id"), StreamerInputs.line(rs, true)));
        }, season, from, to);
        kickers.values().forEach(his -> his.sort(java.util.Comparator.comparingInt(Result::week)));
        return new Results(kickers, defenses, games);
    }
}
