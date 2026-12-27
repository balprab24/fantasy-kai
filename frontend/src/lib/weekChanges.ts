import { formatPoints } from "./board";
import { LOUD_RAIN, LOUD_WIND } from "./games";
import { OUT_WORDS, gainOf, isOut, lastPractice, oddsOf, type Odds } from "./injuries";
import { easternTime } from "./kickoff";
import { positionName } from "./positions";
import { matchup, teamNickname } from "./teams";
import { availabilityBadge } from "./projections";
import type { AvailabilityStatus, InjuredPlayer, ProjectionRow, Reason, ReasonSkipped, RoleInputs } from "./types";

/**
 * What the week did to a player's points, in figures and in words, read by every page that shows them:
 * Rankings, his own page and Injuries. Nothing here scores anything: every part is the API's,
 * which sends what he usually scores, each reason, and what rounding left, so that they add up to his
 * points. Pure: tests/week-changes.test.ts.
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

/** What his role and his own play are called, wherever they are shown. */
const USED = "How he’s being used";
const PLAYING = "How well he’s playing";

const inside = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** Everything the week can move, inside a sentence. Every page that lists it reads this. */
export const COUNTED = `the betting line, the weather, injuries, ${inside(USED)} and ${inside(PLAYING)}`;
const first = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** The same to start one with. */
export const COUNTED_FIRST = first(COUNTED);

const SKIPPED: Record<ReasonSkipped, string> = {
  NO_LINE: "No betting line is out yet",
  NO_FORECAST: "There is no forecast for this game",
  ROOF_UNKNOWN: "Nobody has said if the roof will be open",
  LAST_GAME_UNKNOWN: "We don’t know if he missed the last game hurt",
  INJURIES_UNKNOWN: "This week’s injuries aren’t in yet",
  GAMES_UNKNOWN: "We don’t have the numbers for all of his games yet",
};

// ---- Rankings: one row a player ------------------------------------------------------------------

/** One of the reasons columns: points and what they are made of, a reason there are none, or null for no effect. */
export type ChangeCell = { points: number; why: string } | { skipped: string } | null;

export interface Changes {
  line: ChangeCell;
  weather: ChangeCell;
  /** A first game back, and a teammate who is out. */
  injuries: ChangeCell;
  /** How he is being used. */
  usage: ChangeCell;
  /** How well he is playing. */
  play: ChangeCell;
}

function cell(row: ProjectionRow, reasons: readonly Reason[]): ChangeCell {
  const worked = reasons.filter((r) => r.points !== null);
  if (worked.length > 0) {
    const points = worked.reduce((sum, r) => sum + r.points!, 0);
    return { points, why: worked.map((r) => reasonRow(row, r).reason).filter(Boolean).join(". ") };
  }
  const skipped = reasons.find((r) => r.skipped !== null)?.skipped;
  return skipped ? { skipped: SKIPPED[skipped] } : null;
}

export function changesOf(row: ProjectionRow): Changes {
  const of = (...signals: Reason["signal"][]) => cell(row, (row.reasons ?? []).filter((r) => signals.includes(r.signal)));
  return { line: of("LINE"), weather: of("WEATHER"), injuries: of("BACK", "TEAMMATE"), usage: of("ROLE"), play: of("EPA") };
}

/** What each reason column is called, where there is room for a word and not for a sentence. */
export const REASON_LABELS: Record<keyof Changes, string> = {
  line: "Betting line",
  weather: "Weather",
  injuries: "Injuries",
  usage: "Usage",
  play: "Play",
};

