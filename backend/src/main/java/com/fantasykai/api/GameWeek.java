package com.fantasykai.api;

import com.fantasykai.projections.StartingQuarterbacks.Quarterback;
import com.fantasykai.projections.StartingQuarterbacks.Starters;
import com.fantasykai.query.GameRow;
import com.fantasykai.query.GameRow.Roof;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * One week of games.
 *
 * @param week null when the season has no week left to show, and then there are no games
 */
public record GameWeek(int season, Integer week, List<Game> games) {

    /**
     * One game. {@code spreadLine} is how many points the home team is favored by, negative when the
     * visitors are; both lines are null until they are posted.
     *
     * @param stadium null when it is not one of the 30 in {@code venues}
     * @param abroad  a neutral site outside those 30. No forecast covers it
     * @param roof    null when nobody can say
     * @param forecast only where weather can reach the field, and null there until it is close enough
     */
    public record Game(long id, Instant kickoff, Side away, Side home, BigDecimal spreadLine,
            BigDecimal totalLine, Stadium stadium, boolean abroad, Roof roof, Forecast forecast) {}

    /**
     * @param expected what the line says this team should score, unrounded: half the total, moved by
     *                 half the spread. Worked out on read and never stored. Null without both lines
     * @param score    null until the game is over and the score is in
     * @param quarterback the healthy one highest on Sleeper's depth chart before the game; null when
     *                 the chart does not say. He can be one nobody has projected: a first start
     * @param returningQuarterback the team's regular one, healthy again with no game status, while the chart
     *                 still has {@code quarterback} above him. Either could play. Null for nobody, which is
     *                 nearly always
     */
    public record Side(String team, BigDecimal expected, Integer score, Quarterback quarterback,
            Quarterback returningQuarterback) {}

    public record Stadium(String id, String name) {}

    /**
     * From kickoff to three hours after: the lowest temperature in Fahrenheit, the highest wind in
     * mph, the highest chance of rain or snow in percent, and weather.gov's words at kickoff. Null is
     * a value it did not give, never 0.
     */
    public record Forecast(Integer temp, Integer wind, Integer rainChance, String shortText, Instant issuedAt) {}

    static Game game(GameRow row, Map<String, Starters> starters) {
        GameRow.Forecast f = row.forecastThatCounts();
        return new Game(row.id(), row.kickoff(),
                side(row.awayTeam(), row.expected(false), row.awayScore(), starters.get(row.awayTeam())),
                side(row.homeTeam(), row.expected(true), row.homeScore(), starters.get(row.homeTeam())),
                row.spreadLine(), row.totalLine(),
                row.stadiumId() == null ? null : new Stadium(row.stadiumId(), row.stadiumName()),
                row.abroad(), row.overhead(),
                f == null ? null : new Forecast(f.temp(), f.wind(), f.rainChance(), f.shortText(), f.issuedAt()));
    }

    /** @param starters null when the chart does not say */
    private static Side side(String team, BigDecimal expected, Integer score, Starters starters) {
        return new Side(team, expected, score, starters == null ? null : starters.first(),
                starters == null ? null : starters.returning());
    }
}
