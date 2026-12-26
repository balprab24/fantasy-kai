import { formatPoints } from "./board";
import { LOUD_RAIN, LOUD_WIND } from "./games";
import { REAL_GAIN, oddsOf } from "./injuries";
import { kickoffLabel } from "./kickoff";
import { matchup, teamNickname } from "./teams";
import { printed, signed } from "./weekChanges";
import type {
  DefensePick, Game, InjuredPlayer, KickerPick, StreamerPick, StreamerReason, StreamerWeek,
} from "./types";

/**
 * What the Kickers and defenses page lists and says. Pure, so tests/streamers.test.ts can pin every word.
 *
 * Two limits on the words, from docs/perf/streamers.md: the lead over drafted defenses from 2018 to 2025 is
 * never given without 2026, when they trailed, and kickers are called close to a coin flip.
 */

export type Pick = DefensePick | KickerPick;

export const isKicker = (pick: Pick): pick is KickerPick => "playerId" in pick;

/** "Saints", "Charlie Smyth". */
export const pickName = (pick: Pick) => (isKicker(pick) ? pick.name : teamNickname(pick.team));

/** Which row is which, across both lists. */
export const pickKey = (pick: Pick) => (isKicker(pick) ? `k${pick.playerId}` : `d${pick.team}`);

// ---- The address ---------------------------------------------------------------------------------

/** The ones the member can add, or all of them. */
export type Show = "free" | "everyone";

export interface StreamersState {
  show: Show;
  /** Which league "free" is about, for a member with more than one. */
  league: number | null;
}

export function parseStreamersParams(params: URLSearchParams): StreamersState {
  const league = params.get("league") ?? "";
  return { show: params.get("show") === "everyone" ? "everyone" : "free", league: /^[1-9]\d{0,14}$/.test(league) ? Number(league) : null };
}

/** The query for a state, its defaults left out. */
export function streamersSearch({ show, league }: StreamersState): string {
  const params = new URLSearchParams();
  if (show !== "free") params.set("show", show);
  if (league !== null) params.set("league", String(league));
  return params.size ? `?${params}` : "";
}

// ---- Who is listed -------------------------------------------------------------------------------

/** His game has begun, so nobody can add him or drop him for it. */
export const started = ({ game }: StreamerPick, now: number) => game.kickoff !== null && Date.parse(game.kickoff) <= now;

/** How many rows a list opens with. */
export const FIRST_ROWS = 10;

/**
 * The list, best first. "Free" is who the member could add now, and their own beside them.
 */
export function listed<T extends StreamerPick>(picks: readonly T[], show: Show, now: number): T[] {
  return picks.filter((p) => show === "everyone" || p.owner?.mine || (p.owner === null && !started(p, now)));
}

/** The first ten, which always have the member's own, however many and however far down. */
export function firstRows<T extends StreamerPick>(list: readonly T[]): T[] {
  const others = list.filter((p) => !p.owner?.mine).slice(0, Math.max(0, FIRST_ROWS - list.filter((p) => p.owner?.mine).length));
  return list.filter((p) => p.owner?.mine || others.includes(p));
}

/** Under the bar: whose he is, or how many of Sleeper's leagues have him. Null when there is nothing to say. */
export function tagOf(pick: Pick, inLeague: boolean, now: number): string | null {
  const gone = started(pick, now);
  if (pick.owner?.mine) return gone ? "Yours, kicked off" : "Yours";
  if (gone) return "Kicked off";
  if (pick.owner) return "Taken";
  if (isKicker(pick) && pick.rosteredPct !== null) {
    const pct = pick.rosteredPct;
    return `${pct > 0 && pct < 1 ? "Under 1" : Math.round(pct)}% rostered`;
  }
  return inLeague ? "Free" : null;
}

/** The points that fill a bar, unless somebody is due more. */
export const FULL_PICK = 12;

/** "vs Cardinals, Sun 1:00 PM". */
export const gameLine = ({ game }: StreamerPick) => `${matchup(game.opponent, game.home)}, ${kickoffLabel(game.kickoff)}`;

