package com.fantasykai.leagues;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * One league as the platform reports it, already translated into our terms --
 * scoring as a {@link LeagueScoring}, lineup slots as {@link RosterSlot}s. The only
 * points in it are the platform's own totals for a team, which are shown and never used.
 *
 * @param slots          starting-slot counts; BENCH and IR included
 * @param unmodeledSlots slot names the league uses that no {@link RosterSlot} covers, with counts
 * @param playoffWeekStart the week after the regular season's last one, with or without playoffs; 0 is Sleeper's
 *                       "none", and null is that the platform does not say
 * @param lastWeek       the last week the league plays, its playoffs included; null when the platform does not say
 * @param remainingWeeks regular-season weeks not yet finished
 */
public record LeagueSnapshot(
        String externalLeagueId,
        String name,
        int season,
        int numTeams,
        LeagueType type,
        LeagueScoring scoring,
        Map<RosterSlot, Integer> slots,
        Map<String, Integer> unmodeledSlots,
        Integer playoffTeams,
        Integer playoffWeekStart,
        Integer lastWeek,
        Integer tradeDeadline,
        List<Integer> remainingWeeks,
        List<Team> teams,
        List<RosterEntry> roster) {

    public LeagueSnapshot {
        slots = Map.copyOf(slots);
        unmodeledSlots = Map.copyOf(unmodeledSlots);
        remainingWeeks = List.copyOf(remainingWeeks);
        teams = List.copyOf(teams);
        roster = List.copyOf(roster);
    }

    public enum LeagueType { REDRAFT, KEEPER, DYNASTY, UNKNOWN }

    /**
     * @param ownerIds platform account ids that manage this team, co-owners included
     * @param totals   what the platform says it has scored
     */
    public record Team(String externalTeamId, String name, String managerName,
            Set<String> ownerIds, int wins, int losses, int ties, Totals totals) {

        public Team {
            ownerIds = Set.copyOf(ownerIds);
        }
    }

    /**
     * The platform's own numbers for a team. Facts to show: nothing of ours is ranked by them or added to them.
     * Each is null when it did not say, or said something that is no such number.
     *
     * @param streak 3 is three wins in a row, and -2 is two losses
     */
    public record Totals(BigDecimal pointsFor, BigDecimal pointsAgainst, Integer streak) {

        public static final Totals UNKNOWN = new Totals(null, null, null);

        /** Past any season's, and what the column holds. */
        private static final double MOST = 999_999;

        static Totals of(Double pointsFor, Double pointsAgainst, Integer streak) {
            return new Totals(points(pointsFor), points(pointsAgainst),
                    streak == null || streak == 0 || Math.abs(streak) > 100 ? null : streak);
        }

        private static BigDecimal points(Double points) {
            return points == null || !(Math.abs(points) < MOST) ? null
                    : BigDecimal.valueOf(points).setScale(2, RoundingMode.HALF_UP);
        }
    }

    /** @param slot a {@link RosterSlot} name for a starter, or BENCH, IR, TAXI or UNMODELED */
    public record RosterEntry(String externalTeamId, String externalPlayerId, String slot) {}
}
