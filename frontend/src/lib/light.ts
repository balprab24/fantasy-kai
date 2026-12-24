/**
 * How much light a number gives off: how far a beam reaches, and how bright one week's lamp burns.
 * "Points are light" (DESIGN.md) is one rule, so it is worked out once, here. Pure and import-free:
 * tests/light.test.ts holds it to the design source's own drawings.
 */

export interface BeamParts {
  /** Percent of the track the solid part covers, from the left. */
  solid: number;
  /** Percent of the track the end piece covers, straight after the solid part. */
  end: number;
  /** What the end piece is: points gained this week, points lost, or nothing to say. */
  kind: "gained" | "lost" | "even";
}

const share = (n: number, max: number) => (max > 0 && n > 0 ? Math.min(1, n / max) * 100 : 0);

/**
 * A beam for `now` points, on a track where `max` points reach the end. With `usual`, the difference
 * is drawn as the end piece: a gain sits past what he usually scores, a loss is the empty stretch
 * short of it. A score below zero is a dark track, not a beam running backwards.
 */
export function beamParts(now: number, max: number, usual: number | null = null): BeamParts {
  const reach = share(now, max);
  if (usual === null) return { solid: reach, end: 0, kind: "even" };
  const was = share(usual, max);
  if (reach === was) return { solid: reach, end: 0, kind: "even" };
  return { solid: Math.min(reach, was), end: Math.abs(reach - was), kind: reach > was ? "gained" : "lost" };
}

export interface LampLight {
  /** Diameter in px: 24 for nothing, 32 for full light. */
  size: number;
  /** Percent of the position's colour in the lamp's rim, over the page's ground. */
  rim: number;
  /** Percent of `hot` in the lamp's middle. */
  core: number;
  /** The glow around it in px, 0 when he scored too little to throw any. */
  glow: number;
}

/** A week this good is full light, unless he has had a better one. A backup's best game stays dim. */
export const FULL_LIGHT = 20;

/** What full light means over a stretch of weeks. */
export function fullLight(points: readonly number[]): number {
  return Math.max(FULL_LIGHT, ...points);
}

/** One week's lamp: bigger, whiter in the middle and, past half light, glowing. */
export function lampLight(points: number, full: number): LampLight {
  const t = full > 0 ? Math.min(1, Math.max(0, points / full)) : 0;
  return {
    size: Math.round(24 + 8 * t),
    rim: Math.round(29 + 71 * t ** 0.65),
    core: Math.round(100 * t ** 0.8),
    glow: t >= 0.5 ? Math.round(2 + 18 * t) : 0,
  };
}

export interface OddsLight {
  /** Percent of `hot` in the lamp's middle and of `lit` at its rim, over the ember a dark one is. */
  warm: number;
  /** The glow around it, in px. */
  glow: number;
  /** How strong that glow is, in percent. */
  haze: number;
}

/** A chance to play as a lamp: the likelier he plays, the brighter. `chance` is 0 to 1. */
export function oddsLight(chance: number): OddsLight {
  const c = Math.min(1, Math.max(0, chance));
  return { warm: Math.round(1000 * c ** 1.3) / 10, glow: Math.round(26 * c), haze: Math.round(60 * c) };
}

/** How much of the bulb's lit picture shows, 0 to 1. Never quite none, so the glass keeps its shape. */
export function bulbLight(chance: number | null): number {
  const c = Math.min(1, Math.max(0, chance ?? 0));
  return Math.max(0.02, Math.round(1000 * c ** 1.7) / 1000);
}

/**
 * One week on the row of lamps (`components/ui/WeekLamps.tsx`). `out` and `bye` are for data that
 * knows which it was; `none` is for data that only knows there was no game -- the career
 * endpoint's, today -- and says no more than that.
 */
export type LampWeek =
  | { week: number; state: "played"; points: number; note?: string }
  | { week: number; state: "out" | "bye" | "none" };
