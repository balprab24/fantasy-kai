/**
 * What a game's line and forecast say, in words and in light. Read by the Games page and the
 * landing page alike, so a stadium is as bright and rain is as loud on both. Pure:
 * tests/games.test.ts pins the thresholds and every wording.
 */
import { clockTime, kickoffDay } from "./kickoff";
import { teamNickname } from "./teams";
import type { Game, GameSide, ProjectionRow } from "./types";

export type LightLevel = 1 | 2 | 3 | 4 | 5;

/** How bright a stadium burns, by the points expected in it. Null without a line: no light to give. */
export function lightLevel(total: number | null): LightLevel | null {
  if (total === null) return null;
  if (total < 39) return 1;
  if (total < 42) return 2;
  if (total < 45.5) return 3;
  return total < 49 ? 4 : 5;
}

/**
 * A light for every stadium with a game that has a line. Two teams share a stadium in Los Angeles and
 * in New York, and some weeks both are home: that is one light, as bright as the bigger game.
 */
export function stadiumLights(games: readonly Game[]): { stadium: string; level: LightLevel }[] {
  const lights = new Map<string, LightLevel>();
  for (const { stadium, totalLine } of games) {
    const level = lightLevel(totalLine);
    if (stadium && level) lights.set(stadium.id, Math.max(level, lights.get(stadium.id) ?? 1) as LightLevel);
  }
  return [...lights].map(([stadium, level]) => ({ stadium, level }));
}

/** The game picking a stadium means: the first one there, or the next one there after the open one. */
export function gameAt(games: readonly Game[], stadium: string, open: number | null): Game | null {
  const here = games.filter((g) => g.stadium?.id === stadium);
  return here[(here.findIndex((g) => g.id === open) + 1) % here.length] ?? null;
}

/** Weather is only loud from here up (DESIGN.md). Below it, it is a fact in grey. */
export const LOUD_RAIN = 60;
export const LOUD_WIND = 15;
/** Below this a chance of rain is not worth a word. */
const DRY = 10;

export interface Weather {
  /** What makes it loud; null for weather that changes nothing. */
  loud: "rain" | "wind" | null;
  /** "20 mph wind", "47°, dry", "Indoors". */
  text: string;
  /** Under a loud one: the rest of the forecast. */
  detail: string | null;
  /** One or two words for the map. */
  tag: string | null;
}

const quiet = (text: string): Weather => ({ loud: null, text, detail: null, tag: null });

/** weather.gov's chance is of anything falling; its own words say when that is snow. */
const falling = (short: string | null) => (/snow|flurr|sleet|blizzard|wintry/i.test(short ?? "") ? "snow" : "rain");

/**
 * A finished game keeps the last forecast saved for it. Null when it is over and none was: none is
 * coming either, so there is nothing to say.
 */
export function weatherOf(game: Pick<Game, "roof" | "abroad" | "forecast" | "home" | "away">): Weather | null {
  const over = isOver(game);
  const none = over ? null : quiet("No forecast yet");
  if (game.abroad) return quiet(over ? "Played abroad" : "Played abroad, no forecast");
  if (game.roof === "INDOORS") return quiet("Indoors");
  if (game.roof === "RETRACTABLE") return quiet("Retractable roof");
  const f = game.forecast;
  if (f === null) return none;

  const temp = f.temp === null ? null : `${f.temp}°`;
  const kind = falling(f.shortText);
  const wind = f.wind === null || f.wind === 0 ? null : `${f.wind} mph wind`;
  const wet = f.rainChance !== null && f.rainChance >= LOUD_RAIN;
  const windy = f.wind !== null && f.wind >= LOUD_WIND;
  if (wet || windy) {
    const chance = `${f.rainChance}% chance of ${kind}`;
    const name = kind === "snow" ? "Snow" : "Rain";
    return {
      loud: wet ? "rain" : "wind",
      text: wet ? chance : wind!,
      detail: [temp, wet ? wind : (f.rainChance ?? 0) >= DRY ? chance : null].filter(Boolean).join(", ") || null,
      tag: wet ? name : wind,
    };
  }
  const sky = f.rainChance === null ? null : f.rainChance < DRY ? "dry" : `${f.rainChance}% chance of ${kind}`;
  const said = [temp, sky].filter(Boolean).join(", ");
  return said ? quiet(said) : none;
}

export const isOver = (game: Pick<Game, "home" | "away">) => game.home.score !== null && game.away.score !== null;

/** "Texans at Eagles". */
export function gameTitle(game: Game): string {
  return `${teamNickname(game.away.team)} at ${teamNickname(game.home.team)}`;
}

