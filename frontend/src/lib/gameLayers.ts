/**
 * What the Games map can be lit by: the points expected in each game, its weather, who in it might not play, its
 * stars, or the member's own players. Pure: tests/game-layers.test.ts pins what counts and every wording.
 */
import { gamesHead, isOver, lightLevel, weatherOf, type LightLevel } from "./games";
import { kickoffShort } from "./kickoff";
import { starts } from "./leagues";
import type { Game, InjuredPlayer, League, ProjectionRow, RosterSpot } from "./types";

export const LAYERS = ["points", "weather", "hurt", "stars", "mine"] as const;
export type Layer = (typeof LAYERS)[number];

/** A star is projected for this many points or more, by the member's own scoring. */
export const STAR_POINTS = 16;

/** Under this chance he might not play. A player his team has cleared is well over it. */
const SURE = 0.9;

const plays = (game: Pick<Game, "home" | "away">, team: string | null) => team !== null && (game.home.team === team || game.away.team === team);

/**
 * Who in a game is ruled out, or less than 90% to play, or hurt with no odds yet. A player on a reserve list has been
 * out for weeks, so he is not this week's news.
 */
export function hurtIn(game: Game, hurt: readonly InjuredPlayer[]): InjuredPlayer[] {
  return hurt.filter((p) => plays(game, p.player.team) && p.status !== "RESERVE" && p.status !== "CLEARED" && (p.odds ?? 0) < SURE);
}

/** Who in a game is projected for a star's points. A player without a rank isn't expected to play. */
export function starsIn(game: Game, rows: readonly ProjectionRow[]): ProjectionRow[] {
  return rows.filter((r) => r.rank !== null && plays(game, r.team) && r.points >= STAR_POINTS);
}

export interface MyPlayers {
  /** Where the league is from. A player we couldn't match is named by the number he has there. */
  platform: string;
  starters: RosterSpot[];
  bench: RosterSpot[];
}

/**
 * The member's own team in a league: who starts as it was last synced, and who could. Null when the league doesn't
 * say which team is theirs. Somebody on injured reserve or a taxi squad is neither.
 */
export function myPlayers(league: League | null | undefined): MyPlayers | null {
  const mine = league?.teams.find((t) => t.externalTeamId === league.myTeamExternalId);
  if (!league || !mine) return null;
  return {
    platform: league.platform,
    starters: mine.roster.filter((spot) => starts(spot.slot)),
    bench: mine.roster.filter((spot) => spot.slot === "BENCH"),
  };
}

export const mineIn = (game: Game, spots: readonly RosterSpot[]) => spots.filter((spot) => plays(game, spot.team));

/** What a layer is about, once it has come; null while it hasn't, or when it can't. */
export interface LayerPeople {
  rows: readonly ProjectionRow[] | null;
  hurt: readonly InjuredPlayer[] | null;
  mine: MyPlayers | null;
}

/** What a game is under a layer. */
export interface GameMark {
  /** How much of its stadium's light is on, 0 to 1. */
  glow: number;
  /** Written by the stadium: "55", "Rain", "3". Null for a game the layer has nothing to say of. */
  tag: string | null;
  /** What the figure counts: "hurt". */
  unit?: string;
  icon?: "rain" | "wind";
  /** The forecast's temperature, "47°", for an open-air game that has one, played or not. */
  temp?: string;
  /** Under the game in the strip, which has room for the quiet ones too: a game abroad is on no map. */
  note: string;
}

/** A stadium with a game the layer is not about: there, and nearly out. */
const LOW = 0.12;

/** One with a forecast and no weather in it: enough light to find it by, and well short of rain's. */
const CALM = 0.5;

const counted = (n: number, unit: string, none: string): GameMark =>
  n === 0 ? { glow: LOW, tag: null, note: none } : { glow: 1, tag: String(n), unit, note: `${n} ${unit}` };

/** "47°", where the sky is what the game is played under and somebody has forecast it. */
function degreesAt({ roof, abroad, forecast }: Game): string | undefined {
  return roof === "OUTDOORS" && !abroad && forecast?.temp != null ? `${forecast.temp}°` : undefined;
}

