package com.fantasykai.leagues;

import java.time.Instant;
import java.util.List;

/**
 * What a league's four pages are sent. Every figure is rounded once, here, and one that is not known is null, never 0.
 *
 * <p>A player has the same three on every page: {@code thisWeek}, the number Rankings shows; {@code usual}, the one the
 * injury list has too; and {@code points}, what the page ranks by.
 */
final class LeaguePageDtos {

    private LeaguePageDtos() {}

    /**
     * Where the league is, and the member's team in it.
     *
     * @param phase      NOT_STARTED, PLAYING or FINISHED
     * @param week       the week being played; null unless {@code PLAYING}
     * @param lastWeek   the league's last, its final included
     * @param weeks      the ones "points a week" is over; empty unless {@code PLAYING}
     * @param mine       what the member's team does this week: PLAYING, BYE, OUT, NO_GAME or NOT_LOADED. Null without a
     *                   team, and unless {@code PLAYING}
     * @param playoffs   whether this week is in the league's playoffs
     * @param notCounted starting spots that are in nobody's total
     */
    record Stage(String phase, Integer week, int lastWeek, List<Integer> weeks, String mine, boolean playoffs,
            List<String> notCounted) {}

    /**
     * @param id       ours for a player, and below zero for a team's defense
     * @param playerId null for a defense, which has no page
     * @param opponent null in a week he has no game
     * @param thisWeek 0 when he does not play: {@code away} says why
     * @param points   a week over the weeks that are left, or the whole season's once it is over
     * @param rank     his place by {@code points} at his position in the NFL
     * @param status   AVAILABLE, QUESTIONABLE, DOUBTFUL, OUT, RESERVE, NOT_ON_ROSTER or UNKNOWN
     * @param away     why he does not play this week: BYE, OUT, RESERVE, NO_TEAM, BACKUP. NO_PROJECTION and
     *                 NOT_MODELED say why he has no numbers. Null when he plays
     * @param instead  who starts instead of a backup quarterback, when the depth chart says
     */
    record PlayerLine(long id, Long playerId, String name, String position, String team, String opponent, Boolean home,
            Instant kickoff, boolean started, Double thisWeek, Double usual, Double points, Integer rank, String status,
            String away, String instead) {}

    // ---------------------------------------------------------------- League

    /**
     * @param teams    best first
     * @param bestFree on no team; empty without a team of the member's own, and once the season is over
     */
    record Table(Stage stage, List<TeamLine> teams, List<PlayerLine> bestFree, int unmatched) {}

    /**
     * @param points        its best lineup's, a week or for the season as {@code Stage} says
     * @param parts         that total by position, only the positions the league starts
     * @param others        what kickers and defenses add to it; null when neither is counted
     * @param pointsFor     what the platform says it scored; null, as are the next two, when it did not
     * @param streak        games won in a row, or lost when below zero
     * @param out           the playoffs go on without it
     */
    record TeamLine(int rank, String externalTeamId, String name, String managerName, boolean mine, int wins, int losses,
            int ties, double points, List<PositionPart> parts, Double others, Double pointsFor, Double pointsAgainst,
            Integer streak, boolean out, List<PlayerLine> players) {}

    /** @param rank among the league's teams at that position; two that are level share it */
    record PositionPart(String position, double points, int rank) {}

    // ---------------------------------------------------------------- Matchup

    /**
     * @param week            the one shown: the week being played, or a finished league's last one
     * @param doing           as {@code Stage.mine}, for that week
     * @param otherWeek       the other week of a two-week round, which is in none of the points; null for one week
     * @param mine            null when there is nothing to show for that week
     * @param theirs          null without an opponent
     * @param rows            spot by spot
     * @param others          the league's other games that week
     * @param later           the member's own after it, as far as they are known
     * @param pointsUpdatedAt when we last read what was scored
     */
    record Matchup(Stage stage, Integer week, String doing, boolean consolation, Integer otherWeek, Side mine, Side theirs,
            List<MatchupLine> rows, List<OtherMatchup> others, List<LaterWeek> later, Instant pointsUpdatedAt) {}

    /**
     * @param total   {@code scored}, and what everybody else in the lineup should score
     * @param toPlay  how many starters' games have not begun
     * @param waiting how many starters' games have begun, with nothing scored that we have yet
     */
    record Side(String externalTeamId, String name, int wins, int losses, int ties, double total, double scored,
            int toPlay, int waiting) {}

