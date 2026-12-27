import { HEAT_PER_GAME, HEAT_WEEK } from "./heatBands";
import { statStep, type HeatStep } from "./playerView";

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
export const POINT_BANDS = [20, 14, 8] as const;

/** One game's points, or an average of them, in any position: twenty is a great week for anybody. */
export function pointsTone(points: number | null | undefined): BoxTone {
  return points == null ? "none" : STEPS[statStep(shown(points), POINT_BANDS)];
}

/** A season's total, judged as what it comes to for each week so far: games he missed count against it. */
export function totalTone(points: number, weeks: number | null): BoxTone {
  return weeks ? pointsTone(points / weeks) : "plain";
}

/** A box-score figure against the league's own quarters at his position (lib/heatBands.ts); plain without any. */
export const heatTone = (step: HeatStep | null): BoxTone => (step === null ? "plain" : STEPS[step]);

/** One a game, over a season so far: targets, carries, passes. */
export function perGameTone(position: string, stat: "targets" | "rush_att" | "pass_att", value: number | null): BoxTone {
  if (value === null) return "none";
  const cuts = Object.hasOwn(HEAT_PER_GAME, position) ? HEAT_PER_GAME[position][stat] : undefined;
  return heatTone(cuts ? statStep(shown(value), cuts) : null);
}

/** His share of his team's snaps, in percent. */
export function snapTone(position: string, percent: number | null): BoxTone {
  if (percent === null) return "none";
  const cuts = Object.hasOwn(HEAT_WEEK, position) ? HEAT_WEEK[position].snap : undefined;
  return heatTone(cuts ? statStep(Math.round(percent), cuts) : null);
}

/** The chances that open the first three bands of whether he plays, in percent. */
export const CHANCE_BANDS = [90, 60, 30] as const;

/** The chance a hurt player plays, in whole percent, as its box prints it. */
export const chanceTone = (percent: number): BoxTone => STEPS[statStep(percent, CHANCE_BANDS)];

/** Its place among the ones it is listed with, by quarters: how a defense or a kicker is judged. */
export function quarterTone(place: number, of: number): BoxTone {
  return STEPS[Math.min(3, Math.floor(((place - 1) / of) * 4))];
}

/** 1 for the best value in the list, ties sharing a place; `fewer` when less is better. */
export function placeAmong(value: number, all: readonly number[], fewer = false): number {
  return 1 + all.filter((other) => (fewer ? other < value : other > value)).length;
}
