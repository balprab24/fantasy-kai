package com.fantasykai.projections;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Which projection method runs, and whether the daily job runs it.
 *
 * @param provider   a {@link ProjectionSource#id()}; {@code weighted-average-v1} is the only one
 * @param jobEnabled whether the daily pull runs {@link ProjectionJob} after the ingest, and the
 *                   injury calls and week signals made from its lines. Off by
 *                   default (owner decision 2026-10-12), and turned on only deliberately: a row
 *                   the job writes is locked for good at kickoff, so production needs its one-time
 *                   backfill first. Set in production by {@code PROJECTIONS_JOB_ENABLED}; the
 *                   preconditions and the rollback are {@code deploy/README.md} section 9. Since
 *                   Slice 4 the job projects from weekly rosters, not the interim
 *                   {@code players.team_id}.
 */
@ConfigurationProperties(prefix = "fantasykai.projections")
public record ProjectionProperties(
        @DefaultValue("weighted-average-v1") String provider,
        @DefaultValue("false") boolean jobEnabled) {}
