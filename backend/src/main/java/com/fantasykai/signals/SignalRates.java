package com.fantasykai.signals;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * The frozen effects behind every week signal, read from {@code resources/signals/<id>.json}.
 *
 * <p>{@code scripts/backtest.sh signals-v2-choose} writes the file and nobody edits it by hand. A stored
 * signal names the file it came from, so new effects are a new file and a new id, never an edit to an old one.
 * {@code week-signals-v1} has another shape, and only its backtest reads it.
 *
 * @param id        the file's name, stored beside every signal
 * @param seasons   the seasons the effects were fitted on
 * @param minUsual  the fewest usual points, Half PPR, of a player they were fitted on
 * @param smallest  a signal that moves a player by less than this many Half PPR points is dropped
 * @param positions by position
 */
public record SignalRates(String id, List<Integer> seasons, double minUsual, double smallest,
        Map<String, Effects> positions) {

    /** The effects production uses. */
    public static final String CURRENT = "week-signals-v2";

    private static final Map<String, SignalRates> LOADED = new ConcurrentHashMap<>();

    private static final JsonMapper JSON =
            JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES).build();

    /**
     * Each is a share of his usual stat line: -0.05 takes 5% off it. 0 is one that was dropped, because it
     * was too small, the wrong way round or no help.
     *
     * @param raise          for each point his team should score above what it was due to in his recent games
     * @param cut            for each point below it
     * @param wind10         wind from {@link WeekSignals#WIND} mph
     * @param wind15         wind from {@link WeekSignals#STRONG_WIND} mph, instead of {@code wind10}
     * @param cold           under {@link WeekSignals#COLD} degrees
     * @param wet            rain or snow
     * @param back           his first game back
     * @param quarterbackOut his quarterback is out
     * @param snaps          his share of the offense's snaps
     * @param snapChange     what his last two games added to it
     * @param chances        what his chances were worth over his usual points, less 1
     * @param epa            expected points added on each play of his
     */
    public record Effects(double raise, double cut, double wind10, double wind15, double cold, double wet,
            double back, double quarterbackOut, Measure snaps, Measure snapChange, Measure chances, Measure epa) {

        public Effects {
            Objects.requireNonNull(snaps, "snaps");
            Objects.requireNonNull(snapChange, "snapChange");
            Objects.requireNonNull(chances, "chances");
            Objects.requireNonNull(epa, "epa");
        }
    }

    /**
     * An effect whose input is measured against what is typical.
     *
     * @param effect   for each 1 of the input above what is typical
     * @param start    with {@code perPoint}, what is typical: a straight line on his usual points
     * @param least    the lowest it was fitted on, once the typical is taken off. A lower one counts as this
     * @param most     the highest
     */
    public record Measure(double effect, double start, double perPoint, double least, double most) {

        public double typical(double usualPoints) {
            return start + perPoint * usualPoints;
        }

        public double change(double input, double usualPoints) {
            return effect * Math.clamp(input - typical(usualPoints), least, most);
        }
    }

    public SignalRates {
        if (!(minUsual > 0 && smallest > 0)) {
            throw new IllegalArgumentException("not week signal rates: " + id);
        }
        seasons = List.copyOf(seasons);
        // Sorted, not Map.copyOf: the backtest writes this record to a committed file.
        positions = Collections.unmodifiableMap(new TreeMap<>(positions));
    }

    public Effects of(String position) {
        Effects effects = positions.get(position);
        if (effects == null) {
            throw new IllegalArgumentException(id + " has no effects for " + position);
        }
        return effects;
    }

    /** Read once and kept. */
    public static SignalRates load(String id) {
        return LOADED.computeIfAbsent(id, SignalRates::read);
    }

    private static SignalRates read(String id) {
        String file = "/signals/" + id + ".json";
        try (InputStream in = SignalRates.class.getResourceAsStream(file)) {
            if (in == null) {
                throw new IllegalStateException("no " + file + " on the classpath");
            }
            SignalRates rates = JSON.readValue(in, SignalRates.class);
            if (!rates.id().equals(id)) {
                throw new IllegalStateException(file + " says it is " + rates.id());
            }
            return rates;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
