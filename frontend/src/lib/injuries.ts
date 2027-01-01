import { CHANCE_BANDS } from "./bands";
import { formatPoints } from "./board";
import { kickoffDay, kickoffLabel } from "./kickoff";
import { matchup, teamNickname } from "./teams";
import type { InjuredPlayer, League, LeagueSummary, PracticeReading, ProjectionRow } from "./types";

/**
 * What the Injuries page says about a hurt player, and who it lists. Pure, so tests/injuries.test.ts
 * can pin every wording: the page has four ways to have no number, and each has to say which it is.
 */

// ---- The address ---------------------------------------------------------------------------------

/** Everyone, the member's own matchup, or the backups worth picking up. */
export type Show = "everyone" | "matchup" | "backups";

export interface InjuriesState {
  show: Show;
  /** The open player. "none" is one the member closed; null is nobody chosen yet, so the first. */
  player: number | "none" | null;
  /** Which league "my" means, for a member with more than one. */
  league: number | null;
}

const id = (raw: string | null) => (raw !== null && /^[1-9][0-9]{0,14}$/.test(raw) ? Number(raw) : null);

/** Read off the URL, which anyone can type: what it does not know falls back to its default. */
export function parseInjuriesParams(params: URLSearchParams): InjuriesState {
  const show = params.get("show");
  const player = params.get("player");
  return {
    show: show === "matchup" || show === "backups" ? show : "everyone",
    player: player === "none" ? "none" : id(player),
    league: id(params.get("league")),
  };
}

/** The query for a state, its defaults left out. */
export function injuriesSearch({ show, player, league }: InjuriesState): string {
  const out = new URLSearchParams();
  if (show !== "everyone") out.set("show", show);
  if (player !== null) out.set("player", String(player));
  if (league !== null) out.set("league", String(league));
  const text = out.toString();
  return text ? `?${text}` : "";
}

// ---- One player ----------------------------------------------------------------------------------

/** Ruled out of the game: Out, or on a reserve list. Doubtful is not out: 1 in 100 plays. */
export function isOut(p: InjuredPlayer): boolean {
  return p.status === "RESERVE" || p.status === "OUT";
}

/** "Quad" for "Quadriceps", "Knee" for "Knee - MCL", "Day off" for a rest day. Null when no source says. */
export function injuryWord(injury: string | null): string | null {
  if (injury === null || !injury.trim()) return null;
  const [part, detail] = injury.split(" - ", 2);
  if (/^not injury related$/i.test(part.trim())) {
    if (!detail || /rest/i.test(detail)) return detail ? "Day off" : "Not an injury";
    return /personal/i.test(detail) ? "Personal" : "Not an injury";
  }
  // A report that gives the side writes "right Shoulder".
  const said = part.trim().replace(/^(left|right) (.)/i, (_, side: string, first: string) => `${side[0].toUpperCase()}${side.slice(1).toLowerCase()} ${first.toLowerCase()}`);
  return /^quadriceps?$/i.test(said) ? "Quad" : said;
}

/** Words that are not a part of the body, so nobody has "an illness injury". */
const WHOLE = new Set(["Illness", "Concussion", "Personal", "Day off", "Not an injury"]);

/** "Knee injury", "Concussion": what opens the line under his name. */
export function injuryTitle(injury: string | null): string {
  const word = injuryWord(injury);
  if (word === null) return "Injury not given";
  if (word === "Personal") return "Personal reasons";
  if (word === "Day off") return "Day off, not hurt";
  return WHOLE.has(word) ? word : `${word} injury`;
}

/** "with a knee injury", "with an illness"; nothing for someone who is not hurt. */
function withInjury(injury: string | null): string {
  const word = injuryWord(injury);
  if (word === null || word === "Not an injury" || word === "Day off") return "";
  if (word === "Personal") return " for personal reasons";
  const lower = word === "Achilles" ? word : word === "Ribs" ? "rib" : word.toLowerCase();
  return ` with ${/^[aeio]/i.test(lower) ? "an" : "a"} ${WHOLE.has(word) ? lower : `${lower} injury`}`;
}