/** "indoors", "20 mph wind", "rain", "outdoors": what a kicker kicks in. Quiet weather is just outdoors. */
export function kickingIn(kicker: KickerPick, game: Game | undefined): string {
  if (kicker.indoors) return "indoors";
  if (kicker.wind !== null && kicker.wind >= LOUD_WIND) return `${Math.round(kicker.wind)} mph wind`;
  return (game?.forecast?.rainChance ?? 0) >= LOUD_RAIN ? "rain" : "outdoors";
}

const whole = (points: number) => String(Math.round(points));

/** "Saints should score 25, indoors". */
export function kickerLine(kicker: KickerPick, game: Game | undefined): string {
  const team = teamNickname(kicker.team);
  const place = kickingIn(kicker, game);
  return kicker.teamPoints === null ? `${team}, no line yet, ${place}` : `${team} should score ${whole(kicker.teamPoints)}, ${place}`;
}

/** The same on a phone: "Saints, 25 points". */
export function kickerShort(kicker: KickerPick): string {
  return kicker.teamPoints === null ? `${teamNickname(kicker.team)}, no line yet` : `${teamNickname(kicker.team)}, ${whole(kicker.teamPoints)} points`;
}

/** The three figures in a defense's row. */
export const defenseFigures = (d: DefensePick) => ({
  points: d.opponentPoints === null ? "–" : whole(d.opponentPoints),
  sacks: d.sacksGivenUp.toFixed(1),
  picks: d.interceptionsThrown.toFixed(1),
});

/** A row as a sentence, for someone who cannot see its columns. */
export function pickWords(pick: Pick, game: Game | undefined, inLeague: boolean, now: number): string {
  const tag = tagOf(pick, inLeague, now);
  const about = isKicker(pick)
    ? kickerLine(pick, game)
    : `${pick.opponentPoints === null ? "No betting line yet" : `The ${teamNickname(pick.game.opponent)} should score ${whole(pick.opponentPoints)}`}, and they allow ${defenseFigures(pick).sacks} sacks and ${defenseFigures(pick).picks} picks a game`;
  return [`${pickName(pick)}, ${formatPoints(pick.points)} points`, gameLine(pick), about, ...(tag ? [tag] : [])].join(". ") + ".";
}

// ---- The answer ----------------------------------------------------------------------------------

export interface Answer<T> {
  /** Who the sentence is about, and whose reasons the page opens on. Null with nobody to name. */
  pick: T | null;
  /**
   * `add` one who is free, `keep` the member's own, `set` when theirs has kicked off, `top` when there is
   * no league, or no team of theirs, to advise: only who should score the most.
   */
  kind: "add" | "keep" | "set" | "top" | "none";
}

/**
 * One side's answer. A free defense has to be worth more than half a point over theirs to be worth a
 * move. A kicker is close to a coin flip, so theirs is kept whenever he is playing.
 *
 * @param advise false when there is nobody to advise: no league, a team we can't tell, or a league
 *               that doesn't score this side
 */
export function answerFor<T extends StreamerPick>(picks: readonly T[], advise: boolean, coinFlip: boolean, now: number): Answer<T> {
  const ahead = picks.filter((p) => !started(p, now));
  if (!advise) return ahead.length ? { pick: ahead[0], kind: "top" } : { pick: null, kind: "none" };
  const free = ahead.find((p) => p.owner === null) ?? null;
  const own = picks.filter((p) => p.owner?.mine);
  const locked = own.find((p) => started(p, now));
  if (locked) return { pick: locked, kind: "set" };
  const mine = own[0] ?? null;
  if (mine && (coinFlip || !free || printed(printed(free.points) - printed(mine.points)) <= REAL_GAIN)) return { pick: mine, kind: "keep" };
  return free ? { pick: free, kind: "add" } : { pick: null, kind: "none" };
}

export interface Answers {
  defense: Answer<DefensePick>;
  kicker: Answer<KickerPick>;
  /** Whether any game is still to be played. */
  ahead: boolean;
}

