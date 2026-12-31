import { formatPoints } from "./board";
import { easternTime } from "./kickoff";
import { platformName } from "./leagues";
import { ordinal } from "./positions";
import type {
  Away, LeagueDoing, LeagueFreePlayer, LeagueLineupLine, LeagueMatchup, LeagueMove, LeaguePlayer, LeagueStage, LeagueTable, LeagueWaivers, MatchupSide,
} from "./types";

/**
 * A league's four pages, put into words. The figures are the API's. A difference between two of them is taken from the
 * two as they are printed, so what a line says was gained is what its own numbers say. Pure: tests/league-pages.test.ts.
 */

/** The four, by the part of the address after the league's: none for the first. */
export const VIEWS = [
  { segment: null, label: "League" },
  { segment: "matchup", label: "Matchup" },
  { segment: "roster", label: "Roster" },
  { segment: "waivers", label: "Waivers" },
] as const;
export type ViewSegment = (typeof VIEWS)[number]["segment"];

export const viewPath = (league: number, segment: string | null) => `/teams/${league}${segment === null ? "" : `/${segment}`}`;

/** As `formatPoints` prints it. `Math.round` on ten times it rounds 75.85 the other way, and a gap would be off by 0.1. */
const shown = (points: number) => Number(points.toFixed(1));

/** After less before, as they are printed. */
export const gained = ({ before, after }: { before: number; after: number }) => shown(shown(after) - shown(before));

/** "+4.5", "−1.2" with a true minus, "0". */
export function signed(points: number): string {
  const by = shown(points);
  return by === 0 ? "0" : `${by > 0 ? "+" : "−"}${formatPoints(Math.abs(by))}`;
}

/** "weeks 16 and 17", "week 17", "weeks 14 to 17". */
export function weeksWords(weeks: readonly number[]): string {
  if (weeks.length === 0) return "";
  if (weeks.length === 1) return `week ${weeks[0]}`;
  return weeks.length === 2 ? `weeks ${weeks[0]} and ${weeks[1]}` : `weeks ${weeks[0]} to ${weeks[weeks.length - 1]}`;
}

/** What the teams' totals are of. */
export function totalsWords({ phase, weeks }: LeagueStage): string {
  if (phase === "FINISHED") return "The totals are the season’s, to its last week.";
  if (weeks.length === 1) return `The totals are for ${weeksWords(weeks)}, with each team’s best lineup.`;
  return `The totals are an average of ${weeksWords(weeks)}, each with the best lineup of its week, byes and injuries counted.`;
}

/** What a team's or a player's figure is over: a week, or the whole season once there is no week left. */
export const pointsUnit = (stage: LeagueStage) => (stage.phase === "FINISHED" ? "points this season" : "points a week");

/** A figure as it is printed. A team's season is in the thousands, and has the comma. */
export const points = (value: number) => formatPoints(value).replace(/(\d)(\d{3}\.)/, "$1,$2");

/** What each page is, in one line beside its name. Null until the page is in. */
export function pageHint(segment: ViewSegment, stage: LeagueStage | null, matchup: LeagueMatchup | null): string | null {
  if (stage === null) return null;
  const { phase, mine } = stage;
  if (phase === "NOT_STARTED") return "This season hasn’t started.";
  const over = phase === "FINISHED" ? "This league’s season is over." : mine === "OUT" ? "Your season is over." : null;
  const say = (words: string) => (over ? `${over} ${words}` : words);
  switch (segment) {
    case null:
      return phase === "FINISHED"
        ? say("Teams ranked by the points their best lineup scored in it.")
        : say("Teams ranked by the points a week their best lineup should score.");
    case "matchup":
      return matchup === null ? null : matchupHint(matchup, over);
    case "roster":
      return phase === "FINISHED" ? say("What your players scored in it.") : mine === "OUT" ? say("This is still your best lineup.") : "Your best lineup, and what to do next.";
    case "waivers":
      return phase === "FINISHED" ? say("There’s nobody left to pick up for.") : say("Free players in this league, by what they add to your best lineup.");
  }
}

function matchupHint({ stage, week, theirs, doing, consolation }: LeagueMatchup, over: string | null): string {
  if (stage.phase === "FINISHED") return theirs ? `${over} Your last game was week ${week}, against ${theirs.name}.` : over!;
  if (theirs) return consolation ? `${over ?? ""} Week ${week} is a consolation game against ${theirs.name}.`.trim() : `Week ${week}, you against ${theirs.name}.`;
  return `Week ${week}. ${DOING_SHORT[doing ?? "NO_GAME"]}`;
}

const DOING_SHORT: Record<LeagueDoing, string> = {
  PLAYING: "You have a game.",
  BYE: "You have the week off.",
  OUT: "Your season is over.",
  NO_GAME: "You have no game.",
  NOT_LOADED: "We don’t have its games yet.",
};

