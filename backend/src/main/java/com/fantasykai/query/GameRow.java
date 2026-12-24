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
}