export function answersFor(data: StreamerWeek, myTeam: string | null, now: number): Answers {
  const known = data.league !== null && myTeam !== null;
  return {
    defense: answerFor(data.defenses, known && data.league!.ownDefenseScoring, false, now),
    kicker: answerFor(data.kickers, known && data.league!.ownKickerScoring, true, now),
    ahead: [...data.defenses, ...data.kickers].some((p) => !started(p, now)),
  };
}

/** "Pick up the Saints. Keep your kicker." */
export function streamersHeadline({ defense, kicker, ahead }: Answers): string {
  const [d, k] = [defense.pick && `the ${pickName(defense.pick)}`, kicker.pick && pickName(kicker.pick)];
  if (defense.kind === "add" && kicker.kind === "add") return `Pick up ${d} and ${k}.`;
  if (defense.kind === "set" && kicker.kind === "set") return "Your kicker and defense are set.";
  if (defense.kind === "keep" && kicker.kind === "keep") return "Keep your defense and your kicker.";
  const sentence = { add: "", keep: "Keep your", set: "Your" };
  const say = (kind: Answer<unknown>["kind"], name: string | null, what: string) =>
    kind === "add" ? [`Pick up ${name}.`]
    : kind === "keep" ? [`${sentence.keep} ${what}.`]
    : kind === "set" ? [`${sentence.set} ${what} is set.`]
    : [];
  const said = [...say(defense.kind, d, "defense"), ...say(kicker.kind, k, "kicker")];
  if (said.length > 0) return said.join(" ");
  if (d) return `${d[0].toUpperCase()}${d.slice(1)} should top the defenses.`;
  return ahead ? "Nobody left to pick up." : "Every game has kicked off.";
}

// ---- Why ------------------------------------------------------------------------------------------

export interface PickReason {
  key: string;
  label: string;
  /** "7.1", "+3.2", "−0.4". */
  figure: string;
  /** Where its piece of the bar starts and ends, in points. */
  from: number;
  to: number;
  kind: "average" | "gained" | "lost" | "rounding";
}

const atHome = (pick: StreamerPick, rest: string) => (pick.game.home ? `At home, and ${rest}` : rest[0].toUpperCase() + rest.slice(1));

const lineReason = (pick: StreamerPick, team: string, points: number | null) =>
  atHome(pick, points === null ? "no betting line yet" : `the ${teamNickname(team)} should score ${whole(points)}`);

/** What the API counted as weather: the roof, and outdoors the wind, and for a defense cold and rain too. */
function weatherReason(pick: Pick, game: Game | undefined): string {
  if (pick.indoors) return game?.roof === "RETRACTABLE" ? "The roof can open. We count it as closed" : "Played indoors";
  if (pick.indoors === null) return "The weather: not known yet";
  const temp = isKicker(pick) ? null : pick.temp;
  const rain = isKicker(pick) ? null : pick.rainChance;
  const parts = [
    temp === null ? null : `${Math.round(temp)}°`,
    pick.wind === null ? null : `${Math.round(pick.wind)} mph wind`,
    rain === null ? null : `${Math.round(rain)}% chance of rain`,
  ].filter(Boolean);
  return parts.length ? `Outdoors: ${parts.join(", ")}` : "Outdoors, and no forecast";
}

/** @param named whether a reason above has said who the opponent is, so that "they" is them */
function reasonWords(pick: Pick, reason: StreamerReason, game: Game | undefined, named: boolean): string {
  if (isKicker(pick)) {
    if (reason === "LINE") return lineReason(pick, pick.team, pick.teamPoints);
    if (reason === "WEATHER") return weatherReason(pick, game);
    return "How he has kicked lately";
  }
  const opponent = teamNickname(pick.game.opponent);
  switch (reason) {
    case "LINE":
      return lineReason(pick, pick.game.opponent, pick.opponentPoints);
    case "OPPONENT":
      return `${named ? "They" : `The ${opponent}`} allow ${defenseFigures(pick).sacks} sacks and ${defenseFigures(pick).picks} picks a game`;
    case "PRESSURE":
      return pick.pressureAllowed === null
        ? `How often ${named ? "their" : `the ${opponent}’`} quarterback is hit: not known yet`
        : `${named ? "Their" : `The ${opponent}’`} quarterback is hit or sacked on ${Math.round(100 * pick.pressureAllowed)}% of passes`;
    case "PACE":
      return "How fast both teams play";
    case "WEATHER":
      return weatherReason(pick, game);
    case "STARTERS_OUT": {
      const out = pick.startersOut;
      if (out === null) return "Who is out: not known yet";
      return out === 0 ? "No starter of its own is out" : `${out} of its own starters ${out === 1 ? "is" : "are"} out`;
    }
    case "FORM":
      return `How good the ${teamNickname(pick.team)} have been`;
  }
}