const DOING_WORDS: Record<LeagueDoing, string> = {
  PLAYING: "You have a game this week.",
  BYE: "You have the week off, and play in the next round.",
  OUT: "You’re out of the playoffs. This is what your best lineup scores without a game.",
  NO_GAME: "You have no game this week.",
  NOT_LOADED: "We don’t have this week’s games in your league yet.",
};
export const doingWords = (doing: LeagueDoing) => DOING_WORDS[doing];

/** Spots nobody's total counts, and why. Null when there are none. */
export function notCountedWords(notCounted: readonly string[]): string | null {
  const names = ["K", "D/ST"].filter((spot) => notCounted.includes(spot)).map((spot) => (spot === "K" ? "Kickers" : "Defenses"));
  const rest = notCounted.filter((spot) => spot !== "K" && spot !== "D/ST");
  const words: string[] = [];
  if (names.length > 0) {
    const both = names.length === 2 ? "Kickers and defenses" : names[0];
    words.push(`${both} aren’t in any team’s total here: not every team has one we can project.`);
  }
  if (rest.length > 0) words.push(`${rest.join(", ")} spots aren’t in any total: we don’t project those positions.`);
  return words.length > 0 ? words.join(" ") : null;
}

/** A team's bar, for somebody who can't see one. */
export function barWords(team: LeagueTable["teams"][number], unit: string): string {
  const parts = team.parts.map((part) => `${part.position} ${formatPoints(part.points)}, ${ordinal(part.rank)} in the league`);
  if (team.others) parts.push(`kicker and defense ${formatPoints(team.others)}`);
  return `${points(team.points)} ${unit}: ${parts.join("; ")}`;
}

/** "Won 3 in a row", "Lost 1". Null when the platform doesn't say. */
export function streakWords(streak: number | null): string | null {
  if (streak === null || streak === 0) return null;
  const games = Math.abs(streak);
  return `${streak > 0 ? "Won" : "Lost"} ${games === 1 ? "the last one" : `${games} in a row`}`;
}

/** Under a game that is close, either side can still win it: about one good play and a field goal. */
const CLOSE = 8;

/** What the two totals come to. Never a chance of winning, and never "won": it is our count, not the league's. */
export function gapWords(mine: MatchupSide, theirs: MatchupSide): { words: string; by: string | null } {
  const by = shown(shown(mine.total) - shown(theirs.total));
  const done = [mine, theirs].every((side) => side.toPlay + side.waiting === 0);
  if (by === 0) return { words: done ? "You finished level" : "You’re level", by: null };
  const figure = `by ${formatPoints(Math.abs(by))}`;
  if (done) return { words: by > 0 ? "You finished ahead" : "You finished behind", by: figure };
  if (Math.abs(by) < CLOSE) return { words: `Close one, you’re ${by > 0 ? "ahead" : "behind"}`, by: figure };
  return { words: by > 0 ? "You’re ahead" : "You’re behind", by: figure };
}

/** "61.8 scored, 4 to play, 2 started". */
export function sideWords({ scored, toPlay, waiting }: MatchupSide): string {
  const parts = [`${formatPoints(scored)} scored`];
  if (toPlay > 0 || waiting === 0) parts.push(`${toPlay} to play`);
  if (waiting > 0) parts.push(`${waiting} started`);
  return parts.join(", ");
}


const AWAY: Record<Away, string> = {
  BYE: "bye",
  OUT: "out",
  RESERVE: "on IR",
  NO_TEAM: "no team",
  BACKUP: "not starting",
  NO_PROJECTION: "no numbers yet",
  NOT_MODELED: "not projected",
};
export const awayWords = (away: Away) => AWAY[away];

/**
 * What is under a starter's points. Never "live": his points come in the morning after his game, and until then they
 * are what he should score, or 0 with why.
 */
export function pointsCaption(scored: boolean, player: LeaguePlayer): string {
  if (scored) return "scored";
  if (player.away !== null) return AWAY[player.away];
  return player.started ? "started" : "projected";
}

/** Instead of a caption, for a starter who is in nobody's total. */
export const NOT_COUNTED = "not counted";
/** A starting spot whose man we have no name for. */
export const UNKNOWN_STARTER = "Somebody we couldn’t match";

/** When the points came in, and when more do. */
export function pointsStamp(updatedAt: string | null): string {
  const when = "Points come in the morning after a game.";
  return updatedAt === null ? when : `${when} Last updated ${easternTime(updatedAt)}.`;
}

/** A two-week round's points are one week's: say which, and which is missing. */
export function roundWords({ week, otherWeek }: Pick<LeagueMatchup, "week" | "otherWeek">): string | null {
  if (week === null || otherWeek === null) return null;
  return otherWeek > week
    ? `This round lasts two weeks. These are week ${week}’s points, and week ${otherWeek} counts too.`
    : `This round lasts two weeks. These are week ${week}’s points, without what week ${otherWeek} added.`;
}

