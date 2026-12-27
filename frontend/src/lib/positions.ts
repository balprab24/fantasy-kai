/**
 * What a position is called and the colour it is drawn in. The four colours mean a position and
 * nothing else, never a status (DESIGN.md), and they are always beside the letters: hue alone does
 * not separate the four for every eye.
 */

const POSITIONS: Record<string, { name: string; plural: string; hue: string }> = {
  QB: { name: "quarterback", plural: "quarterbacks", hue: "var(--color-pos-qb)" },
  RB: { name: "running back", plural: "running backs", hue: "var(--color-pos-rb)" },
  WR: { name: "wide receiver", plural: "wide receivers", hue: "var(--color-pos-wr)" },
  TE: { name: "tight end", plural: "tight ends", hue: "var(--color-pos-te)" },
};

/** The positions we store and do not rank. A league that starts kickers or defenders links to them. */
const UNRANKED: Record<string, string> = {
  K: "kicker",
  P: "punter",
  LS: "long snapper",
  FB: "fullback",
  C: "center",
  G: "guard",
  OT: "offensive tackle",
  OL: "offensive lineman",
  DE: "defensive end",
  DT: "defensive tackle",
  NT: "nose tackle",
  DL: "defensive lineman",
  LB: "linebacker",
  ILB: "inside linebacker",
  MLB: "middle linebacker",
  OLB: "outside linebacker",
  CB: "cornerback",
  DB: "defensive back",
  S: "safety",
  SAF: "safety",
  FS: "free safety",
};

const known = (position: string) => (Object.hasOwn(POSITIONS, position) ? POSITIONS[position] : null);

export function positionName(position: string): string {
  return known(position)?.name ?? (Object.hasOwn(UNRANKED, position) ? UNRANKED[position] : position);
}

/** "running backs"; "players" for a position the product does not rank. */
export function positionPlural(position: string | null): string {
  return (position && known(position)?.plural) || "players";
}

/** The position's colour as a CSS value. A position without one is drawn in plain light. */
export function positionHue(position: string): string {
  return known(position)?.hue ?? "var(--color-soft)";
}

/** "1st", "2nd", "11th". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}
