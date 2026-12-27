package com.fantasykai.leagues;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

/**
 * One fantasy platform, read as the member (north-star §5).
 *
 * <p>Pure: a provider returns the platform's data and neither writes nor
 * scores. {@link LeagueService} decides what is stored. No provider holds a
 * credential: Sleeper has none to give, and only ESPN's public leagues are read.
 */
public interface LeagueProvider {

    /** The {@code platform} value stored on connections and leagues. */
    String platform();

    /** What a member calls it. */
    String label();

    /** Everything an import or a sync stores, in as few calls as the platform allows. */
    Reading read(String externalLeagueId, int season);

    /**
     * One league, read.
     *
     * @param pairings        who plays whom in the weeks still to play, less the stored ones it is given. Asked last
     *                        and once, because on Sleeper each week is a call. A week the platform has not paired yet
     *                        is absent, never an empty list that reads as "bye"
     * @param pairingsChange  whether a commissioner can move a game, so a stored week is replaced and not kept
     */
    record Reading(LeagueSnapshot snapshot, Function<Set<Integer>, Map<Integer, List<Pairing>>> pairings,
            boolean pairingsChange) {}

    record Pairing(String externalTeamId, String opponentExternalTeamId) {}

    /** A platform where a member has an account that knows its leagues. */
    interface WithAccounts extends LeagueProvider {

        /** The platform account behind a handle the member typed. */
        Account account(String handle);

        /** The account's leagues for a season. */
        List<LeagueSummary> leagues(Account account, int season);
    }

    /** @param externalUserId the platform's stable id; a display name can change */
    record Account(String externalUserId, String displayName) {}

    record LeagueSummary(String externalLeagueId, String name, int season, int numTeams) {}
}