    /**
     * @param counted false for a spot that is in nobody's total: a kicker's or a defense's, when not every team has one we can
     *                project. Who starts there is shown all the same
     */
    record MatchupLine(String slot, String label, Starter mine, Starter theirs, boolean counted) {}

    /**
     * @param player null for somebody the platform has there whom we could not match
     * @param points null for a man with no number, in a spot that is not counted
     * @param scored whether {@code points} is what he scored, or what he should
     */
    record Starter(PlayerLine player, Double points, boolean scored) {}

    record OtherMatchup(Side one, Side two, boolean title) {}

    /** @param opponent null for a week off in the playoffs */
    record LaterWeek(int week, String opponent, boolean playoffs, boolean consolation) {}

    // ---------------------------------------------------------------- Roster

    /**
     * @param setTotal the total of the lineup set on the platform; null once the season is over
     * @param next     at most three, the most pressing first
     */
    record RosterPage(Stage stage, double total, Double setTotal, Side opponent, List<RosterLine> lineup,
            List<RosterLine> bench, List<RosterLine> reserve, List<NextMove> next, int unmatched,
            Instant pointsUpdatedAt) {}

    /**
     * @param slot      null on the bench
     * @param player    null for a spot nobody can fill, or see {@code unknown}
     * @param points    this week's: scored if {@code scored}, else projected. After the season, the season's
     * @param counted   as on {@link MatchupLine}
     * @param unknown   the platform has somebody there whom we could not match
     * @param differs   BENCHED when he is in the best lineup and the platform has him on the bench, STARTED the other
     *                  way around, else null
     * @param lastThree points a game over his last three
     * @param snapShare his share of his team's snaps lately
     * @param odds      the chance he plays, for a man on the injury list who may
     */
    record RosterLine(String slot, String label, PlayerLine player, Double points, boolean scored, boolean counted,
            boolean unknown, String differs, Double lastThree, Double snapShare, Double odds) {}

    /**
     * @param kind   REPLACE: {@code player} starts and will not play. BACKUP: he may not. START: {@code player} is on the
     *               bench and better than {@code other}. PICKUP: {@code player} is free, and {@code other} goes
     * @param player who it is about: never null
     * @param other  the man to use, to sit or to drop; null when there is nobody to use, or a spot is empty or open. A START
     *               without him is into a spot nobody at all is in
     * @param week   the one {@code points} is about: this one, or for a pickup the first he can play for the member
     * @param points that week's lineup before and after; null for a BACKUP
     */
    record NextMove(String kind, PlayerLine player, PlayerLine other, Double odds, Integer week, Change points) {}

    /** So that what a screen says was gained is always the difference of the two totals it shows. */
    record Change(double before, double after) {}

    // ---------------------------------------------------------------- Waivers

    /**
     * @param week      the one the lineup is for: the first the member can still change, or the first that everybody in
     *                  {@code moves} can play in. Null unless {@code PLAYING}
     * @param total     that week's best lineup, with the moves in {@code moves}
     * @param before    without them
     * @param lineup    spot by spot. {@code total} is the sum of the ones that count
     * @param positions the ones the league starts, in order
     * @param free      on no team in the league and not in {@code best}, the most points a week first. Whoever has no week
     *                  left to play for the member comes last
     * @param hidden    how many free players are left out because one of them may be a man we could not match
     */
    record Waivers(Stage stage, Integer week, double total, double before, List<Move> moves, List<LineupLine> lineup,
            List<Pickup> best, List<String> positions, List<FreePlayer> free, boolean openSpot, int unmatched,
            int hidden) {}

    record Move(PlayerLine add, PlayerLine drop) {}

    /**
     * @param week   the first he can still play for the member
     * @param points that week's lineup before and after it, with the moves already tried in both
     * @param lastThree as on {@link RosterLine}, with {@code snapShare}
     */
    record Pickup(PlayerLine player, PlayerLine drop, int week, Change points, Double lastThree, Double snapShare) {}

    /**
     * @param week   the first he can still play for the member; null for none
     * @param points what he should score that week; null with no week
     * @param lastThree as on {@link RosterLine}, with {@code snapShare}
     */
    record FreePlayer(PlayerLine player, Integer week, Double points, Double lastThree, Double snapShare) {}

    /**
     * @param player  null for a spot nobody can fill, or see {@code unknown}
     * @param points  his that week: scored if {@code scored}, else projected
     * @param counted as on {@link MatchupLine}
     * @param unknown as on {@link RosterLine}
     * @param added   by one of the moves
     */
    record LineupLine(String slot, String label, PlayerLine player, Double points, boolean scored, boolean counted,
            boolean unknown, boolean added) {}
}