/**
 * The points as a list that adds up: an average one, each reason with its sign, and, when the printed
 * tenths don't quite make the total, what rounding left. A reason that prints as 0.0 is not listed. Its
 * hundredths still move the bar, so each piece stands where the points really are.
 */
export function pickReasons(pick: Pick, game: Game | undefined): PickReason[] {
  const { average, moved } = pick.why;
  const rows: PickReason[] = [
    { key: "average", label: isKicker(pick) ? "An average kicker" : "An average defense", figure: formatPoints(average), from: 0, to: average, kind: "average" },
  ];
  let at = average;
  let shown = printed(average);
  let named = false;
  for (const { reason, points } of moved) {
    const tenth = printed(points);
    if (tenth !== 0) {
      rows.push({
        key: reason, label: reasonWords(pick, reason, game, named), figure: signed(points), from: at, to: at + points,
        kind: tenth > 0 ? "gained" : "lost",
      });
      named ||= reason === "OPPONENT" || reason === "PRESSURE" || (reason === "LINE" && !isKicker(pick) && pick.opponentPoints !== null);
    }
    at += points;
    shown = printed(shown + tenth);
  }
  const left = printed(printed(pick.points) - shown);
  if (left !== 0) rows.push({ key: "rounding", label: "Rounding each part to a tenth", figure: signed(left), from: at, to: at, kind: "rounding" });
  return rows;
}

// ---- Good to know, not counted --------------------------------------------------------------------

/** Colder than this counted as cold in the test (docs/perf/streamers-factors.md). */
const COLD = 40;
/** Denver's stadium. Mexico City's, the other one tested, has no id: the API sends none for a game abroad. */
const HIGH_UP = "DEN00";

/**
 * True things about the game that are not in the points, and nothing about the ones we don't know: a fact is
 * left out, never shown as a blank. Only what was tested and left out of the model, so the page can say why
 * (docs/perf/streamers-factors.md). A kicker's accuracy has its own lines, `accuracyLines`.
 *
 * @param hurt the week's injury list; empty while it loads, and if it doesn't
 */
export function goodToKnow(pick: Pick, game: Game | undefined, hurt: readonly InjuredPlayer[], now: number): string[] {
  return isKicker(pick) ? kickerFacts(pick, game, now) : quarterbackFact(pick, game, hurt, now);
}

function kickerFacts(kicker: KickerPick, game: Game | undefined, now: number): string[] {
  const facts: string[] = [];
  const { goesForIt, goesForItNormal } = kicker.notCounted;
  if (goesForIt !== null && goesForItNormal !== null) {
    facts.push(`The ${teamNickname(kicker.team)} go for it on ${percent(goesForIt)} of fourth downs in field goal range. ${percent(goesForItNormal)} is normal.`);
  }
  const sky = kicker.indoors || started(kicker, now) ? null : game?.forecast;
  if (sky?.rainChance != null && sky.rainChance >= LOUD_RAIN) facts.push(`${sky.rainChance}% chance of rain or snow.`);
  if (sky?.temp != null && sky.temp < COLD) facts.push(`It should be ${sky.temp}° at kickoff.`);
  if (game?.stadium?.id === HIGH_UP) facts.push("It’s in Denver, where the air is thin and kicks carry.");
  return facts;
}

/**
 * The opponent's regular quarterback, when the API says he is out. It doesn't say who he is, so he has no name
 * here. Otherwise, before kickoff, one more likely to sit than play whose place a lesser man has taken. When we
 * can't tell that the starter is the lesser one, the hurt man may be the stand-in, so nothing is said.
 */
