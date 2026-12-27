import { formatPoints, gamesLabel } from "./board";
import { record } from "./leagues";
import { ordinal, positionPlural } from "./positions";
import type { ProjectionBoardState, Scope } from "./types";

/**
 * What a page's headline says. "The headline is the answer. Never the name of the page" (DESIGN.md),
 * so each of these reads the answer off what the API returned and says it in one short sentence.
 * Pure, so tests/headlines.test.ts can pin every wording.
 */

/** The season board: who is first, at what. A season that is over is in the past tense. */
export function boardHeadline(board: {
  /** The first row's name; null for a board with no rows. */
  leader: string | null;
  season: number;
  current: number;
  position: string | null;
  scope: Scope;
}): string {
  const { leader, season, current, position, scope } = board;
  if (leader === null) return `No ${season} games yet.`;
  const over = season < current;
  const among = position
    ? ` the ${positionPlural(position)}`
    : scope === "per_game"
      ? " per game"
      : scope === "last4"
        ? " the last four weeks"
        : "";
  const when = !over ? "" : among ? ` in ${season}` : ` ${season}`;
  return `${leader} ${over ? "led" : "leads"}${among}${when}.`;
}

/** Under the season board's headline: the leader's number, then what the board is made of. */
export function boardLead(board: {
  top: { points: number; pointsPerGame: number; gamesPlayed: number };
  scope: Scope;
  /** The ruleset's name; null while the list of rulesets loads. */
  ruleset: string | null;
  season: number;
  /** The last week the board counts; null when the API could not say. */
  through: number | null;
  total: number;
}): string {
  const { top, scope, ruleset, season, through, total } = board;
  const games = gamesLabel(top.gamesPlayed);
  const figure =
    scope === "per_game"
      ? `${formatPoints(top.pointsPerGame)} points a game over ${games}.`
      : `${formatPoints(top.points)} points in ${games}.`;
  const from = [
    ruleset,
    through === null ? String(season) : `${season} through Week ${through}`,
    `${total} ${total === 1 ? "player" : "players"}`,
  ];
  return `${figure} ${from.filter(Boolean).join(", ")}.`;
}

/** The week's projections: who should score the most. "Should", because it is a projection. */
export function weekHeadline(board: {
  state: ProjectionBoardState;
  /** The week being played. */
  week: number | null;
  /** The week the rows are for: an earlier one when the board is stale. */
  rowsWeek: number | null;
  leader: string | null;
  position: string | null;
}): string {
  const { state, week, rowsWeek, leader, position } = board;
  if (state === "NO_UPCOMING_WEEK") return "No games left to project.";
  if (leader === null) {
    if (state !== "UNAVAILABLE") return "Nobody to project here.";
    return week === null ? "Projections aren't out yet." : `Week ${week} isn't out yet.`;
  }
  if (position) return `${leader} should top the ${positionPlural(position)}.`;
  return rowsWeek === null ? `${leader} should score the most.` : `${leader} should top Week ${rowsWeek}.`;
}

/** Rankings, on this week: that the week changed things, and which week, or why it didn't yet. */
export function changesHeadline(board: {
  state: ProjectionBoardState;
  week: number | null;
  rowsWeek: number | null;
  /** Whether the week is in the points yet: everything in `COUNTED` (lib/weekChanges.ts). */
  counted: boolean;
}): string {
  const { state, week, rowsWeek, counted } = board;
  if (state === "UNAVAILABLE" || state === "NO_UPCOMING_WEEK") {
    return weekHeadline({ state, week, rowsWeek, leader: null, position: null });
  }
  if (!counted) return "What they usually score.";
  return state === "STALE" && rowsWeek !== null && rowsWeek !== week ? `What Week ${rowsWeek} changed.` : "What this week changes.";
}

/** My Teams: whether the member's leagues came in. */
export function leaguesHeadline(state: "loading" | "failed" | "coming" | "ready", count: number): string {
  if (state === "loading") return "Getting your leagues.";
  if (state === "failed") return "Your leagues didn’t load.";
  if (state === "coming") return "League import is on its way.";
  if (count === 0) return "Bring in your league.";
  return count === 1 ? "Your league is in." : `Your ${count} leagues are in.`;
}

/** One league: where the member's team stands. Its place is its line in the standings below. */
export function teamHeadline(
  team: { name: string; place: number; wins: number; losses: number; ties: number } | null,
  of: number,
): string {
  if (team === null) return "Which team is yours?";
  if (team.wins + team.losses + team.ties === 0) return `${team.name} hasn’t played yet.`;
  return `You’re ${ordinal(team.place)} of ${of} at ${record(team.wins, team.losses, team.ties)}.`;
}

/** Scoring: what the member has of their own to score with. */
export function scoringHeadline(state: "loading" | "failed" | "ready", own: number): string {
  if (state === "loading") return "Getting your rulesets.";
  if (state === "failed") return "Your rulesets didn’t load.";
  if (own === 0) return "Score it like your league does.";
  return own === 1 ? "Your ruleset is ready." : `Your ${own} rulesets are ready.`;
}