/** The practice his odds stand on: the last one a report named. */
export function lastPractice(p: Pick<InjuredPlayer, "practice">): PracticeReading | null {
  return p.practice.findLast((day) => day.practice !== null) ?? null;
}

/** What is under "Out". */
export const OUT_WORDS = { RESERVE: "on injured reserve", OUT: "his team has ruled him out" } as const;

export type Odds =
  /** Whole percent, and what it is a chance of. */
  | { kind: "chance"; percent: number; words: string }
  | { kind: "out"; words: string }
  | { kind: "early"; words: string }
  | { kind: "none"; words: string };

/**
 * His odds, or which kind of nothing we have instead. "As it stands" is for odds that rest on a
 * practice: his team has still to give him a game status, and it will move them.
 */
export function oddsOf(p: InjuredPlayer): Odds {
  // First, because a man who scores too little for odds can still be out.
  if (p.status === "RESERVE" || p.status === "OUT") return { kind: "out", words: OUT_WORDS[p.status] };
  if (p.reason === "LOW_USUAL") {
    return { kind: "none", words: p.note ?? "He usually scores too little for us to give odds." };
  }
  if (p.odds === null) {
    return { kind: "early", words: "Too early to say. No practice has been reported for him yet this week." };
  }
  const percent = Math.round(p.odds * 100);
  if (p.lockedAt !== null) return { kind: "chance", percent, words: "chance he had at kickoff" };
  const words: Partial<Record<InjuredPlayer["reason"], string>> = {
    PRACTICE: "chance he plays, as it stands",
    NO_PRACTICE: "chance he plays, as it stands",
    QUESTIONABLE: "chance he plays, listed as questionable",
    DOUBTFUL: "chance he plays, listed as doubtful",
    CLEARED: "chance he plays, cleared by his team",
  };
  return { kind: "chance", percent, words: words[p.reason] ?? "chance he plays" };
}

/** What stands over a day's odds: midweek ones can still move, and the list says so. */
export function oddsLabel(players: readonly InjuredPlayer[]): string {
  if (players.every((p) => p.lockedAt !== null)) return "Chance he had at kickoff";
  return players.some((p) => p.reason === "PRACTICE" && p.odds !== null)
    ? "Chance he plays, as it stands"
    : "Chance he plays";
}

const count = (n: number) => n.toLocaleString("en-US");

/** How many players like him the three chances are counted from: "95 cases like his". Null when there are none. */
export function forkCases({ afterPractice, reason }: InjuredPlayer): string | null {
  if (afterPractice === null) return null;
  const { full, limited, none } = afterPractice;
  return `${count(full.cases + limited.cases + none.cases)} ${reason === "QUESTIONABLE" ? "other questionable players" : "cases like his"}`;
}

/** The line over the three chances. */
export function forkLine(p: InjuredPlayer): string | null {
  const cases = forkCases(p);
  return cases && `Chance he plays after each kind of last practice, from ${cases}:`;
}

/**
 * What to do about him, off his odds and nothing else. Null when there is no question left, or no number to answer
 * it with.
 */
export function planFor(p: InjuredPlayer): string | null {
  const odds = oddsOf(p);
  if (p.lockedAt !== null || odds.kind !== "chance") return null;
  const { percent } = odds;
  if (percent >= CHANCE_BANDS[0]) return "Start him as normal. Nearly every player like him plays.";
  if (percent >= CHANCE_BANDS[1]) {
    return `Plan to start him, but have a backup from a later game ready. About ${Math.round((100 - percent) / 10)} in 10 players like him sit.`;
  }
  return percent >= CHANCE_BANDS[2]
    ? "It could go either way. Have a real plan for your lineup without him."
    : "Expect him to miss this game.";
}

