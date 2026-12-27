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
  /** Which of the week's figures are the columns. */
  columns: WeekColumns;
  /** Which column the list is in the order of. */
  sort: Sort;
  /** The week's board only: leave out everybody whose game has begun. */
  left: boolean;
  season: number;
  /** Kickers and defenses are on the week's board alone: nobody projects them for a season. */
  position: BoardPosition | null;
  scope: Scope;
  /** Requested, not resolved -- `useSelectedProfile` decides whether it may be used. */
  profileId: number | null;
  q: string;
  view?: "overview" | "usage";
}

export type BoardPosition = Position | "K" | "DEF";

export const isPick = (position: BoardPosition | null): position is "K" | "DEF" => position === "K" || position === "DEF";
/** The position the API's boards know; null for everybody, and for the two that have a board of their own. */
export const ranked = (position: BoardPosition | null): Position | null => (isPick(position) ? null : position);

export const WEEK_COLUMNS = ["overview", "reasons", "advanced", "weeks"] as const;
export type WeekColumns = (typeof WEEK_COLUMNS)[number];

/**
 * What a column is sorted by. `w0` to `w3` are the last four weeks, oldest first: the week's own number is not in
 * the address, so a link sent in Week 12 still means "three weeks ago" in Week 16.
 */
export const SORT_KEYS = [
  "points", "usual", "change", "reason", "average", "last4", "line", "weather", "injuries", "usage", "play",
  "snaps", "targets", "carries", "passes", "games", "total", "allowed", "sacks", "picks", "team", "rostered", "w0", "w1", "w2", "w3",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/**
 * A column, most first; `-asc` is least first. Two have names of their own, which links have had since before there
 * were columns to press: `up` is whoever the week moved up the most, `down` whoever it moved down.
 */
export type Sort = SortKey | `${SortKey}-asc` | "up" | "down";

export function sortOf(sort: Sort): { key: SortKey; ascending: boolean } {
  if (sort === "up" || sort === "down") return { key: "change", ascending: sort === "down" };
  const ascending = sort.endsWith("-asc");
  return { key: (ascending ? sort.slice(0, -4) : sort) as SortKey, ascending };
}

export function sortBy(key: SortKey, ascending = false): Sort {
  if (key === "change") return ascending ? "down" : "up";
  return ascending ? `${key}-asc` : key;
}

/** What pressing a column's name does: sort by it, most first, and turn it round when it already is. */
export function pressed(sort: Sort, key: SortKey): Sort {
  const now = sortOf(sort);
  return sortBy(key, now.key === key && !now.ascending);
}

const POSITIONS: BoardPosition[] = ["QB", "RB", "WR", "TE", "K", "DEF"];
export const SCOPES: readonly Scope[] = ["season", "per_game", "last4"];
const SEASON_ONLY = ["season", "scope", "view"];

function int(raw: string | null): number | null {
  return raw !== null && /^[1-9][0-9]{0,9}$/.test(raw) ? Number(raw) : null;
}

function sortFrom(raw: string | null): Sort {
  if (raw === "up" || raw === "down") return raw;
  const key = raw?.replace(/-asc$/, "") as SortKey;
  return SORT_KEYS.includes(key) ? sortBy(key, raw!.endsWith("-asc")) : "points";
}

export function parseBoardParams(
  params: URLSearchParams,
  seasons: { first: number; current: number },
): BoardState {
  const season = int(params.get("season"));
  const pos = params.get("pos") as BoardPosition;
  const scope = params.get("scope") as Scope;
  const columns = params.get("cols") as WeekColumns;
  const board = SEASON_ONLY.some((key) => params.has(key)) ? "season" : "week";
  const known = POSITIONS.includes(pos) && !(board === "season" && isPick(pos));
  return {
    board,
    columns: board === "week" && WEEK_COLUMNS.includes(columns) ? columns : "overview",
    sort: sortFrom(params.get("sort")),
    left: board === "week" && params.get("left") === "1",
    season:
      season !== null && season >= seasons.first && season <= seasons.current
        ? season
        : seasons.current,
    position: known ? pos : null,
    scope: SCOPES.includes(scope) ? scope : "season",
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
  const season = state.board === "season";
  if (season) out.set("season", String(state.season));
  if (state.position && !(season && isPick(state.position))) out.set("pos", state.position);
  if (season && state.scope !== "season") out.set("scope", state.scope);
  if (!season && state.columns !== "overview") out.set("cols", state.columns);
  if (state.sort !== "points") out.set("sort", state.sort);
  if (!season && state.left) out.set("left", "1");
  if (state.profileId !== null) out.set("profileId", String(state.profileId));
  if (season && state.view === "usage") out.set("view", "usage");
  if (state.q.trim()) out.set("q", state.q);
  const text = out.toString();
  return text ? `?${text}` : "";
}
