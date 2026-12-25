import { formatPoints } from "./board";
import { LOUD_RAIN, LOUD_WIND } from "./games";
import { OUT_WORDS, gainOf, isOut, lastPractice, oddsOf, type Odds } from "./injuries";
import { matchup, teamNickname } from "./teams";
import { availabilityBadge } from "./projections";
import type { WeekSort } from "./boardParams";
import type { AvailabilityStatus, InjuredPlayer, ProjectionRow, Reason, ReasonSkipped } from "./types";

/**
 * What the week did to a player's points, in figures and in words, read by Rankings and by his own
 * page alike. Nothing here scores anything: every part is the API's, which sends what he usually scores,
 * each reason, and what rounding left, so that they add up to his points. Pure: tests/week-changes.test.ts.
 */

/** To the tenth the pages print, so a difference is always between two numbers on screen. */
export const printed = (points: number) => Number(points.toFixed(1));

/** An API from before the week was counted sends no usual figure: his points are it. */
export const usualOf = (row: ProjectionRow) => row.usual ?? row.points;

/** "+0.7", "−1.4", "0.0". */
export function signed(points: number): string {
  const text = formatPoints(points);
  return printed(points) > 0 ? `+${text}` : text;
}

/** Points gained or lost against his usual, off the two printed figures. */
export const changeOf = (row: ProjectionRow) => printed(printed(row.points) - printed(usualOf(row)));

const SKIPPED: Record<ReasonSkipped, string> = {
  NO_LINE: "No betting line is out yet",
  NO_FORECAST: "There is no forecast for this game",
  ROOF_UNKNOWN: "Nobody has said if the roof will be open",
  LAST_GAME_UNKNOWN: "We don’t know if he missed the last game hurt",
  INJURIES_UNKNOWN: "This week’s injuries aren’t in yet",
};

// ---- Rankings: one row a player ------------------------------------------------------------------

/** One of the three reasons columns: points, a reason there are none, or null for no effect. */
export type ChangeCell = { points: number } | { skipped: string } | null;

export interface Changes {
  line: ChangeCell;
  weather: ChangeCell;
  /** A first game back, and a teammate who is out. */
  injuries: ChangeCell;
}

function cell(reasons: readonly Reason[]): ChangeCell {
  const worked = reasons.filter((r) => r.points !== null);
  if (worked.length > 0) {
    const points = worked.reduce((sum, r) => sum + r.points!, 0);
    return { points };
  }
  const skipped = reasons.find((r) => r.skipped !== null)?.skipped;
  return skipped ? { skipped: SKIPPED[skipped] } : null;
}

export function changesOf(row: ProjectionRow): Changes {
  const of = (...signals: Reason["signal"][]) => cell((row.reasons ?? []).filter((r) => signals.includes(r.signal)));
  return { line: of("LINE"), weather: of("WEATHER"), injuries: of("BACK", "TEAMMATE") };
}

/** The API's order is most points first. The others are by change, and a tie keeps that order. */
export function sortWeek(rows: readonly ProjectionRow[], sort: WeekSort): ProjectionRow[] {
  if (sort === "points") return [...rows];
  const by = (row: ProjectionRow) => (sort === "up" ? -1 : 1) * changeOf(row);
  return [...rows].sort((a, b) => by(a) - by(b));
}

/**
 * What a member should know about his chances, in the few words a row has: "65% to play". Null for
 * nobody worth a word. Without the injury list (`hurt` undefined) his game status still says something.
 */
export function rowStatus(row: ProjectionRow, hurt: InjuredPlayer | undefined): string | null {
  if (row.locked) return "Kicked off";
  if (row.outOnSleeper) return "Out on Sleeper";
  if (hurt && hurt.reason !== "CLEARED") {
    const odds = oddsOf(hurt);
    if (odds.kind === "chance") return `${odds.percent}% to play`;
    if (odds.kind === "early") return "Hurt, no odds yet";
    if (odds.kind === "out") return "Out";
  }
  return availabilityBadge(row.availability.status)?.label ?? null;
}