/** Where a chance comes from when there are no three to show. Null for one that is a rule, such as Out. */
export function statusLine(p: InjuredPlayer): string | null {
  if (p.cases === 0 || p.afterPractice !== null) return null;
  if (p.reason === "CLEARED") {
    return `He practiced and his team gave him no game status, from ${count(p.cases)} cases since 2015.`;
  }
  if (p.reason === "QUESTIONABLE") return `From ${count(p.cases)} other questionable players since 2015.`;
  return p.reason === "DOUBTFUL" ? `From ${count(p.cases)} other doubtful players since 2015.` : null;
}

// ---- The next man --------------------------------------------------------------------------------

/** To the tenth the page prints. */
const printed = (points: number) => Number(points.toFixed(1));

/** Points the next man gains if the starter sits; null when nobody can say. */
export function gainOf(p: InjuredPlayer): number | null {
  const next = p.nextMan;
  if (next === null || next.usual === null || next.ifHeSits === null) return null;
  // Off the printed figures, so the gain is always the difference between the two numbers beside it.
  return printed(printed(next.ifHeSits) - printed(next.usual));
}

/** More than half a point is worth a mention. Less is "either way". */
export const REAL_GAIN = 0.5;

/** Under one point a game the API puts no number on a quarterback or a back, and it is not worth showing. */
const LEAST_USUAL = 1;

export type NextMan =
  /** The depth chart does not say. */
  | { kind: "nobody" }
  /** A name without a number, and why. */
  | { kind: "named"; name: string; line: string; why: string }
  /** `line` is "5.6 to 9.2"; `whenHeSits` is false for one the starter does not change, or who has it now. */
  | {
      kind: "number"; name: string; line: string; whenHeSits: boolean; hurt: boolean;
      points: string; from: string; gain: string | null;
    };

export function nextManOf(p: InjuredPlayer): NextMan {
  const next = p.nextMan;
  if (next === null) return { kind: "nobody" };
  const { name, position } = next.player;
  const hurt = next.hurt ? ", also hurt" : "";
  const gain = gainOf(p);
  if (gain === null || next.usual === null || next.ifHeSits === null) {
    const catcher = position === "WR" ? "receiver" : position === "TE" ? "tight end" : null;
    // Two cases where his usual points are all we say (docs/perf/injury-odds.md): behind a receiver or a
    // tight end they came closer than our guess in 2026, and behind a man who is on reserve and has no
    // practice on the report our guess was never tested. Anyone else has barely played.
    const why = catcher ? `For a backup ${catcher} we can’t do better than that.`
      : p.reason === "RESERVE" && lastPractice(p) === null
        ? "We haven’t tested a guess for a starter who is on injured reserve and not on the injury report."
        : null;
    if (why === null || next.usual === null || (!catcher && next.usual < LEAST_USUAL)) {
      return { kind: "named", name, line: `no number yet${hurt}`, why: "He has played too little for us to put a number on it." };
    }
    const usually = `usually ${formatPoints(next.usual)}`;
    return { kind: "named", name, line: `${usually}${hurt}`, why: `U${usually.slice(1)}. ${why}` };
  }
  const usual = formatPoints(next.usual);
  const real = gain > REAL_GAIN;
  return {
    kind: "number",
    name,
    line: real ? `${usual} to ${formatPoints(next.ifHeSits)}` : `${usual} either way`,
    whenHeSits: real && !isOut(p),
    hurt: next.hurt,
    points: formatPoints(next.ifHeSits),
    from: gain === 0 ? "either way" : `from ${usual}`,
    gain: real ? `+${formatPoints(gain)}` : null,
  };
}

/** "Rostered in 53% of leagues": null when Sleeper does not list him, which is not 0. */
export function rosteredLine(pct: number | null): string | null {
  return pct === null ? null : `rostered in ${pct > 0 && pct < 1 ? "under 1" : Math.round(pct)}% of leagues`;
}

// ---- Days and reports ----------------------------------------------------------------------------

