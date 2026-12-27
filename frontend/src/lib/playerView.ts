import type { LampWeek } from "./light";
import type { CareerSeason, CareerWeek, GamelogWeek } from "./types";

/**
 * Small, pure facts the player view derives for display from what the API
 * returned -- which tab is open, how far into a season the data runs, which
 * games are the recent ones, how many weeks a player started. Nothing here
 * scores, adds or rounds a fantasy point: every point shown is the API's.
 */

/**
 * What `?tab=` can name. "overview" is the top of the view; each of the others is one of the tabs
 * at the foot of it, and a link that names one opens scrolled to it.
 */
export const PLAYER_TABS = ["overview", "log", "performance", "career", "scoring"] as const;
export type PlayerTab = (typeof PLAYER_TABS)[number];

/** `?tab=` as typed by whoever typed it: anything unknown is the overview. */
export function parseTab(raw: string | null): PlayerTab {
  return (PLAYER_TABS as readonly string[]).includes(raw ?? "") ? (raw as PlayerTab) : "overview";
}

/** The last regular-season week a player has a game in, or null for none. */
export function lastWeekPlayed(season: Pick<CareerSeason, "weeks">): number | null {
  return season.weeks.length ? Math.max(...season.weeks.map((w) => w.week)) : null;
}

/**
 * The most recent games, newest first -- every game in the log, playoffs
 * included, since this is a record of what he did. `count` at most.
 */
export function recentGames(weeks: readonly GamelogWeek[], count = 5): GamelogWeek[] {
  return [...weeks].sort((a, b) => b.week - a.week).slice(0, count);
}

/**
 * Weeks inside a 12-team league's starter line at his position that week
 * (`line`, from `STARTERS` in lib/board.ts -- passed in, so this module stays
 * import-free for `node --test`), out of the weeks he played. Null when there
 * is no line: a position v1 does not rank.
 */
export function starterShare(
  weeks: readonly Pick<CareerWeek, "posRank">[],
  line: number | undefined,
): { starts: number; games: number; line: number } | null {
  if (line === undefined) return null;
  return {
    starts: weeks.filter((w) => w.posRank !== null && w.posRank <= line).length,
    games: weeks.length,
    line,
  };
}

/**
 * Every regular-season week from 1 to the last one with a game, each either a
 * game or a gap. A gap is "no game recorded": a bye, an injury, a healthy
 * scratch -- the data does not say which, so the view never names one.
 */
export function weekSlots(season: Pick<CareerSeason, "weeks">): { week: number; game: CareerWeek | null }[] {
  const last = lastWeekPlayed(season) ?? 0;
  const byWeek = new Map(season.weeks.map((w) => [w.week, w]));
  return Array.from({ length: last }, (_, i) => ({ week: i + 1, game: byWeek.get(i + 1) ?? null }));
}

/**
 * The weeks of a season with no game of his in them, for `seasonLamps` to ask about. `through` is
 * the last week to look at when it is later than his last game, or null to stop there.
 */
export function quietWeeks(season: Pick<CareerSeason, "weeks">, through: number | null): number[] {
  const played = new Set(season.weeks.map((w) => w.week));
  const last = Math.max(lastWeekPlayed(season) ?? 0, through ?? 0);
  return Array.from({ length: last }, (_, i) => i + 1).filter((week) => !played.has(week));
}

/**
 * A season as a row of lamps: each week's points and, under them, his share of the snaps.
 *
 * A week without a game of his is a ring when his team played and a speck when it had the week off.
 * `teams` is who played in each such week, and his team is the one he played for on either side of
 * it. When they were two, and only one of them played, nobody can say which he was on; then, and
 * while a week's games are still loading, it is only "no game".
 */
export function seasonLamps(
  season: Pick<CareerSeason, "weeks">,
  log: readonly Pick<GamelogWeek, "week" | "seasonType" | "snapPct" | "team">[],
  teams: ReadonlyMap<number, ReadonlySet<string>>,
  through: number | null,
): LampWeek[] {
  const games = log.filter((w) => w.seasonType === "REG").sort((a, b) => a.week - b.week);
  const snaps = new Map(games.map((w) => [w.week, w.snapPct]));
  const quiet = quietWeeks(season, through).map((week): LampWeek => {
    const playing = teams.get(week);
    const his = [games.findLast((g) => g.week < week), games.find((g) => g.week > week)].flatMap((g) => (g ? [g.team] : []));
    if (!playing || his.length === 0) return { week, state: "none" };
    const on = his.filter((team) => playing.has(team)).length;
    return { week, state: on === his.length ? "out" : on === 0 ? "bye" : "none" };
  });
  const played = season.weeks.map((game): LampWeek => {
    const snap = snaps.get(game.week) ?? null;
    return { week: game.week, state: "played", points: game.points, note: snap === null ? undefined : `${Math.round(snap)}%` };
  });
  return [...played, ...quiet].sort((a, b) => a.week - b.week);
}

/** One game on the performance chart: his season and week, and the API's figures for it. */
export interface ChartGame {
  season: number;
  week: number;
  game: CareerWeek | null;
}

/**
 * His last `count` regular-season games across every season the career holds,
 * oldest first -- what "Last 17" draws. Games only: a week with no game is not
 * a game, so it takes no slot here (a single season's chart shows those gaps).
 * `seasons` is the career's own list, newest first.
 */
export function lastGames(seasons: readonly Pick<CareerSeason, "season" | "weeks">[], count = 17): ChartGame[] {
  const all = [...seasons]
    .sort((a, b) => a.season - b.season)
    .flatMap((s) => [...s.weeks].sort((a, b) => a.week - b.week).map((game) => ({ season: s.season, week: game.week, game })));
  return all.slice(Math.max(0, all.length - count));
}

/**
 * The four bands the player view lights figures by: 0 is the top one and the
 * brightest, 3 the bottom one and the darkest. Light, never red and green:
 * more is brighter, as everywhere else (DESIGN.md).
 */
export type HeatStep = 0 | 1 | 2 | 3;

/**
 * Where a week (or a season) finished at his position, in a 12-team league's
 * terms: the 1st to 12th, 13th to 24th, 25th to 36th, or below. Null when
 * there is no rank -- a bye, a playoff game, a position v1 does not rank.
 */
export function finishStep(rank: number | null): HeatStep | null {
  if (rank === null || !(rank >= 1)) return null;
  return rank <= 12 ? 0 : rank <= 24 ? 1 : rank <= 36 ? 2 : 3;
}

/**
 * Where a box-score figure falls against the league's cut-offs
 * (`lib/heatBands.ts`, passed in so this module stays import-free): the
 * figures that open the first, second and third band, at or above each -- or
 * at or below each, for a stat where fewer is better.
 */
export function statStep(value: number, cuts: readonly [number, number, number], fewerIsBetter = false): HeatStep {
  const [first, second, third] = cuts;
  if (fewerIsBetter) return value <= first ? 0 : value <= second ? 1 : value <= third ? 2 : 3;
  return value >= first ? 0 : value >= second ? 1 : value >= third ? 2 : 3;
}