/** The row in words, for someone who cannot see its columns. */
export function weekWords(row: ProjectionRow, place: number, status: string | null): string {
  const { line, weather, injuries } = changesOf(row);
  const part = (name: string, value: ChangeCell) =>
    value === null
      ? []
      : "skipped" in value
        ? [`${name} not counted: ${value.skipped.charAt(0).toLowerCase()}${value.skipped.slice(1)}`]
        : [`${name} ${signed(value.points)}`];
  return [
    `${place}, ${row.name}, ${row.position}, ${teamNickname(row.team)} ${matchup(row.opponent, row.home)}`,
    ...(status ? [row.outOnSleeper ? `${status}, not official yet` : status] : []),
    `${formatPoints(row.points)} points, usually ${formatPoints(usualOf(row))}`,
    ...part("betting line", line),
    ...part("weather", weather),
    ...part("injuries", injuries),
  ].join(". ");
}

// ---- His page: every reason with its sign, and a total ---------------------------------------------

export interface WhyRow {
  key: string;
  label: string;
  reason: string;
  /** What is printed at the end of the row: "9.8", "−1.2", "–". */
  figure: string;
  /** Where its piece of the beam starts and ends, in points. Null for a row that moved nothing. */
  from: number | null;
  to: number | null;
  kind: "usual" | "gained" | "lost" | "none";
}

const STATUS_WORDS: Record<AvailabilityStatus, string> = {
  AVAILABLE: "isn’t playing",
  UNKNOWN: "isn’t playing",
  QUESTIONABLE: "is questionable",
  DOUBTFUL: "is doubtful",
  OUT: "is out",
  RESERVE: "is on injured reserve",
  NOT_ON_ROSTER: "is off the roster",
};

/** "The Eagles should score 14, against 20 lately." Team scores are whole numbers (DESIGN.md). */
function lineWords(team: string, due: number, recent: number): string {
  const [now, lately] = [Math.round(due), Math.round(recent)];
  const who = `The ${teamNickname(team)} should score`;
  if (now !== lately) return `${who} ${now}, against ${lately} lately`;
  return `${who} ${now}, a little ${due > recent ? "more" : "less"} than lately`;
}

/**
 * "99% chance of rain, 50°, 15 mph wind": rain and wind are named when they are enough to matter. The
 * chance is of anything falling, so near freezing it is of rain or snow.
 */
function weatherWords({ temp, wind, rainChance }: { temp: number | null; wind: number | null; rainChance: number | null }): string {
  const parts = [
    rainChance !== null && rainChance >= LOUD_RAIN ? `${rainChance}% chance of rain${temp !== null && temp > 40 ? "" : " or snow"}` : null,
    temp === null ? null : `${temp}°`,
    wind !== null && wind >= LOUD_WIND ? `${wind} mph wind` : null,
  ].filter(Boolean);
  // Neither is loud and it still cost something: say all of it.
  if (parts.length < 2 && wind !== null && wind > 0 && wind < LOUD_WIND) parts.push(`${wind} mph wind`);
  return parts.join(", ") || "From the forecast";
}

function reasonRow(row: ProjectionRow, reason: Reason): Pick<WhyRow, "label" | "reason"> {
  const why = reason.skipped === null ? null : `${SKIPPED[reason.skipped]}, so it isn’t counted`;
  switch (reason.signal) {
    case "LINE":
      return {
        label: "Betting line",
        reason: why ?? (reason.inputs ? lineWords(row.team, reason.inputs.teamPoints, reason.inputs.recentTeamPoints) : ""),
      };
    case "WEATHER":
      return { label: "Weather", reason: why ?? (reason.inputs ? weatherWords(reason.inputs) : "") };
    case "BACK":
      return {
        label: "First game back",
        reason: why ?? (reason.inputs ? `He missed Week ${reason.inputs.missedWeek} hurt` : ""),
      };
    case "TEAMMATE": {
      if (!reason.inputs) return { label: "Teammates", reason: why ?? "" };
      const { name, position, status } = reason.inputs;
      return {
        label: position !== row.position ? "Backup quarterback" : position === "QB" ? "He starts" : "More work",
        reason: `${name} ${STATUS_WORDS[status]}`,
      };
    }
    default: {
      const unhandled: never = reason;
      return unhandled;
    }
  }
}

/**
 * His points as a list that adds up: his usual, each reason, and, when the printed tenths don't quite
 * make the total, the tenth that rounding left. Each reason's piece of the beam starts where the one
 * before it ended.
 */
