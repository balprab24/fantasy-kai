/**
 * The numbers the public landing page shows about injuries, copied out of the frozen rates the API
 * serves (`backend/src/main/resources/injuries/injury-odds-v1.json`: regular seasons 2015 to 2025)
 * because that page has no API to ask. tests/injury-rates.test.ts reads both files and fails when a
 * number here is not the one there.
 */

export interface RateRow {
  key: string;
  label: string;
  /** The injury's name in the frozen file; null for all of them together. */
  part: string | null;
  /** Whole percent who played after each kind of last practice of the week. */
  full: number;
  limited: number;
  none: number;
  cases: number;
}

/** In the design's order. "Any" leaves out rest days, which are on a report and are no injury. */
export const PRACTICE_RATES: readonly RateRow[] = [
  { key: "any", label: "Any injury", part: null, full: 96, limited: 73, none: 11, cases: 7803 },
  { key: "hamstring", label: "Hamstring", part: "HAMSTRING", full: 96, limited: 69, none: 6, cases: 830 },
  { key: "ankle", label: "Ankle", part: "ANKLE", full: 97, limited: 76, none: 12, cases: 1150 },
  { key: "knee", label: "Knee", part: "KNEE", full: 96, limited: 71, none: 11, cases: 1317 },
  { key: "concussion", label: "Concussion", part: "CONCUSSION", full: 91, limited: 54, none: 3, cases: 327 },
  { key: "ribs", label: "Ribs", part: "RIBS", full: 97, limited: 67, none: 8, cases: 232 },
  { key: "shoulder", label: "Shoulder", part: "SHOULDER", full: 97, limited: 69, none: 7, cases: 780 },
  { key: "illness", label: "Illness", part: "ILLNESS", full: 92, limited: 78, none: 42, cases: 206 },
];

/** Every injury the odds are counted from. A rest day is no injury, and has 477 cases of its own. */
export const ALL_CASES = PRACTICE_RATES[0].cases;

/** Nobody under this many usual points, in Half PPR, is given odds. */
export const MIN_USUAL = 7;

/** How much less a Questionable player who plays scores, in percent. */
export const QUESTIONABLE_COST = 14;

/**
 * What the next running back scored in 2026 when the starter sat, in Half PPR: the published test of
 * the frozen rates (docs/perf/injury-odds/test-2026.md). The rates were frozen before it was read.
 */
export const NEXT_BACK = { season: 2026, usual: 5.0, scored: 9.3, cases: 44 };