/** Who scores `other` out: why a starter won't play. */
function goneWords(player: LeaguePlayer): string {
  switch (player.away) {
    case "BYE":
      return `${player.name} has the week off.`;
    case "RESERVE":
      return `${player.name} is on injured reserve.`;
    case "NO_TEAM":
      return `${player.name} isn’t on a team.`;
    case "BACKUP":
      return player.instead ? `${player.instead} is starting instead of ${player.name}.` : `${player.name} isn’t starting this week.`;
    case "NO_PROJECTION":
    case "NOT_MODELED":
      return `We have no numbers for ${player.name}.`;
    default:
      return `${player.name} won’t play this week.`;
  }
}

/** One thing to do next: what, why, and where to see more. */
export function moveWords({ kind, player, other, odds, week, points }: LeagueMove): { title: string; body: string } {
  const adds = points === null ? null : formatPoints(gained(points));
  switch (kind) {
    case "REPLACE":
      return other
        ? { title: `Start ${other.name} for ${player.name}`, body: `${goneWords(player)} ${other.name} adds ${adds} points this week.` }
        : { title: `Replace ${player.name}`, body: `${goneWords(player)} Nobody on your bench can start for him.` };
    case "START":
      return other
        ? { title: `Start ${player.name} over ${other.name}`, body: `Adds ${adds} points this week.` }
        : { title: `Start ${player.name}`, body: `Adds ${adds} points this week. You have an empty spot he can fill.` };
    case "BACKUP": {
      const chance = `${player.name} is ${Math.round(odds! * 100)}% to play.`;
      return {
        title: `Have a backup ready for ${player.name}`,
        body: other
          ? `${chance} ${other.name} is your best option still to play, ${formatPoints(other.thisWeek ?? 0)} points.`
          : `${chance} Nobody on your bench can start for him.`,
      };
    }
    case "PICKUP":
      return {
        title: other ? `Pick up ${player.name}, drop ${other.name}` : `Pick up ${player.name}`,
        body: `Adds ${adds} points to your best lineup in week ${week}.${other ? "" : " You have an open spot."}`,
      };
  }
}

/** The lineup set on the platform, when it falls short of the best one. */
export function noteOnSet(best: number, set: number, platform: string): string | null {
  const by = gained({ before: set, after: best });
  return by <= 0 ? null : `The lineup set on ${platform} comes to ${formatPoints(set)}, ${formatPoints(by)} short of this one.`;
}

// ---- Trying moves on Waivers ----------------------------------------------------------------------

/** The most the API tries at once (`LeaguePages.Trial.MOST`). */
export const MOST_MOVES = 10;
const MOVE = /^-?[1-9][0-9]{0,9}(:-?[1-9][0-9]{0,9})?$/;

/** The moves in an address, each `add` or `add:drop`. One that isn't one is left out. */
export function parseMoves(params: URLSearchParams): string[] {
  return params.getAll("try").filter((move) => MOVE.test(move)).slice(0, MOST_MOVES);
}

export function movesSearch(moves: readonly string[]): string {
  return moves.length === 0 ? "" : `?${moves.map((move) => `try=${move}`).join("&")}`;
}

/** Who a move adds. */
export const added = (move: string) => Number(move.split(":")[0]);

/** How many of each position "All" lists. One quarterback, kicker or defense is all most teams start. */
const LISTED: Record<string, number> = { RB: 9, WR: 9, TE: 9 };
const LISTED_OTHERWISE = 3;

/** The free players under a tab, best first as the API sent them. */
export function freeUnder(free: readonly LeagueFreePlayer[], position: string | null): LeagueFreePlayer[] {
  if (position !== null) return free.filter(({ player }) => player.position === position);
  const seen = new Map<string, number>();
  return free.filter(({ player: { position: at } }) => {
    seen.set(at, (seen.get(at) ?? 0) + 1);
    return seen.get(at)! <= (LISTED[at] ?? LISTED_OTHERWISE);
  });
}

/** Free players we left out because we can't tell they are free. */
export function hiddenWords(hidden: number, unmatched: number, platform: string): string | null {
  if (hidden === 0) return null;
  const who = hidden === 1 ? "One player isn’t" : `${hidden} players aren’t`;
  return `${who} listed, because we can’t be sure they’re free: ${platformName(platform)} has ${unmatched === 1 ? "somebody" : "people"} on a roster we couldn’t match.`;
}

/** Why the lineup under "Try a move" is that week's, when it isn't this week's. */
export function weekWords({ stage, week, moves }: Pick<LeagueWaivers, "stage" | "week" | "moves">): string | null {
  if (week === null || week === stage.week) return null;
  if (moves.length > 0) return `Week ${week} is the first you can still change with ${moves.length === 1 ? "him" : "all of them"} in it.`;
  return stage.mine === "BYE" || stage.mine === "NO_GAME"
    ? `You have no game in week ${stage.week}, so this is week ${week}.`
    : `It’s too late to change week ${stage.week}, so this is week ${week}.`;
}

/** After a man's name in that lineup: what the other pages have under his points, unless they are simply what he should score. */
export function lineupNote({ counted, scored, player }: LeagueLineupLine, thisWeek: boolean): string | null {
  if (!counted) return NOT_COUNTED;
  if (!thisWeek || player === null) return null;
  const caption = pointsCaption(scored, player);
  return caption === "projected" ? null : caption;
}
