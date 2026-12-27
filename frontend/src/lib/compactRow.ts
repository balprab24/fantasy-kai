/**
 * What a compact row says, apart from how it looks. `components/rankings/CompactRow.tsx` is
 * the drawing; this is its words, kept free of React and of any board type so the season board
 * and the week's projections (docs/frontend-rescope.md step 2) can both feed it, and so a test
 * can read them without rendering anything.
 */

/** A figure and its name: `{ value: "312.4", label: "Points" }`. The value arrives formatted. */
export interface CompactFigure {
  value: string;
  label: string;
}

/**
 * How far a player moved when the ruleset changed -- the two inputs `Movement` draws.
 * `delta` is places gained (negative for places lost); null means he was outside the
 * `baseline` rows the previous ruleset had loaded, not that he is new.
 */
export interface CompactMove {
  delta: number | null;
  baseline: number;
}

/** The movement in words, as `Movement` says it to a screen reader; null when none is shown. */
export function moveWords(move: CompactMove | null): string | null {
  if (!move) return null;
  if (move.delta === null) return `previously outside the top ${move.baseline}`;
  if (move.delta === 0) return "no change";
  return `${move.delta > 0 ? "up" : "down"} ${Math.abs(move.delta)}`;
}

/**
 * The row's accessible name, read as one line because the whole row is one link:
 * "1, Bijan Robinson, RB1, Falcons, 312.4 points, 26.0 per game" -- then the movement, when the
 * board shows one. The team is named as the row names it, never as letters to spell out. A position
 * rank that cannot be known leaves the letters alone, and a player with no team says so rather than
 * reading out a dash. `extra` is what a caller drew
 * that the row does not know about -- /week's matchup, kickoff and availability -- read last.
 */
export function compactRowName(row: {
  rank: number;
  name: string;
  position: string;
  posRank: number | null;
  team: string | null;
  primary: CompactFigure;
  secondary: CompactFigure | null;
  move: CompactMove | null;
  extra?: readonly string[];
}): string {
  const parts = [
    String(row.rank),
    row.name,
    row.posRank === null ? row.position : `${row.position}${row.posRank}`,
    row.team ?? "no team",
    figureWords(row.primary),
  ];
  if (row.secondary) parts.push(figureWords(row.secondary));
  const moved = moveWords(row.move);
  if (moved) parts.push(moved);
  if (row.extra) parts.push(...row.extra);
  return parts.join(", ");
}

function figureWords(figure: CompactFigure) {
  return `${figure.value} ${figure.label.toLowerCase()}`;
}
