import { HEAT_PER_GAME, HEAT_WEEK } from "./heatBands";
import { statStep, type HeatStep } from "./playerView";
import type { ScoringProfile } from "./types";

/**
 * How good a figure is, for the box it is printed in: two greens, amber, then red. `plain` is a figure with
 * nothing to be judged by, and `none` is no figure, or one that no longer matters because his game has begun.
 * Pure: tests/bands.test.ts.
 */
export type BoxTone = "great" | "good" | "fair" | "poor" | "plain" | "none";

const STEPS: readonly BoxTone[] = ["great", "good", "fair", "poor"];

/** As its box prints it, so a figure that reads 20.0 is always in the box twenty is in. */
const shown = (value: number) => Number(value.toFixed(1));

/** The points that open the first three bands of one game: a week's projection, an average, a week he played. */
export type PointBands = readonly [great: number, good: number, fair: number];

/** Under PPR, for anybody in any position. */
const PPR_BANDS: PointBands = [20, 14, 8];

/**
 * What the same games come to under each of our own scorings, against PPR: every point the busiest 168 players of
 * each season scored, 2023 to 2025 (`HEAT_RELEVANT` says who they are). Moved by it, a cut-off is passed by about as
 * many games as PPR's: 18% of theirs are 20 or more in PPR, and 18% are 18.1 or more in Half PPR.
 */
const PRESET_SCALE: Record<string, number> = { "Full PPR": 1, "Half PPR": 0.88, Standard: 0.76, "TE Premium": 1.02 };

const scaleOf = (profile: Pick<ScoringProfile, "name" | "preset">): number | null =>
  profile.preset && Object.hasOwn(PRESET_SCALE, profile.name) ? PRESET_SCALE[profile.name] : null;

/** Whether a scoring's bands have to be worked out from games, because its rates are the member's own. */
export const isMeasured = (profile: Pick<ScoringProfile, "name" | "preset">) => scaleOf(profile) === null;

type Scored = readonly { playerId: number; points: number }[];

/** The same season under two scorings, one against the other, by the players on both lists. Null without a season. */
export function pointScale(own: Scored, ppr: Scored): number | null {
  const theirs = new Map(ppr.map((r) => [r.playerId, r.points]));
  const both = own.filter((r) => theirs.has(r.playerId));
  const sum = (points: number[]) => points.reduce((a, b) => a + b, 0);
  const [mine, base] = [sum(both.map((r) => r.points)), sum(both.map((r) => theirs.get(r.playerId)!))];
  return mine > 0 && base > 0 ? mine / base : null;
}

/**
 * A scoring's bands, in whole points. `measured` is its `pointScale` when it is the member's own: undefined while
 * that is on its way, and then nothing is judged yet; null when it can't be had, and then they are PPR's.
 */
export function bandsFor(profile: Pick<ScoringProfile, "name" | "preset"> | undefined, measured: number | null | undefined): PointBands | null {
  if (!profile) return null;
  const scale = scaleOf(profile) ?? measured;
  if (scale === undefined) return null;
  const [great, good, fair] = PPR_BANDS.map((points) => Math.round(points * (scale ?? 1)));
  return [great, good, fair];
}

/** One game's points, or an average of them, in any position. Plain without bands to judge them by. */
export function pointsTone(points: number | null | undefined, bands: PointBands | null): BoxTone {
  if (points == null) return "none";
  return bands ? STEPS[statStep(shown(points), bands)] : "plain";
}

/** A season's total, judged as what it comes to for each week so far: games he missed count against it. */
export function totalTone(points: number, weeks: number | null, bands: PointBands | null): BoxTone {
  return weeks ? pointsTone(points / weeks, bands) : "plain";
}

/** A box-score figure against the league's own quarters at his position (lib/heatBands.ts); plain without any. */
export const heatTone = (step: HeatStep | null): BoxTone => (step === null ? "plain" : STEPS[step]);

/** One a game, over a season so far: targets, carries, passes. */
export function perGameTone(position: string, stat: "targets" | "rush_att" | "pass_att", value: number | null): BoxTone {
  if (value === null) return "none";
  const cuts = Object.hasOwn(HEAT_PER_GAME, position) ? HEAT_PER_GAME[position][stat] : undefined;
  return heatTone(cuts ? statStep(shown(value), cuts) : null);
}

/** His share of his team's snaps, in percent. A quarterback has all of them, which is neither good nor bad. */
export function snapTone(position: string, percent: number | null): BoxTone {
  if (percent === null) return "none";
  if (position === "QB") return "plain";
  const cuts = Object.hasOwn(HEAT_WEEK, position) ? HEAT_WEEK[position].snap : undefined;
  return heatTone(cuts ? statStep(Math.round(percent), cuts) : null);
}

/** The chances that open the first three bands of whether he plays, in percent. */
export const CHANCE_BANDS = [90, 60, 30] as const;

/** The chance a hurt player plays, in whole percent, as its box prints it. */
export const chanceTone = (percent: number): BoxTone => STEPS[statStep(percent, CHANCE_BANDS)];

/**
 * The places at his position that open the first three bands. Twelve teams start one quarterback and one tight end, two
 * backs and two receivers, and a flex, so the first is about a top starter and the third somebody who still starts.
 */
export const RANK_BANDS: Record<string, readonly [great: number, good: number, fair: number]> = {
  QB: [6, 12, 20],
  RB: [12, 24, 36],
  WR: [12, 24, 42],
  TE: [5, 12, 20],
};

/** A player's place at his position. A kicker's and a defense's are said and not judged. */
export function rankTone(position: string, rank: number | null): BoxTone {
  if (rank === null) return "none";
  const bands = Object.hasOwn(RANK_BANDS, position) ? RANK_BANDS[position] : null;
  if (bands === null) return "plain";
  const at = bands.findIndex((last) => rank <= last);
  return STEPS[at < 0 ? 3 : at];
}

/** What a pickup adds to a lineup, in points a week. */
export function gainTone(points: number): BoxTone {
  const gain = shown(points);
  return gain >= 2 ? "great" : gain >= 1 ? "good" : gain > 0 ? "fair" : "none";
}

/** Its place among the ones it is listed with, by quarters: how a defense or a kicker is judged. */
export function quarterTone(place: number, of: number): BoxTone {
  return STEPS[Math.min(3, Math.floor(((place - 1) / of) * 4))];
}

/** 1 for the best value in the list, ties sharing a place; `fewer` when less is better. */
export function placeAmong(value: number, all: readonly number[], fewer = false): number {
  return 1 + all.filter((other) => (fewer ? other < value : other > value)).length;
}