export function whyRows(row: ProjectionRow): WhyRow[] {
  const usual = usualOf(row);
  const rows: WhyRow[] = [
    {
      key: "usual", label: "What he usually scores", reason: "Recent games count most",
      figure: formatPoints(usual), from: 0, to: usual, kind: "usual",
    },
  ];
  let at = usual;
  let shown = printed(usual);
  (row.reasons ?? []).forEach((reason, i) => {
    const words = reasonRow(row, reason);
    const key = `${reason.signal}-${i}`;
    if (reason.points === null) {
      rows.push({ key, ...words, figure: "–", from: null, to: null, kind: "none" });
      return;
    }
    const to = at + reason.points;
    rows.push({ key, ...words, figure: signed(reason.points), from: at, to, kind: reason.points >= 0 ? "gained" : "lost" });
    at = to;
    shown = printed(shown + printed(reason.points));
  });
  const left = printed(printed(row.points) - shown);
  if (left !== 0) {
    rows.push({
      key: "rounding", label: "Rounding", reason: "Each part is rounded to a tenth",
      figure: signed(left), from: null, to: null, kind: "none",
    });
  }
  return rows;
}

/** Whether anything about the week moved him, or could not be counted. */
export const nothingNew = (row: ProjectionRow) => (row.reasons ?? []).length === 0;

/** He is on the list and not cleared, or his status says he may not play. */
export function mayNotPlay(row: ProjectionRow | null, hurt: InjuredPlayer | undefined): boolean {
  if (hurt) return hurt.reason !== "CLEARED" || isOut(hurt);
  return row !== null && (row.outOnSleeper === true || availabilityBadge(row.availability.status) !== null);
}

/**
 * "Out" and why, for a player who is ruled out: by his team, by a reserve list, or because he is on no
 * roster. Null while he may still play, an Out that only Sleeper has included. Either source is enough: the
 * injury list leaves out most men who score little, and the week's rosters can be a pull behind it.
 *
 * @param row his line for the week being played; not one from an earlier week, whose status is as old
 */
export function ruledOut(row: ProjectionRow | null, hurt: InjuredPlayer | undefined): Extract<Odds, { kind: "out" }> | null {
  const status = hurt && isOut(hurt) ? hurt.status : row?.availability.status;
  if (status === "RESERVE" || status === "OUT") return { kind: "out", words: OUT_WORDS[status] };
  return status === "NOT_ON_ROSTER" ? { kind: "out", words: "not on an active roster" } : null;
}

/** Whether a next man's points this week already have the starter's work in them. */
const hasTheWork = (row: ProjectionRow) =>
  (row.reasons ?? []).some((r) => r.signal === "TEAMMATE" && r.points !== null && r.inputs?.position === row.position);

/**
 * Why the man playing for `out` has nothing added for the work he takes over. Null when it is added, and
 * when it would be worth nothing.
 */
export function workNotCounted(out: InjuredPlayer, row: ProjectionRow): string | null {
  const next = out.nextMan;
  if (next === null || hasTheWork(row)) return null;
  if (next.ifHeSits !== null) return (gainOf(out) ?? 0) > 0 ? "The extra work isn’t counted yet." : null;
  const catcher = row.position === "WR" ? "receiver" : row.position === "TE" ? "tight end" : null;
  if (catcher) return `We can’t say what the extra work is worth to a backup ${catcher}, so it isn’t counted.`;
  if (out.status === "RESERVE" && lastPractice(out) === null) {
    return "The extra work isn’t counted. We haven’t tested that for a starter who is on injured reserve and not on the injury report.";
  }
  return "He has played too little for us to count the extra work.";
}

/**
 * The hurt players with one number for each man who is already in for a starter: his points this week, as
 * Rankings has them. What the injury list says he would score "if he sits" leaves out the betting line and
 * the weather. A man the board doesn't rank keeps no number.
 */
export function settleNextMen(players: readonly InjuredPlayer[], board: readonly ProjectionRow[]): InjuredPlayer[] {
  const rows = new Map(board.map((row) => [row.playerId, row]));
  return players.map((p) => {
    if (!isOut(p) || p.nextMan === null || p.nextMan.ifHeSits === null) return p;
    const row = rows.get(p.nextMan.player.id);
    return { ...p, nextMan: { ...p.nextMan, ...(row ? { usual: usualOf(row), ifHeSits: row.points } : { ifHeSits: null }) } };
  });
}
