package com.fantasykai.scoring;

import java.util.List;

/**
 * A kicker's or a defense's points with their parts, as {@link ExplainedScore} is for everybody else. Unrounded.
 *
 * @param parts every stat the league scores, in {@link StreamerStat} order. They add up to {@code total}
 */
public record StreamerScore(double total, List<Part> parts) {

    /** @param rate points for each one; null where a table pays, for points and yards allowed */
    public record Part(String stat, double value, Double rate, double points) {}

    static StreamerScore of(List<Part> parts) {
        double total = 0;
        for (Part part : parts) {
            total += part.points();
        }
        return new StreamerScore(total, List.copyOf(parts));
    }
}