/** The one that moved him most, either way, by the figure that is printed. Null when nothing prints. */
export function biggestReason(row: ProjectionRow): { label: string; points: number; why: string } | null {
  const changes = changesOf(row);
  let most: { label: string; points: number; why: string } | null = null;
  for (const key of Object.keys(REASON_LABELS) as (keyof Changes)[]) {
    const change = changes[key];
    if (change === null || "skipped" in change || printed(change.points) === 0) continue;
    if (most === null || Math.abs(printed(change.points)) > Math.abs(printed(most.points))) {
      most = { label: REASON_LABELS[key], ...change };
    }
  }
  return most;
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

/** The same for the mark beside his name, which has room for less: "65%", with the whole of it for a pointer. */
export function statusMark(row: ProjectionRow, hurt: InjuredPlayer | undefined): { short: string; words: string } | null {
  const words = rowStatus(row, hurt);
  // Once his game has begun the column beside him says so, and his chances of playing in it are old news.
  if (words === null || row.locked) return null;
  return { short: words.replace(" to play", "").replace(", no odds yet", ""), words: words.replace("to play", "chance he plays") };
}

/** The row in words, for someone who cannot see its columns. */
export function weekWords(row: ProjectionRow, place: number, status: string | null): string {
  const { line, weather, injuries, usage, play } = changesOf(row);
  const part = (name: string, value: ChangeCell) =>
    value === null
      ? []
      : "skipped" in value
        ? [`${name} not counted: ${inside(value.skipped)}`]
        : [`${name} ${signed(value.points)}`];
  return [
    `${place}, ${row.name}, ${row.position}, ${teamNickname(row.team)} ${matchup(row.opponent, row.home)}`,
    // A game that has begun is in `status`.
    ...(row.locked ? [] : [row.kickoff === null ? "kickoff time to be decided" : `kicks off ${easternTime(row.kickoff)}`]),
    ...(status ? [row.outOnSleeper ? `${status}, not official yet` : status] : []),
    `${formatPoints(row.points)} points, usually ${formatPoints(usualOf(row))}`,
    ...part("betting line", line),
    ...part("weather", weather),
    ...part("injuries", injuries),
    ...part(inside(USED), usage),
    ...part(inside(PLAYING), play),
  ].join(". ");
}

/**
 * What moved him in one line, for a page with no room for the reasons: "Betting line −1.0, how he’s being used
 * +2.6 (snap share up)". Every change that prints as more than 0.0 is in it. "Nothing new" when there is none,
 * and what we are waiting for when that could still change.
 *
 * @param addsUp his usual and his points are beside it, so it names the tenth that rounding left as well
 */
export function movedBy(row: ProjectionRow, addsUp = false): string {
  const reasons = row.reasons ?? [];
  const moved = reasons
    .filter((r) => r.points !== null && printed(r.points) !== 0)
    .map((r) => {
      const { label, brief } = reasonRow(row, r);
      return `${inside(label)} ${signed(r.points!)}${brief ? ` (${brief})` : ""}`;
    });
  const left = addsUp ? roundingLeft(row) : 0;
  if (left !== 0) moved.push(`rounding ${signed(left)}`);
  if (moved.length > 0) return first(moved.join(", "));
  const waiting = reasons.find((r) => r.skipped !== null)?.skipped;
  return waiting ? SKIPPED[waiting] : "Nothing new";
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

/** The average player his position and his usual points are measured against. */
const average = (row: ProjectionRow) => `the average ${positionName(row.position)} who scores like him`;

/** A second cause is named from this share up: three snaps in a hundred, or 3% of his points. */
const WORTH_NAMING = 0.03;

/**
 * What about his role moved him: at most two of the three things it is made of, the biggest first, and only ones
 * that point the way his points went. The API doesn't say what each was worth. By size, the first is the one that
 * did most for nine players in ten, and the two always include it (all 278 of Week 16, 2026).
 */
function roleWords(row: ProjectionRow, points: number, inputs: RoleInputs): { reason: string; brief: string | null } {
  const { snapShare, typicalSnapShare, snapChange, chancesRatio } = inputs;
  const causes: { by: number; words: string; brief: string }[] = [];
  const percent = (by: number) => Math.round(100 * Math.abs(by));
  if (snapShare !== null && typicalSnapShare !== null) {
    const by = snapShare - typicalSnapShare;
    causes.push({
      by,
      words: `On the field for ${percent(snapShare)}% of the snaps lately, ${by > 0 ? "more" : "less"} than ${average(row)}`,
      brief: `snap share ${by > 0 ? "high" : "low"} for his points`,
    });
  }
  if (snapChange !== null) {
    const change = percent(snapChange);
    causes.push({
      by: snapChange,
      words: `His snap share is ${snapChange > 0 ? "up" : "down"} ${change} percentage ${change === 1 ? "point" : "points"} in his last two games`,
      brief: `snap share ${snapChange > 0 ? "up" : "down"}`,
    });
  }
  if (chancesRatio !== null) {
    const by = chancesRatio - 1;
    causes.push({
      by,
      words: `The average ${positionName(row.position)} would score ${percent(by)}% ${by > 0 ? "more" : "less"} with his chances`,
      brief: `chances ${by > 0 ? "high" : "low"} for his points`,
    });
  }
  const [first, second] = causes
    .filter(({ by }) => (points > 0 ? by > 0 : by < 0) && percent(by) > 0)
    .sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
  if (!first) return { reason: "From his snaps and his chances lately", brief: null };
  return {
    reason: second && Math.abs(second.by) >= WORTH_NAMING ? `${first.words}. ${second.words}` : first.words,
    brief: first.brief,
  };
}

/** What a play of his is worth to his own team, in real points on the scoreboard. */
function playWords(row: ProjectionRow, { perPlay, typical }: { perPlay: number; typical: number }): string {
  const points = Math.abs(perPlay).toFixed(2);
  const does =
    points === "0.00" ? "His plays come out even for his team"
    : perPlay > 0 ? `He’s adding ${points} points a play to his team’s score`
    : `He’s costing his team ${points} points a play`;
  return `${does}, ${perPlay > typical ? "better" : "worse"} than ${average(row)}`;
}

/** `brief` is the cause in a few words, for `movedBy`, where the label doesn't say it. */
function reasonRow(row: ProjectionRow, reason: Reason): Pick<WhyRow, "label" | "reason"> & { brief?: string | null } {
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
    case "ROLE": {
      if (!reason.inputs || reason.points === null) return { label: USED, reason: why ?? "" };
      return { label: USED, ...roleWords(row, reason.points, reason.inputs) };
    }
    case "EPA":
      return { label: PLAYING, reason: why ?? (reason.inputs ? playWords(row, reason.inputs) : "") };
    default: {
      const unhandled: never = reason;
      return unhandled;
    }
  }
}

/** What is left between his points and the figures printed for his usual and each reason. */
function roundingLeft(row: ProjectionRow): number {
  const parts = (row.reasons ?? []).reduce((sum, r) => sum + printed(r.points ?? 0), printed(usualOf(row)));
  return printed(printed(row.points) - parts);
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
  (row.reasons ?? []).forEach((reason, i) => {
    const { label, reason: because } = reasonRow(row, reason);
    const words = { label, reason: because };
    const key = `${reason.signal}-${i}`;
    if (reason.points === null) {
      rows.push({ key, ...words, figure: "–", from: null, to: null, kind: "none" });
      return;
    }
    const to = at + reason.points;
    rows.push({ key, ...words, figure: signed(reason.points), from: at, to, kind: reason.points >= 0 ? "gained" : "lost" });
    at = to;
  });
  const left = roundingLeft(row);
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
