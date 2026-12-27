import { formatPoints, type BoardRow } from "./board";
import { perGameTone, placeAmong, pointsTone, quarterTone, snapTone, totalTone, type BoxTone, type PointBands } from "./bands";
import type { SortKey, WeekColumns } from "./boardParams";
import { isKicker, type Pick as Pickup } from "./streamers";
import type { MemberBoardRow, Position, ProjectionRow, Scope } from "./types";
import { biggestReason, changeOf, changesOf, printed, signed, usualOf, type Changes } from "./weekChanges";

/**
 * The columns of both boards: what each is called, the number it is sorted by, and what its box prints. Pure:
 * tests/board-columns.test.ts. Nothing is scored here and nothing is filled in: a figure the API did not send is
 * a dash, and one it never sends is not a column (the pull request lists those).
 */
export interface BoardColumn {
  key: SortKey;
  label: string;
  /** What it is, for a pointer over its name. */
  title?: string;
  /** The figure the list is about, and the only one a phone has room for. */
  lead?: true;
  /** Room for a reason beside its figure. */
  wide?: true;
  /** The first to go when the list is narrower than its design. */
  minor?: true;
}

export interface Cell {
  tone: BoxTone;
  /** "23.6", "+1.2", "–", or nothing at all for something that did not happen. */
  figure: string;
  /** A reason's name, ahead of its figure. */
  label?: string;
  /** For a pointer: what the figure is made of, or why there is none. */
  title?: string;
  /** What a dash or an empty box means, for someone who can't see one. */
  spoken?: string;
  /** Points gained this week, which are lit. */
  gained?: boolean;
}

const EMPTY: Cell = { tone: "none", figure: "" };
const missing = (why: string): Cell => ({ tone: "none", figure: "–", title: why, spoken: why });

/** A figure that is points up or down. */
const moved = (points: number, title?: string): Cell => ({
  tone: "plain", figure: printed(points) === 0 ? "0" : signed(points), gained: printed(points) > 0, title,
});

/** His season a game: null before he has played one. */
const perGame = (total: number | undefined, games: number | undefined) => (total === undefined || !games ? null : total / games);

// ---- This week -----------------------------------------------------------------------------------

/** A projection, and the same player's season beside it: undefined while that loads, and for a first game. */
export interface WeekItem {
  row: ProjectionRow;
  season: MemberBoardRow | undefined;
}

const PROJECTED: BoardColumn = { key: "points", label: "Projected", title: "What he should score this week", lead: true };
const USUAL: BoardColumn = { key: "usual", label: "Usually", title: "What he usually scores: recent games count most" };
const AVERAGE: BoardColumn = { key: "average", label: "Average", title: "Points a game this season" };
const LAST4: BoardColumn = { key: "last4", label: "Last 4", title: "Points a game over the last four weeks" };
const REASONS: BoardColumn[] = [
  { key: "line", label: "Line", title: "What the betting line says his team should score, against lately" },
  { key: "weather", label: "Weather", title: "The forecast for his game" },
  { key: "injuries", label: "Injuries", title: "A first game back, or a teammate who is out" },
  { key: "usage", label: "Usage", title: "How he’s being used: his share of the snaps, and what his chances are worth" },
  { key: "play", label: "Play", title: "How well he’s playing: what his plays are worth to his team" },
];

const WEEK_KEYS = ["w0", "w1", "w2", "w3"] as const;
/** The last four weeks a season's rows hold, each under its own number. */
function weekColumns(weeks: readonly number[], firstIsMinor: boolean): BoardColumn[] {
  return weeks.map((week, i) => ({
    key: WEEK_KEYS[i],
    label: `Wk ${week}`,
    title: `Points in Week ${week}`,
    ...(firstIsMinor && i === 0 && weeks.length === 4 ? { minor: true as const } : {}),
  }));
}

/**
 * @param weeks the last four weeks with a game in them, oldest first; none while the season loads
 * @param position who is listed: a column that is nothing but dashes for them is left out
 */
export function weekBoardColumns(columns: WeekColumns, weeks: readonly number[], position: Position | null): BoardColumn[] {
  switch (columns) {
    case "overview":
      return [
        PROJECTED, USUAL,
        { key: "change", label: "Change", title: "This week against what he usually scores" },
        { key: "reason", label: "Biggest reason", title: "What moves his number most this week", wide: true },
        AVERAGE, { ...LAST4, minor: true },
      ];
    case "reasons":
      return [PROJECTED, USUAL, ...REASONS];
    case "advanced": {
      const catches: BoardColumn[] = [
        { key: "snaps", label: "Snaps", title: "His share of his team’s snaps lately, recent games counting most" },
        { key: "targets", label: "Targets", title: "Targets a game this season" },
      ];
      const passes: BoardColumn = { key: "passes", label: "Passes", title: "Passes a game this season" };
      return [
        PROJECTED,
        ...(position === "QB" ? [passes] : catches),
        { key: "carries", label: "Carries", title: "Carries a game this season" },
        ...(position === null ? [passes] : []),
        AVERAGE,
      ];
    }
    case "weeks":
      return [PROJECTED, AVERAGE, LAST4, ...weekColumns(weeks, true)];
  }
}