export function gameMark(game: Game, layer: Layer, { rows, hurt, mine }: LayerPeople): GameMark {
  const when = isOver(game) ? "Final" : kickoffShort(game.kickoff);
  const nothing: GameMark = { glow: LOW, tag: null, note: when };
  switch (layer) {
    case "points":
      return { glow: 1, tag: game.totalLine === null ? null : String(Math.round(game.totalLine)), note: when };
    case "weather": {
      const weather = weatherOf(game);
      if (!weather) return nothing;
      // Its own words are "20 mph wind", which has no room by a stadium.
      const tag = weather.loud === "wind" ? "Wind" : weather.tag!;
      const note = weather.loud ? tag : weather.text;
      const temp = degreesAt(game);
      // The sentence by the map counts the games still to play, so only their rain and wind light all the way up.
      if (weather.loud && !isOver(game)) return { glow: 1, tag, icon: weather.loud, temp, note };
      return { ...nothing, glow: temp ? CALM : LOW, temp, note };
    }
    case "hurt":
      // Once it is over nobody in it is a question any more, and its panel doesn't say either.
      return hurt && !isOver(game) ? counted(hurtIn(game, hurt).length, "hurt", "None hurt") : nothing;
    case "stars": {
      if (!rows) return nothing;
      const stars = starsIn(game, rows).length;
      return { ...counted(stars, stars === 1 ? "star" : "stars", "No stars"), glow: stars === 0 ? LOW : 0.25 + 0.25 * Math.min(3, stars) };
    }
    case "mine":
      return mine ? counted(mineIn(game, mine.starters).length, "yours", "None yours") : nothing;
  }
}

/** A stadium as the map draws it. */
export interface StadiumLight {
  stadium: string;
  level: LightLevel;
  glow: number;
  tag: string | null;
  unit: string | null;
  icon: "rain" | "wind" | null;
  temp: string | null;
}

/**
 * A light for every stadium with a game. Two teams share one in Los Angeles and in New York, and some weeks both are
 * home: that is one light, the brighter of the two, with both tags by it. `on` leaves the other days' games nearly out.
 *
 * How bright is the points expected, whatever the layer. A game without a line has no light among the points, because
 * a dim one would say few are expected; the other layers need only a stadium to light.
 */
export function mapLights(games: readonly Game[], layer: Layer, people: LayerPeople, on: (game: Game) => boolean): StadiumLight[] {
  const lights = new Map<string, StadiumLight>();
  for (const game of games) {
    const level = lightLevel(game.totalLine) ?? (layer === "points" ? null : 3);
    if (!game.stadium || !level) continue;
    const mark: GameMark = on(game) ? gameMark(game, layer, people) : { glow: LOW / 2, tag: null, note: "" };
    const there = lights.get(game.stadium.id);
    lights.set(game.stadium.id, {
      stadium: game.stadium.id,
      level: Math.max(level, there?.level ?? 1) as LightLevel,
      glow: Math.max(mark.glow, there?.glow ?? 0),
      tag: [there?.tag, mark.tag].filter(Boolean).join(", ") || null,
      unit: mark.unit ?? there?.unit ?? null,
      icon: mark.icon ?? there?.icon ?? null,
      temp: [there?.temp, mark.temp].filter(Boolean).join(", ") || null,
    });
  }
  return [...lights.values()];
}

/** What the lights mean now, in a sentence or two over the week's games. `scoring` is whose points they are. */
export function layerSay(layer: Layer, games: readonly Game[], scoring: string | null): string {
  const { title, rest } = gamesHead(games);
  switch (layer) {
    case "points":
      return `The brighter a stadium, the more points are expected there. ${title}`;
    case "weather":
      return [
        title, rest,
        games.some(degreesAt) && "Degrees are the forecast for games in the open air.",
        "A stadium lights all the way up from a 60% chance of rain or 15 mph of wind still to come.",
      ].filter(Boolean).join(" ");
    case "hurt":
      return "Lit where somebody is ruled out or less than 90% to play. Injured reserve isn’t counted.";
    case "stars":
      return `The more players projected for ${STAR_POINTS} points or more, the brighter.${scoring ? ` Points use ${scoring}.` : ""}`;
    case "mine":
      return "Lit where your starters play.";
  }
}