/** "Texans by 6.5"; "Even" for a pick'em; null without a line. */
export function favoriteText(game: Game): string | null {
  if (game.spreadLine === null) return null;
  if (game.spreadLine === 0) return "Even";
  const side = game.spreadLine > 0 ? game.home : game.away;
  return `${teamNickname(side.team)} by ${Math.abs(game.spreadLine)}`;
}

/** Which side the line favours; null for a pick'em or no line. */
export function favorite(game: Game): "home" | "away" | null {
  if (!game.spreadLine) return null;
  return game.spreadLine > 0 ? "home" : "away";
}

/** A team's points as a whole number: a line is not precise enough for more (DESIGN.md). */
export function wholePoints(side: GameSide): number | null {
  return side.expected === null ? null : Math.round(side.expected);
}

/** The points that fill a team's beam. The most a line gives one team is a little over 30. */
export const FULL_TEAM = 32;

/**
 * A player under an open game. `row` is null for a quarterback who starts and has no projection.
 * `returning` is the team's regular quarterback, shown beside the one the depth chart has first.
 */
export interface TeamPlayer {
  playerId: number;
  name: string;
  position: string;
  row: ProjectionRow | null;
  returning: boolean;
}

/**
 * Who to show for a team: its quarterback, and the best projected of everyone else, `limit` in all.
 *
 * One quarterback, because one plays: a projection comes from a player's own past games, so his
 * backup has one too. He is the one the depth chart names, projected or not, and only when it names
 * nobody the highest projected. Two while the team's regular one is healthy again with no game status
 * and the chart hasn't caught up, because either could play. `rows` is the week's board, most points
 * first, and stays so; a quarterback without a projection comes last.
 */
export function teamPlayers(rows: readonly ProjectionRow[], side: GameSide, limit: number): TeamPlayer[] {
  const team = rows.filter((r) => r.team === side.team);
  const named = [side.quarterback, side.returningQuarterback].filter((q) => q != null);
  const passers = named.length
    ? team.filter((r) => named.some((q) => q.playerId === r.playerId))
    : team.filter((r) => r.position === "QB").slice(0, 1);
  const unprojected = named.filter((q) => !passers.some((r) => r.playerId === q.playerId));
  const others = team
    .filter((r) => r.position !== "QB" && !passers.includes(r))
    .slice(0, limit - passers.length - unprojected.length);
  const player = (playerId: number, name: string, position: string, row: ProjectionRow | null): TeamPlayer =>
    ({ playerId, name, position, row, returning: playerId === side.returningQuarterback?.playerId });
  return [
    ...team.filter((r) => passers.includes(r) || others.includes(r)).map((r) => player(r.playerId, r.name, r.position, r)),
    ...unprojected.map((q) => player(q.playerId, q.name, "QB", null)),
  ];
}

/**
 * Whether an open game's points already take in its line and its forecast, so nobody counts them twice.
 * The rules are the API's own: a line counts once it says what each team should score, and a forecast is
 * only sent where it counts. Null for a game with neither.
 */
export function pointsCount({ home, forecast }: Pick<Game, "home" | "forecast">, weekCounted: boolean): string | null {
  if (!weekCounted) return "They don’t count the betting line or the weather yet.";
  const reading = forecast && (forecast.temp ?? forecast.wind ?? forecast.rainChance);
  const counted = [home.expected !== null && "the betting line", reading !== null && "the forecast"].filter(Boolean);
  return counted.length ? `They already count ${counted.join(" and ")}.` : null;
}

export type GameSort = "kickoff" | "points";

export interface GameGroup {
  title: string;
  games: Game[];
}