/** His share of the snaps, in percent. The API sends it with the reason it is part of, and not without. */
function snapsOf(row: ProjectionRow): number | null {
  const share = row.reasons?.find((r) => r.signal === "ROLE")?.inputs;
  return share && "snapShare" in share && share.snapShare !== null ? 100 * share.snapShare : null;
}

const CHANGES: Partial<Record<SortKey, keyof Changes>> = { line: "line", weather: "weather", injuries: "injuries", usage: "usage", play: "play" };

/** What a column is sorted by. Null is "nothing to sort by", and goes last either way round. */
export function weekValue({ row, season }: WeekItem, key: SortKey): number | null {
  const change = CHANGES[key];
  if (change) {
    const cell = changesOf(row)[change];
    return cell !== null && "points" in cell ? cell.points : null;
  }
  switch (key) {
    case "points": return row.points;
    case "usual": return usualOf(row);
    case "change": return changeOf(row);
    case "reason": return biggestReason(row)?.points ?? null;
    case "snaps": return snapsOf(row);
    default: return seasonValue(season, key);
  }
}

/** Only quarterbacks throw, and nobody throws to one. */
const NOT_HIS = "Not part of his position";

export function weekCell(item: WeekItem, key: SortKey, bands: PointBands | null): Cell {
  const { row, season } = item;
  const change = CHANGES[key];
  if (change) {
    const cell = changesOf(row)[change];
    if (cell === null) return EMPTY;
    return "skipped" in cell ? missing(cell.skipped) : moved(cell.points, cell.why);
  }
  switch (key) {
    case "points":
      // His game has begun: the number is what we said, and no longer a reason to do anything.
      return { tone: row.locked ? "none" : pointsTone(row.points, bands), figure: formatPoints(row.points) };
    case "usual":
      return { tone: "plain", figure: formatPoints(usualOf(row)) };
    case "change":
      return moved(changeOf(row));
    case "reason": {
      const most = biggestReason(row);
      if (most) return { ...moved(most.points, most.why), label: most.label };
      return { tone: "none", figure: row.locked ? "Game started" : "Nothing new" };
    }
    case "snaps": {
      const share = snapsOf(row);
      if (row.position === "QB") return missing("A quarterback plays every snap");
      return share === null
        ? missing("We don’t have his snaps this week")
        : { tone: snapTone(row.position, share), figure: `${Math.round(share)}%` };
    }
    default:
      return seasonCell(season, row.position, key, bands);
  }
}

// ---- A season ------------------------------------------------------------------------------------

/** What the season's board ranks by, and so what its first column is. */
const RANKED_BY: Record<Scope, Pick<BoardColumn, "label" | "title">> = {
  season: { label: "Points", title: "Points this season" },
  per_game: { label: "Average", title: "Points a game" },
  last4: { label: "Points", title: "Points over the last four weeks" },
};

export function seasonBoardColumns(scope: Scope, view: "overview" | "usage", weeks: readonly number[]): BoardColumn[] {
  return [
    { key: "points", ...RANKED_BY[scope], lead: true },
    { key: "games", label: "Games", title: scope === "last4" ? "Games in the last four weeks" : "Games he played" },
    scope === "per_game" ? { key: "total", label: "Points", title: "Points this season" } : AVERAGE,
    ...(scope === "last4" ? [] : [LAST4]),
    { key: "change", label: "Change", title: "His last four weeks against his season, in points a game" },
    ...(view === "usage"
      ? ([
          { key: "passes", label: "Passes", title: "Pass attempts" },
          { key: "carries", label: "Carries" },
          { key: "targets", label: "Targets" },
        ] satisfies BoardColumn[])
      : weekColumns(weeks, true)),
  ];
}

/**
 * The figures a season's row holds, by the column that shows them. `targets`, `carries` and `passes` are a game,
 * which sorts a list of players the way it reads: the season's board prints the totals (`seasonCell`).
 */
function seasonValue(row: MemberBoardRow | undefined, key: SortKey): number | null {
  if (!row) return null;
  switch (key) {
    case "average": return row.pointsPerGame;
    case "total": return row.points;
    case "last4": return row.recentPpg;
    case "change": return row.form;
    case "games": return row.gamesPlayed;
    case "targets": return perGame(row.usage?.targets, row.gamesPlayed);
    case "carries": return perGame(row.usage?.rushAtt, row.gamesPlayed);
    case "passes": return perGame(row.usage?.passAtt, row.gamesPlayed);
    case "w0": case "w1": case "w2": case "w3":
      return row.recentWeeks[WEEK_KEYS.indexOf(key)]?.points ?? null;
    default: return null;
  }
}

const TOTALS: Partial<Record<SortKey, keyof NonNullable<MemberBoardRow["usage"]>>> = { targets: "targets", carries: "rushAtt", passes: "passAtt" };

export function seasonBoardValue(row: BoardRow & MemberBoardRow, key: SortKey): number | null {
  if (key === "points") return row.value;
  // In the season's usage view these are totals, so they are what it sorts by.
  const total = TOTALS[key];
  return total ? (row.usage?.[total] ?? null) : seasonValue(row, key);
}

