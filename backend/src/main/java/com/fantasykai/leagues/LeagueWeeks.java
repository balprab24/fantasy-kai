package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.projections.TargetWeek;
import java.time.Instant;
import java.util.List;
import java.util.stream.IntStream;

/**
 * Where a league is in its season.
 *
 * @param week the week being played, the same one Rankings shows; null unless {@code PLAYING}, or for a season that is
 *             over, when one of its weeks is looked at again ({@link LeagueNow#during})
 * @param last the league's last week, its final included
 * @param left the weeks a lineup can still change in, which is what "points a week" is over. A week whose games have
 *             all kicked off is not one, unless it is the last. {@link #WHOLE_SEASON} alone when the season is over
 */
record LeagueWeeks(Phase phase, Integer week, int last, List<Integer> left) {

    enum Phase { NOT_STARTED, PLAYING, FINISHED }

    /** Stands for every week at once. */
    static final int WHOLE_SEASON = 0;

    static final LeagueWeeks NOT_STARTED = new LeagueWeeks(Phase.NOT_STARTED, null, 0, List.of());

    private static final int LAST_REGULAR_WEEK = 18;
    /** ESPN's default final is two weeks and ends in this one. */
    private static final int USUAL_LAST_WEEK = 17;

    static LeagueWeeks finished(int last) {
        return new LeagueWeeks(Phase.FINISHED, null, last, List.of(WHOLE_SEASON));
    }

    /** @param target the week being played in the league's season */
    static LeagueWeeks at(TargetWeek target, int last, Instant now) {
        int week = target.week().week();
        if (week > last) {
            return finished(last);
        }
        boolean open = target.games().stream().anyMatch(game -> !game.kickedOffBy(now));
        List<Integer> left = IntStream.rangeClosed(open || week == last ? week : week + 1, last).boxed().toList();
        return new LeagueWeeks(Phase.PLAYING, week, last, left);
    }

    /**
     * The league's last week. One saved before we read its playoffs has not said, so it is worked out from when they
     * start and how many teams are in them, and is never earlier than the week most leagues end in.
     */
    static int last(LeagueRow league) {
        if (league.lastWeek() != null) {
            return league.lastWeek();
        }
        Integer start = league.playoffWeekStart();
        if (start == null || start <= 1) {
            return LAST_REGULAR_WEEK;
        }
        if (league.playoffTeams() != null && league.playoffTeams() == 0) {
            return Math.min(start - 1, LAST_REGULAR_WEEK);
        }
        int rounds = PlayoffRounds.of(league.playoffTeams() == null ? 0 : league.playoffTeams());
        return Math.min(LAST_REGULAR_WEEK, Math.max(USUAL_LAST_WEEK, start - 1 + rounds));
    }

    boolean playing() {
        return phase == Phase.PLAYING;
    }
}
