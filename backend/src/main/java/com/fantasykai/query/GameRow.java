package com.fantasykai.query;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * One scheduled game as stored, with its closing or current line and the latest forecast for the
 * time it is played now. Everything from {@code kickoff} on can be null: a line lands about a week
 * ahead, a score after the game, and a forecast only outdoors, in the United States and close.
 *
 * @param spreadLine points the home team is favored by; negative when the visitors are
 * @param location   'Home' or 'Neutral'
 * @param roof       how the roof was on the day; blank at a moving roof until the game is played
 * @param stadiumId  null when the stadium is not one of ours, or nflverse has filed the wrong one
 * @param venueRoof  the building: 'outdoors', 'dome' or 'retractable'
 */
public record GameRow(
        long id,
        Instant kickoff,
        String awayTeam,
        String homeTeam,
        BigDecimal spreadLine,
        BigDecimal totalLine,
        Integer awayScore,
        Integer homeScore,
        String location,
        String roof,
        String stadiumId,
        String stadiumName,
        String venueRoof,
        Forecast forecast) {

    /** What {@code game_forecast} holds. A null is a value weather.gov did not give, never 0. */
    public record Forecast(Integer temp, Integer wind, Integer rainChance, String shortText, Instant issuedAt) {}

    /** {@code RETRACTABLE}: it moves, and nobody has said which way yet. */
    public enum Roof { OUTDOORS, INDOORS, RETRACTABLE }

    /** At a neutral site that is not one of ours. No forecast covers it. */
    public boolean abroad() {
        return stadiumId == null && "Neutral".equals(location);
    }

    /**
     * Whether weather can reach the field; null when nobody can say, and abroad. What nflverse says about
     * the day wins; it is blank at a moving roof until the game is played.
     */
    public Roof overhead() {
        String known = roof != null ? roof : venueRoof;
        return abroad() ? null : switch (known) {
            case null -> null;
            case "outdoors", "open" -> Roof.OUTDOORS;
            case "dome", "closed" -> Roof.INDOORS;
            case "retractable" -> Roof.RETRACTABLE;
            default -> null;
        };
    }

    /**
     * The forecast, only where it counts. Owner decision 2026-12-23: under a moving roof that is once the
     * roof is known to be open.
     */
    public Forecast forecastThatCounts() {
        return overhead() == Roof.OUTDOORS ? forecast : null;
    }

    /** What the line says this side should score. */
    public BigDecimal expected(boolean home) {
        return expected(totalLine, spreadLine, home);
    }

    /**
     * Half the total, moved by half the spread. Worked out on read and never stored on a game.
     *
     * @param homeBy points the home team is favored by
     * @return unrounded, and null without both
     */
    public static BigDecimal expected(BigDecimal total, BigDecimal homeBy, boolean home) {
        if (total == null || homeBy == null) {
            return null;
        }
        // Halving a number with one decimal place is exact in two or three.
        return total.add(home ? homeBy : homeBy.negate()).divide(BigDecimal.TWO);
    }
}