/** The columns both boards have, off a season's row: his average, his last four weeks, each week, his usage a game. */
export function seasonCell(row: MemberBoardRow | undefined, position: string, key: SortKey, bands: PointBands | null): Cell {
  const value = seasonValue(row, key);
  const none = row ? "No game to count" : "No games this season";
  switch (key) {
    case "average": case "last4":
      return value === null ? missing(none) : { tone: pointsTone(value, bands), figure: formatPoints(value) };
    case "w0": case "w1": case "w2": case "w3":
      return value === null ? missing("No game that week") : { tone: pointsTone(value, bands), figure: formatPoints(value) };
    case "targets": case "carries": case "passes": {
      if ((key === "passes") !== (position === "QB") && key !== "carries") return missing(NOT_HIS);
      const stat = ({ targets: "targets", carries: "rush_att", passes: "pass_att" } as const)[key];
      return value === null ? missing(none) : { tone: perGameTone(position, stat, value), figure: formatPoints(value) };
    }
    default:
      return EMPTY;
  }
}

export function seasonBoardCell(row: BoardRow & MemberBoardRow, key: SortKey, scope: Scope, bands: PointBands | null): Cell {
  switch (key) {
    case "points":
      return {
        figure: formatPoints(row.value),
        tone: scope === "per_game" ? pointsTone(row.value, bands) : totalTone(row.value, scope === "last4" ? row.recentWeeks.length : row.dataThrough, bands),
      };
    case "total":
      return { tone: totalTone(row.points, row.dataThrough, bands), figure: formatPoints(row.points) };
    case "games":
      return { tone: "plain", figure: String(row.gamesPlayed) };
    case "change":
      return row.form === null ? missing("Not enough games to compare") : moved(row.form);
    case "targets": case "carries": case "passes": {
      const total = row.usage?.[TOTALS[key]!];
      if (total === undefined) return missing("Not available right now");
      const stat = ({ targets: "targets", carries: "rush_att", passes: "pass_att" } as const)[key];
      const tone = total === 0 ? "none" : perGameTone(row.position, stat, perGame(total, row.gamesPlayed));
      return { tone, figure: String(total) };
    }
    default:
      return seasonCell(row, row.position, key, bands);
  }
}

// ---- Kickers and defenses ------------------------------------------------------------------------

export const DEFENSE_COLUMNS: BoardColumn[] = [
  { ...PROJECTED, title: "What it should score this week" },
  { key: "allowed", label: "Points allowed", title: "What the betting line says the other team should score" },
  { key: "sacks", label: "Sacks", title: "Sacks we project" },
  { key: "picks", label: "Interceptions", title: "Interceptions we project" },
];
export const KICKER_COLUMNS: BoardColumn[] = [
  PROJECTED,
  { key: "team", label: "Team points", title: "What the betting line says his team should score" },
  { key: "rostered", label: "Rostered", title: "The share of Sleeper’s leagues he is on a team in" },
];

export function pickValue(pick: Pickup, key: SortKey): number | null {
  switch (key) {
    case "points": return pick.points;
    case "allowed": return isKicker(pick) ? null : pick.opponentPoints;
    case "sacks": return pick.parts.find((p) => p.stat === "sacks")?.value ?? null;
    case "picks": return pick.parts.find((p) => p.stat === "interceptions")?.value ?? null;
    case "team": return isKicker(pick) ? pick.teamPoints : null;
    case "rostered": return isKicker(pick) ? pick.rosteredPct : null;
    default: return null;
  }
}

/** Judged against the others on the list: nobody's twenty points mean anything for a kicker. */
export function pickCell(pick: Pickup, key: SortKey, all: readonly Pickup[], over: boolean): Cell {
  const value = pickValue(pick, key);
  if (value === null) return missing(key === "rostered" ? "Sleeper doesn’t list him" : key === "allowed" || key === "team" ? "No betting line yet" : "Not projected");
  if (key === "rostered") return { tone: "plain", figure: value > 0 && value < 1 ? "<1%" : `${Math.round(value)}%` };
  const whole = key === "allowed" || key === "team";
  const as = (n: number) => (whole ? Math.round(n) : printed(n));
  const others = all.flatMap((p) => pickValue(p, key) ?? []).map(as);
  const tone = quarterTone(placeAmong(as(value), others, key === "allowed"), others.length);
  return { tone: over && key === "points" ? "none" : tone, figure: whole ? String(as(value)) : formatPoints(value) };
}

// ---- Both ----------------------------------------------------------------------------------------

/** Most first, or least first. Nobody without the figure is ahead of somebody with it, and a tie keeps its order. */
export function inOrder<T>(items: readonly T[], value: (item: T) => number | null, ascending: boolean): T[] {
  return items
    .map((item) => ({ item, by: value(item) }))
    .sort((a, b) => {
      if (a.by === null || b.by === null) return a.by === b.by ? 0 : a.by === null ? 1 : -1;
      return ascending ? a.by - b.by : b.by - a.by;
    })
    .map(({ item }) => item);
}
