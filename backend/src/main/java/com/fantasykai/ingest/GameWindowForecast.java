package com.fantasykai.ingest;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.BinaryOperator;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What one weather.gov hourly forecast says about the three hours from a kickoff.
 *
 * <p>Two kinds of nothing are kept apart. A value weather.gov sends as null is unknown, and makes
 * that column null: the lowest of two known hours and one unknown is not known. A field that is
 * missing or in another shape means the format changed, and throws, because a saved row is never
 * corrected.
 *
 * @param temp       lowest, in Fahrenheit
 * @param wind       highest, in mph
 * @param rainChance highest, in percent
 * @param shortText  the hour of kickoff
 */
record GameWindowForecast(Instant issuedAt, Integer temp, Integer wind, Integer rainChance, String shortText) {

    static final Duration WINDOW = Duration.ofHours(3);

    /** "7 mph" in all 4,680 hours read on 2026-12-24; weather.gov also documents "5 to 10 mph". */
    private static final Pattern WIND = Pattern.compile("(?:\\d+ to )?(\\d+) mph");

    private record Hour(Instant start, Instant end, JsonNode period) {}

    /** @return empty when the forecast does not reach the end of the game yet */
    static Optional<GameWindowForecast> read(JsonNode hourly, Instant kickoff) {
        JsonNode properties = hourly.path("properties");
        Instant issuedAt = instant(properties, "updateTime");
        JsonNode periods = properties.path("periods");
        if (!periods.isArray() || periods.isEmpty()) {
            throw new IngestException("the hourly forecast has no periods");
        }
        Instant end = kickoff.plus(WINDOW);
        if (instant(periods.get(periods.size() - 1), "endTime").isBefore(end)) {
            return Optional.empty();
        }

        List<Hour> hours = new ArrayList<>();
        Duration covered = Duration.ZERO;
        for (JsonNode period : periods) {
            Hour hour = new Hour(instant(period, "startTime"), instant(period, "endTime"), period);
            if (hour.start().isBefore(end) && hour.end().isAfter(kickoff)) {
                hours.add(hour);
                covered = covered.plus(Duration.between(
                        hour.start().isBefore(kickoff) ? kickoff : hour.start(),
                        hour.end().isAfter(end) ? end : hour.end()));
            }
        }
        if (!covered.equals(WINDOW)) {
            throw new IngestException("the hourly forecast covers %s of the %s from %s"
                    .formatted(covered, WINDOW, kickoff));
        }
        return Optional.of(new GameWindowForecast(issuedAt,
                over(hours, GameWindowForecast::temperature, Math::min),
                over(hours, GameWindowForecast::wind, Math::max),
                over(hours, GameWindowForecast::rainChance, Math::max),
                text(hours.getFirst().period(), "shortForecast")));
    }

    /** Null if any hour is null. */
    private static Integer over(List<Hour> hours, Function<JsonNode, Integer> value, BinaryOperator<Integer> pick) {
        Integer picked = null;
        for (Hour hour : hours) {
            Integer next = value.apply(hour.period());
            if (next == null) {
                return null;
            }
            picked = picked == null ? next : pick.apply(picked, next);
        }
        return picked;
    }

    private static Integer temperature(JsonNode period) {
        if (!"F".equals(text(period, "temperatureUnit"))) {
            throw new IngestException("the hourly forecast is not in Fahrenheit");
        }
        return whole(period, "temperature");
    }

    private static Integer rainChance(JsonNode period) {
        return whole(present(period, "probabilityOfPrecipitation"), "value");
    }

    private static Integer wind(JsonNode period) {
        String speed = text(period, "windSpeed");
        if (speed == null) {
            return null;
        }
        Matcher matcher = WIND.matcher(speed);
        if (!matcher.matches()) {
            throw new IngestException("unreadable wind speed: " + speed);
        }
        return Integer.valueOf(matcher.group(1));
    }

    private static Integer whole(JsonNode parent, String field) {
        JsonNode value = present(parent, field);
        if (value.isNull()) {
            return null;
        }
        if (!value.isNumber()) {
            throw new IngestException("the hourly forecast's " + field + " is not a number");
        }
        return (int) Math.round(value.asDouble());
    }

    private static String text(JsonNode parent, String field) {
        String value = present(parent, field).asText("");
        return value.isBlank() || "null".equals(value) ? null : value.trim();
    }

    private static Instant instant(JsonNode parent, String field) {
        return OffsetDateTime.parse(present(parent, field).asText()).toInstant();
    }

    private static JsonNode present(JsonNode parent, String field) {
        JsonNode value = parent.path(field);
        if (value.isMissingNode()) {
            throw new IngestException("the hourly forecast has no " + field);
        }
        return value;
    }
}
