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
     * @param schedule  who plays whom in the weeks still to play and in the playoffs, less the stored weeks it is
     *                  given. Asked last and once, because on Sleeper each week is a call
     * @param rewritten the weeks whose stored games are replaced and not kept: a commissioner can move one, and each
     *                  round of the playoffs is only known once the one before it is over
     */
    record Reading(LeagueSnapshot snapshot, Function<Set<Integer>, Schedule> schedule, Set<Integer> rewritten) {}

    /**
     * @param games by week. One the platform has not paired yet is absent, never an empty list that reads as a bye
     * @param byes  by week, the teams still in the playoffs with nobody to play
     */
    record Schedule(Map<Integer, List<Pairing>> games, Map<Integer, Set<String>> byes) {}

    /** @param bracket null in the regular season, and when the platform does not say */
    record Pairing(String externalTeamId, String opponentExternalTeamId, Bracket bracket) {

        Pairing(String externalTeamId, String opponentExternalTeamId) {
            this(externalTeamId, opponentExternalTeamId, null);
        }
    }

    enum Bracket {
        /** The playoffs themselves. */
        TITLE,
        /** Games for everybody who is out of them, third place included. */
        CONSOLATION
    }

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
