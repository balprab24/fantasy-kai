package com.fantasykai.api;

import com.fantasykai.projections.StartingQuarterbacks.Quarterback;
import com.fantasykai.query.GameRow;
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
     */
    public record Side(String team, BigDecimal expected, Integer score, Quarterback quarterback) {}

    public record Stadium(String id, String name) {}

    /** {@code RETRACTABLE}: it moves, and nobody has said which way yet. */
    public enum Roof { OUTDOORS, INDOORS, RETRACTABLE }

    /**
     * From kickoff to three hours after: the lowest temperature in Fahrenheit, the highest wind in
     * mph, the highest chance of rain or snow in percent, and weather.gov's words at kickoff. Null is
     * a value it did not give, never 0.
     */
    public record Forecast(Integer temp, Integer wind, Integer rainChance, String shortText, Instant issuedAt) {}

    static Game game(GameRow row, Map<String, Quarterback> quarterbacks) {
        boolean abroad = row.stadiumId() == null && "Neutral".equals(row.location());
        Roof roof = abroad ? null : roof(row.roof(), row.venueRoof());
        GameRow.Forecast f = row.forecast();
        return new Game(row.id(), row.kickoff(),
                new Side(row.awayTeam(), expected(row.totalLine(), row.spreadLine(), false), row.awayScore(),
                        quarterbacks.get(row.awayTeam())),
                new Side(row.homeTeam(), expected(row.totalLine(), row.spreadLine(), true), row.homeScore(),
                        quarterbacks.get(row.homeTeam())),
                row.spreadLine(), row.totalLine(),
                row.stadiumId() == null ? null : new Stadium(row.stadiumId(), row.stadiumName()),
                abroad, roof,
                // Owner decision 2026-12-23: under a moving roof weather counts only once it is known open.
                f == null || roof != Roof.OUTDOORS ? null
                        : new Forecast(f.temp(), f.wind(), f.rainChance(), f.shortText(), f.issuedAt()));
    }

    /** What nflverse says about the day wins; it is blank at a moving roof until the game is played. */
    private static Roof roof(String onTheDay, String building) {
        String known = onTheDay != null ? onTheDay : building;
        return switch (known) {
            case null -> null;
            case "outdoors", "open" -> Roof.OUTDOORS;
            case "dome", "closed" -> Roof.INDOORS;
            case "retractable" -> Roof.RETRACTABLE;
            default -> null;
        };
    }

    private static BigDecimal expected(BigDecimal total, BigDecimal homeBy, boolean home) {
        if (total == null || homeBy == null) {
            return null;
        }
        // Halving a number with one decimal place is exact in two or three.
        return total.add(home ? homeBy : homeBy.negate()).divide(BigDecimal.TWO);
    }
}