function quarterbackFact(defense: DefensePick, game: Game | undefined, hurt: readonly InjuredPlayer[], now: number): string[] {
  const opponent = defense.game.opponent;
  const team = teamNickname(opponent);
  const starter = game && (game.home.team === opponent ? game.home : game.away).quarterback;
  const over = started(defense, now);
  if (defense.notCounted.opponentBackupQuarterback) {
    if (over) return [`The ${team}’ regular quarterback was out or doubtful at kickoff.`];
    return [`The ${team}’ regular quarterback is out or doubtful.${starter ? ` ${starter.name} is set to start.` : ""}`];
  }
  if (over || !starter) return [];
  for (const p of hurt) {
    const odds = oddsOf(p);
    const his = p.nextMan?.player.id === starter.playerId ? p.nextMan.usual : null;
    if (p.player.team !== opponent || p.player.position !== "QB" || p.player.id === starter.playerId) continue;
    if (odds.kind !== "chance" || odds.percent >= 50 || his === null || p.ifHePlays === null || p.ifHePlays.usual <= his) continue;
    return [`${p.player.name} has a ${odds.percent}% chance to play${p.reason === "PRACTICE" ? ", as it stands" : ""}. ${starter.name} is set to start for the ${team}.`];
  }
  return [];
}

/** With fewer tries than this, one kick moves the percentage by more than 5 points, so it says nothing. */
export const ENOUGH_TRIES = 20;

const YARDS: Record<string, string> = { "0-19": "Under 20 yards", "60+": "60 yards or more" };

/**
 * His kicks by distance: "88% of 60 tries, 80% is normal". Where he has tried too few for a percentage, only
 * the makes and tries: "3 of 5". Empty when we have none of his kicks.
 */
export function accuracyLines(pick: Pick): { from: string; made: string }[] {
  if (!isKicker(pick)) return [];
  return (pick.notCounted.accuracy ?? []).map(({ distance, made, tries, normal }) => ({
    from: YARDS[distance] ?? `${distance.replace("-", " to ")} yards`,
    made: tries < ENOUGH_TRIES ? `${made} of ${tries}` : `${percent(made / tries)} of ${tries} tries, ${percent(normal)} is normal`,
  }));
}

/** "88%". All of them, or none, only when it is: one miss in 300 is 99%. */
function percent(share: number): string {
  const whole = Math.round(100 * share);
  return `${share < 1 && whole === 100 ? 99 : share > 0 && whole === 0 ? 1 : whole}%`;
}

// ---- The lines around the lists --------------------------------------------------------------------

/** "Week 16 for Noor’s Team." The league, when it doesn't say which team is theirs. */
export function weekFor(week: number, league: { name: string; myTeamName: string | null } | null): string {
  if (league === null) return `Week ${week}.`;
  return league.myTeamName === null ? `Week ${week} in ${league.name}.` : `Week ${week} for ${league.myTeamName.replace(/\.$/, "")}.`;
}

/** What the points are scored by, for the note under the lists. */
export function scoringNote(league: StreamerWeek["league"], name: string | null): string {
  if (league === null || name === null) return "Points use Sleeper’s default scoring.";
  const { ownDefenseScoring: d, ownKickerScoring: k } = league;
  if (d && k) return `Points use ${name}’s own scoring.`;
  if (!d && !k) return `${name} doesn’t score kickers or defenses, so points use Sleeper’s default scoring.`;
  const [has, not] = d ? ["defenses", "kickers"] : ["kickers", "defenses"];
  return `Points for ${has} use ${name}’s own scoring. It doesn’t score ${not}, so theirs use Sleeper’s default scoring.`;
}

/** Roster spots nobody could be matched to, one of whom may look free. Null without any. */
export function unmatchedNote(unmatched: number): string | null {
  if (unmatched === 0) return null;
  return `We couldn’t match ${unmatched} roster ${unmatched === 1 ? "spot" : "spots"}, so someone listed as free may be taken.`;
}