const utcDay = (weekday: "short" | "long") => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday });
const SHORT = utcDay("short");
const LONG = utcDay("long");
const DATE = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/** The days we read his report, oldest first, as the lamps draw them. */
export function practiceDays(p: Pick<InjuredPlayer, "practice">) {
  return p.practice
    .filter((day) => day.practice !== null)
    .map((day) => ({
      day: SHORT.format(new Date(day.seenOn)),
      practice: ({ FULL: "full", LIMITED: "limited", NONE: "none" } as const)[day.practice!],
    }));
}

/** One day's reports, as the list's columns are named: "Thu". */
export interface ReportDay {
  /** "2026-12-24". */
  on: string;
  day: string;
}

/**
 * The last days we read a report that named a practice, over everybody whose game is still to come, oldest first: the
 * columns of the list. A player on a Thursday can have other days than one on a Sunday; the panel has all of his.
 */
export function reportDays(players: readonly InjuredPlayer[], most = 3): ReportDay[] {
  const days = new Set(players.flatMap((p) => (p.lockedAt === null ? p.practice.filter((d) => d.practice !== null).map((d) => d.seenOn) : [])));
  return [...days].sort().slice(-most).map((on) => ({ on, day: SHORT.format(new Date(on)) }));
}

/** How he practiced by one day's report; null when it didn't name him. */
export function practiceOn(p: Pick<InjuredPlayer, "practice">, on: string) {
  const practice = p.practice.find((d) => d.seenOn === on)?.practice;
  return practice ? ({ FULL: "full", LIMITED: "limited", NONE: "none" } as const)[practice] : null;
}

/** Our own line about the newest report. The link beside it goes to the report itself. */
export function reportNote(p: InjuredPlayer): string {
  const day = lastPractice(p);
  const injury = day?.injury ?? p.injury;
  const hurt = withInjury(injury);
  if (p.status === "RESERVE") return `On injured reserve${hurt}.`;
  if (p.status === "OUT") return `Ruled out${hurt}.`;
  if (p.status === "DOUBTFUL") return `Listed as doubtful${hurt}.`;
  if (p.status === "QUESTIONABLE") return `Listed as questionable${hurt}.`;
  if (day === null) return `Listed${hurt || " on the report"}. No practice reported yet.`;
  if (injuryWord(injury) === "Day off") {
    return day.practice === "NONE" ? "Rested instead of practicing. He isn’t hurt." : "Given a lighter day to rest. He isn’t hurt.";
  }
  const practiced = { FULL: "Practiced in full", LIMITED: "Limited in practice", NONE: "Didn’t practice" }[day.practice!];
  return p.status === "CLEARED" ? `${practiced}${hurt}. No game status.` : `${practiced}${hurt}.`;
}

/** "Thu, Dec 24": the day we read that report, Eastern. */
export function reportDay(p: InjuredPlayer): string {
  const day = isOut(p) || p.status === "DOUBTFUL" || p.status === "QUESTIONABLE" ? null : lastPractice(p);
  if (day) return `${SHORT.format(new Date(day.seenOn))}, ${DATE.format(new Date(day.seenOn))}`;
  const eastern = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
  return eastern.format(new Date(p.updatedAt));
}

/** "Thursday evening, December 24", Eastern: when the odds were last worked out. */
export function updatedWords(iso: string): string {
  const at = new Date(iso);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...options }).format(at);
  const hour = Number(part({ hour: "numeric", hourCycle: "h23" }));
  const time = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  return `${part({ weekday: "long" })} ${time}, ${part({ month: "long", day: "numeric" })}`;
}

/** "Eagles vs Texans" and "Thu 8:15 PM": two, so a line can break between them and not inside a time. */
export function gameOf(p: InjuredPlayer): { teams: string; at: string } {
  return { teams: `${teamNickname(p.player.team)} ${matchup(p.opponent, p.home)}`, at: kickoffLabel(p.kickoff) };
}