/** The week by day, in the order the API sends (by kickoff); or in one list, most points first. */
export function groupGames(games: readonly Game[], sort: GameSort): GameGroup[] {
  if (games.length === 0) return [];
  if (sort === "points") {
    const most = [...games].sort((a, b) => (b.totalLine ?? -1) - (a.totalLine ?? -1));
    return [{ title: "Most points expected", games: most }];
  }
  const groups: GameGroup[] = [];
  for (const game of games) {
    const title = game.kickoff === null ? "Day to be decided" : kickoffDay(game.kickoff);
    const last = groups.at(-1);
    if (last?.title === title) last.games.push(game);
    else groups.push({ title, games: [game] });
  }
  return groups;
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"];
const word = (n: number) => WORDS[n] ?? String(n);

export interface GamesHead {
  title: string;
  /** What the headline leaves out; null when there is nothing true to add. */
  rest: string | null;
}

/**
 * The page's answer: how many of the games still to be played the weather touches. A finished game keeps
 * its forecast on the page, so once one is over the words say which games they mean.
 */
export function gamesHead(games: readonly Game[]): GamesHead {
  if (games.length === 0) return { title: "No games left to play.", rest: null };
  const ahead = games.filter((g) => !isOver(g));
  if (ahead.length === 0) return { title: "Every game is final.", rest: null };
  const touched = (some: readonly Game[]) => some.filter((g) => weatherOf(g)?.loud).length;
  const loud = touched(ahead);
  const others = ahead.length - loud;
  const before = touched(games) > loud;
  const left = ahead.length < games.length ? " still to play" : "";
  const unknown = ahead.some((g) => g.abroad || (g.forecast === null && g.roof !== "INDOORS" && g.roof !== "RETRACTABLE"));
  if (loud === 0) {
    const none = ahead.every((g) => g.forecast === null);
    if (none && unknown) return { title: "No forecasts yet.", rest: null };
    return {
      title: before ? "Weather sits the rest out." : "Weather sits this one out.",
      rest: unknown ? "Some games have no forecast yet." : `Every game${left} is calm or has a roof.`,
    };
  }
  const title = `Weather matters in ${word(loud)} ${before ? "more " : ""}${loud === 1 ? "game" : "games"}.`;
  if (others === 0) return { title, rest: null };
  const who = `The other ${word(others)}${left}`;
  const [is, has] = others === 1 ? ["is", "has"] : ["are", "have"];
  return { title, rest: `${who} ${is} calm, or ${has} a roof${unknown ? " or no forecast yet" : ""}.` };
}

/** Under this a player's number has barely moved, and the page says so instead of a tenth or two. */
const REAL_MOVE = 0.5;

/**
 * What the weather does to the people in a game, for its panel. How much is read off their own projections, which
 * have it already, so it is never a rule of thumb: without them only what is known for sure is said. Null for a game
 * that is over, and for one with nothing sure to say.
 */
export function weatherSay(game: Game, rows: readonly ProjectionRow[] | null): string | null {
  if (isOver(game)) return null;
  if (game.abroad) return "We have no forecasts for games abroad, so weather isn’t counted.";
  if (game.roof === "INDOORS") return "It’s indoors, so weather doesn’t matter.";
  if (game.roof === "RETRACTABLE") return "The roof can close. Nobody has said yet, so weather isn’t counted.";
  const f = game.forecast;
  if (f === null || (f.temp ?? f.wind ?? f.rainChance) === null) return "The forecast isn’t out yet, so weather isn’t counted.";
  const moves = (rows ?? []).flatMap((r) => {
    const points = r.team === game.home.team || r.team === game.away.team ? r.reasons?.find((why) => why.signal === "WEATHER")?.points : null;
    return points == null || r.rank === null ? [] : [{ name: r.name, points }];
  });
  if (moves.length === 0) return null;
  const most = moves.reduce((a, b) => (Math.abs(b.points) > Math.abs(a.points) ? b : a));
  if (Math.abs(most.points) < REAL_MOVE) return "Weather barely moves anyone’s number here.";
  const by = Math.abs(most.points).toFixed(1);
  return `${most.points < 0 ? `It takes ${by} points off ${most.name}` : `It adds ${by} points for ${most.name}`}, the most of anyone here.`;
}

/** Over a team's players: what the line expects of it, or how that went. */
export function teamSay(side: GameSide): string {
  const [name, points] = [teamNickname(side.team), wholePoints(side)];
  if (side.score !== null) return `${name} scored ${side.score}${points === null ? "" : `, ${points} expected`}`;
  return points === null ? `${name}, no line yet` : `${name} should score ${points}`;
}

/** One game in a sentence or two: what the line expects, where that stands in the week, the weather. */
export function gameSentence(game: Game, week: readonly Game[]): string {
  const totals = week.flatMap((g) => (g.totalLine === null ? [] : [g.totalLine]));
  const total = game.totalLine;
  const alone = totals.filter((t) => t === total).length === 1 && totals.length > 1;
  const place = !alone ? "" : total === Math.max(...totals) ? ", the most this week" : total === Math.min(...totals) ? ", the fewest this week" : "";
  const weather = weatherOf(game);
  const sky = weather ? ` ${[weather.text, weather.detail].filter(Boolean).join(", ")}.` : "";
  return `${total === null ? "No betting line yet" : `${total} points expected${place}`}.${sky}`;
}

/** A row in words, for a screen reader: everything drawn in it. */
export function gameWords(game: Game): string {
  const when = game.kickoff === null ? "time to be decided" : `${kickoffDay(game.kickoff)} ${clockTime(game.kickoff)} Eastern`;
  const side = (s: GameSide) => `${teamNickname(s.team)} ${wholePoints(s)}`;
  const expected =
    wholePoints(game.home) === null ? "no betting line yet" : `expected ${side(game.away)}, ${side(game.home)}, total ${game.totalLine}, ${favoriteText(game)}`;
  const weather = weatherOf(game);
  const final = isOver(game) ? `final score ${game.away.score} to ${game.home.score}` : null;
  return [gameTitle(game), when, final, expected, weather?.text, weather?.detail].filter(Boolean).join(", ");
}
