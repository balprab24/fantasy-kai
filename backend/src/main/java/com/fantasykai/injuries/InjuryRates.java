package com.fantasykai.injuries;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * The frozen rates behind every injury call, read from {@code resources/injuries/<id>.json}.
 *
 * <p>{@code scripts/backtest.sh injuries-validate} writes the file and nobody edits it by hand. A
 * stored call names the file it came from, so new rates are a new file and a new id
 * ({@code injury-odds-v2}), never an edit to this one.
 *
 * @param id           the file's name, stored beside every call
 * @param seasons      the seasons the rates were counted over
 * @param minUsual     the fewest usual points, Half PPR, a counted player had. The rates say nothing
 *                     about anyone below it
 * @param shrinkage    how many cases at the all-injury rate each body part's own count is blended with
 * @param all          every case, by last practice
 * @param parts        by body part, then last practice. A day off (REST, NOT_INJURY) is counted on its
 *                     own, blended with nothing
 * @param questionable listed Questionable, by last practice
 * @param cleared      practiced, and has no game status once his team had posted its statuses
 * @param doubtful     listed Doubtful, whatever he practiced
 * @param questionableMultiplier what a Questionable player who plays does to his usual stat line
 * @param nextMan      what the man behind a missing starter scores, by position
 */
public record InjuryRates(String id, List<Integer> seasons, double minUsual, int shrinkage, Table all,
        Map<BodyPart, Table> parts, Table questionable, Rate cleared, Rate doubtful,
        double questionableMultiplier, Map<String, NextMan> nextMan) {

    /** The rates production uses. */
    public static final String CURRENT = "injury-odds-v1";

    private static final Map<String, InjuryRates> LOADED = new ConcurrentHashMap<>();

    private static final JsonMapper JSON =
            JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES).build();

    /**
     * @param cases how many players the rate was counted over, before any blending
     * @param rate  how often they played, blended where the table says so
     */
    public record Rate(int cases, int played, double rate) {

        public Rate {
            if (cases < 0 || played < 0 || played > cases || !(rate >= 0 && rate <= 1)) {
                throw new IllegalArgumentException("not a rate: " + played + " of " + cases + ", " + rate);
            }
        }

        /** {@code (played + weight x towards) / (cases + weight)}: docs/kai/findings.md. */
        public static Rate blended(int cases, int played, int weight, double towards) {
            return new Rate(cases, played, (played + weight * towards) / (cases + weight));
        }

        public static Rate counted(int cases, int played) {
            return new Rate(cases, played, (double) played / cases);
        }
    }

    public record Table(Rate full, Rate limited, Rate none) {

        public Table {
            if (full == null || limited == null || none == null) {
                throw new IllegalArgumentException("a table has a rate for every kind of practice");
            }
        }

        public Rate after(Practice practice) {
            return switch (practice) {
                case FULL -> full;
                case LIMITED -> limited;
                case NONE -> none;
            };
        }

        public int cases() {
            return full.cases() + limited.cases() + none.cases();
        }

        /** Every kind of practice together, for a player whose own is not known. */
        Rate any() {
            return Rate.counted(cases(), full.played() + limited.played() + none.played());
        }
    }

    /** {@code start + his x (his usual points) + starter x (the starter's)}, in Half PPR points. */
    public record NextMan(double start, double his, double starter) {}

    public InjuryRates {
        if (all == null || questionable == null || cleared == null || doubtful == null) {
            throw new IllegalArgumentException("the rates are missing a table");
        }
        if (!(questionableMultiplier > 0 && questionableMultiplier <= 1)) {
            throw new IllegalArgumentException("a questionable multiplier of " + questionableMultiplier);
        }
        seasons = List.copyOf(seasons);
        // Sorted, not Map.copyOf: the backtest writes this record to a committed file.
        parts = Collections.unmodifiableMap(new TreeMap<>(parts));
        nextMan = Collections.unmodifiableMap(new TreeMap<>(nextMan));
    }

    /** The body part's own table, or every injury together for a part with none. */
    public Table forPart(BodyPart part) {
        return parts.getOrDefault(part, all);
    }

    /** Read once and kept: an old call is still explained by the file it came from. */
    public static InjuryRates load(String id) {
        return LOADED.computeIfAbsent(id, InjuryRates::read);
    }

    private static InjuryRates read(String id) {
        String file = "/injuries/" + id + ".json";
        try (InputStream in = InjuryRates.class.getResourceAsStream(file)) {
            if (in == null) {
                throw new IllegalStateException("no " + file + " on the classpath");
            }
            InjuryRates rates = JSON.readValue(in, InjuryRates.class);
            if (!rates.id().equals(id)) {
                throw new IllegalStateException(file + " says it is " + rates.id());
            }
            return rates;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