/** The whole row as a sentence, for someone who cannot see its columns. */
export function rowWords(p: InjuredPlayer): string {
  const odds = oddsOf(p);
  const next = nextManOf(p);
  const practice = practiceDays(p);
  return [
    `${p.player.name}, ${p.player.position}, ${teamNickname(p.player.team)}`,
    injuryTitle(p.injury),
    ...practice.map(({ practice: how }, i) => `${LONG.format(new Date(p.practice.filter((d) => d.practice !== null)[i].seenOn))}’s report: ${{ full: "full practice", limited: "limited practice", none: "no practice" }[how]}`),
    odds.kind === "chance" ? `${odds.percent}% ${odds.words}` : odds.kind === "out" ? `Out, ${odds.words}` : odds.words.replace(/\.$/, ""),
    ...(next.kind === "nobody"
      ? []
      : [`${isOut(p) ? "In his place" : "If he sits"}: ${next.name}, ${next.line}${next.kind === "number" && next.hurt ? ", also hurt" : ""}`]),
  ].join(". ") + ".";
}

/** "Knee, injured reserve" in the list of those already out; `short` says IR, for a phone. */
export function outWords(p: InjuredPlayer, short = false): string {
  const status = p.status === "RESERVE" ? (short ? "IR" : "injured reserve") : "out";
  const word = injuryWord(p.injury);
  return word === null ? status.replace(/^./, (c) => c.toUpperCase()) : `${word}, ${status}`;
}

// ---- The lists -----------------------------------------------------------------------------------

export interface DayGroup {
  title: string;
  players: InjuredPlayer[];
}

/** The likeliest to sit first, which is who the list is for. One with no number comes last: we can't say. */
export const byDoubt = (players: readonly InjuredPlayer[]) => [...players].sort((a, b) => (a.odds ?? 2) - (b.odds ?? 2));

/**
 * The backups by what adding each is worth today: the points he gains if the starter sits, times the chance that
 * happens. A chance nobody can give yet counts as one that he plays.
 */
export function byWorth(players: readonly InjuredPlayer[]): InjuredPlayer[] {
  // The hundredth keeps two who can't sit in the order of what they would gain.
  const worth = (p: InjuredPlayer) => (gainOf(p) ?? 0) * (1.01 - (isOut(p) ? 0 : (p.odds ?? 1)));
  return [...players].sort((a, b) => worth(b) - worth(a));
}

/**
 * The days in the order they are played, each with its players in the order given. A game whose day isn't known comes after
 * those, and one that has kicked off goes to the end: it is settled.
 */
export function groupByDay(players: readonly InjuredPlayer[]): DayGroup[] {
  const groups = new Map<string, InjuredPlayer[]>();
  const started: InjuredPlayer[] = [];
  for (const p of players) {
    if (p.lockedAt !== null) {
      started.push(p);
      continue;
    }
    const day = p.kickoff === null ? "Day to be decided" : kickoffDay(p.kickoff);
    groups.set(day, [...(groups.get(day) ?? []), p]);
  }
  // The players come most doubtful first, whichever day that is.
  const at = (day: InjuredPlayer[]) => Math.min(...day.map((p) => (p.kickoff === null ? Infinity : Date.parse(p.kickoff))));
  const out = [...groups].sort(([, a], [, b]) => at(a) - at(b)).map(([title, list]) => ({ title, players: list }));
  return started.length > 0 ? [...out, { title: "Already kicked off", players: started }] : out;
}

/** Everyone still in question, and those already out. */
export function splitOut(players: readonly InjuredPlayer[]) {
  return { listed: players.filter((p) => !isOut(p)), out: players.filter(isOut) };
}

/** The leagues "my matchup" can mean: this season's. */
export function leaguesOf(leagues: readonly LeagueSummary[], season: number, chosen: number | null) {
  const mine = leagues.filter((l) => l.season === season);
  return { mine, current: mine.find((l) => l.id === chosen) ?? mine[0] ?? null };
}

export interface Matchup {
  /** Null when the league does not say which team is the member's. */
  team: string | null;
  /** Null in a week without one: a bye, or a season that is over for them. */
  opponent: string | null;
  sideOf: (playerId: number) => "mine" | "theirs" | null;
}

