import type { Position, Scope } from "./types";

/**
 * The rankings page's state, as it lives in the URL.
 *
 * In the URL so that a board survives a round trip to a player page and back,
 * a refresh, and being sent to someone -- and parsed defensively, because a
 * URL is typed by whoever typed it: every value is checked against the same
 * whitelist the API holds, and anything unknown falls back to its default
 * rather than reaching a query key.
 *
 * One route, two boards. `/rankings` is this week's: what each player should
 * score and what moved it. A URL that names a season, a window or a view --
 * which only ever meant the season's board -- is still that board, so a link
 * to one opens what it always did.
 *
 * Pure, so it can be checked without a browser (`tests/`).
 */
export interface BoardState {
  board: "week" | "season";
  /** The week's board only. */
  sort: WeekSort;
  season: number;
  position: Position | null;
  scope: Scope;
  /** Requested, not resolved -- `useSelectedProfile` decides whether it may be used. */
  profileId: number | null;
  q: string;
  view?: "overview" | "usage";
}

/** Most points first, or whoever the week moved up or down the most. */
export type WeekSort = "points" | "up" | "down";

const POSITIONS: Position[] = ["QB", "RB", "WR", "TE"];
const SCOPES: Scope[] = ["season", "per_game", "last4"];
const SEASON_ONLY = ["season", "scope", "view"];

function int(raw: string | null): number | null {
  return raw !== null && /^[1-9][0-9]{0,9}$/.test(raw) ? Number(raw) : null;
}

export function parseBoardParams(
  params: URLSearchParams,
  seasons: { first: number; current: number },
): BoardState {
  const season = int(params.get("season"));
  const pos = params.get("pos");
  const scope = params.get("scope");
  const sort = params.get("sort");
  return {
    board: SEASON_ONLY.some((key) => params.has(key)) ? "season" : "week",
    sort: sort === "up" || sort === "down" ? sort : "points",
    season:
      season !== null && season >= seasons.first && season <= seasons.current
        ? season
        : seasons.current,
    position: POSITIONS.includes(pos as Position) ? (pos as Position) : null,
    scope: SCOPES.includes(scope as Scope) ? (scope as Scope) : "season",
    profileId: int(params.get("profileId")),
    q: (params.get("q") ?? "").slice(0, 60),
    ...(params.get("view") === "usage" ? { view: "usage" as const } : {}),
  };
}

/**
 * The query string for a state, defaults omitted so an untouched board keeps a
 * clean URL. The season's board always names its season, the current one
 * included: that is what makes it the season's.
 */
export function boardSearch(state: BoardState): string {
  const out = new URLSearchParams();
  if (state.board === "season") out.set("season", String(state.season));
  if (state.position) out.set("pos", state.position);
  if (state.board === "season" && state.scope !== "season") out.set("scope", state.scope);
  if (state.board === "week" && state.sort !== "points") out.set("sort", state.sort);
  if (state.profileId !== null) out.set("profileId", String(state.profileId));
  if (state.board === "season" && state.view === "usage") out.set("view", "usage");
  if (state.q.trim()) out.set("q", state.q);
  const text = out.toString();
  return text ? `?${text}` : "";
}