export function matchupOf(league: League, week: number): Matchup {
  const mine = league.teams.find((t) => t.externalTeamId === league.myTeamExternalId) ?? null;
  const game = mine && league.schedule.find((w) => w.week === week);
  const theirs = game ? (league.teams.find((t) => t.externalTeamId === game.opponentExternalTeamId) ?? null) : null;
  const ids = (team: typeof mine) => new Set(team?.roster.map((spot) => spot.playerId).filter((n) => n !== null));
  const [ours, others] = [ids(mine), ids(theirs)];
  return {
    team: mine?.name ?? null,
    opponent: theirs?.name ?? game?.opponentName ?? null,
    sideOf: (playerId) => (ours.has(playerId) ? "mine" : others.has(playerId) ? "theirs" : null),
  };
}

/** Who in a league has a player: "You have him.", "Gridiron Gang has him.", "Free in Home League." */
export function whoHas(league: League, playerId: number): string {
  const team = league.teams.find((t) => t.roster.some((spot) => spot.playerId === playerId));
  if (!team) return `Free in ${league.name}.`;
  return team.externalTeamId === league.myTeamExternalId ? "You have him." : `${team.name} has him.`;
}

/**
 * For a player of the member's own who might sit: the best they have at his position who is still to play, by the
 * week's board, which is in order. Null for somebody else's player, one who isn't in doubt, or without the board.
 */
export function standIn(p: InjuredPlayer, league: League | null, board: readonly ProjectionRow[] | null): string | null {
  const roster = league?.teams.find((t) => t.externalTeamId === league.myTeamExternalId)?.roster;
  const has = (id: number) => roster?.some((spot) => spot.playerId === id) ?? false;
  if (!board || !has(p.player.id) || p.lockedAt !== null || (p.odds ?? 0) * 100 >= CHANCE_BANDS[0]) return null;
  const { position } = p.player;
  const best = board.find((r) => r.position === position && r.rank !== null && !r.locked && r.playerId !== p.player.id && has(r.playerId));
  return best ? `${best.name} is your best ${position} still to play.` : `You have no other ${position} still to play.`;
}

/** Without a league to ask, a backup on fewer than half of Sleeper's teams is probably there to add. */
const PROBABLY_FREE = 50;

/**
 * Players whose next man is free and gains more than half a point. Those already out are among them:
 * their backups are the surest to play.
 */
export function backupsToAdd(players: readonly InjuredPlayer[], league: League | null): InjuredPlayer[] {
  const taken = league && new Set(league.teams.flatMap((t) => t.roster.map((spot) => spot.playerId)));
  const free = players.filter((p) => {
    if (p.nextMan === null || p.lockedAt !== null || (gainOf(p) ?? 0) <= REAL_GAIN) return false;
    return taken ? !taken.has(p.nextMan.player.id) : (p.nextMan.rosteredPct ?? 0) < PROBABLY_FREE;
  });
  const shown = new Map<number, InjuredPlayer>();
  for (const p of free) {
    const other = shown.get(p.nextMan!.player.id);
    if (!other || mayStillPlay(p) > mayStillPlay(other)) shown.set(p.nextMan!.player.id, p);
  }
  return free.filter((p) => shown.get(p.nextMan!.player.id) === p);
}

/**
 * Which of two hurt men a backup is listed under. The one likelier to play, because the job is not open
 * until he sits as well; too early to say counts as likely. When both are out, the one on this week's
 * report, whose number it is (docs/perf/injury-odds.md).
 */
function mayStillPlay(p: InjuredPlayer): number {
  if (isOut(p)) return lastPractice(p) ? -1 : -2;
  return p.odds ?? 1;
}

/** Who is open: the one in the address if he is listed, else the first still to play. */
export function openPlayer(players: readonly InjuredPlayer[], chosen: InjuriesState["player"]): InjuredPlayer | null {
  if (chosen === "none") return null;
  return players.find((p) => p.player.id === chosen) ?? players.find((p) => p.lockedAt === null) ?? players[0] ?? null;
}
