/**
 * Each team's own colour, for its chip and for the light over its stadium: nflverse's `team_color`, 2026. It is
 * the one place besides the palettes that names a colour (tests/look.test.ts), because no palette owns it: a
 * team's colour is the same on a dark page and a light one.
 *
 * The four old abbreviations a career can carry are the team it is now, as in lib/teams.ts.
 */
const COLORS: Record<string, string> = {
  ARI: "#97233f", ATL: "#a71930", BAL: "#241773", BUF: "#00338d", CAR: "#0085ca",
  CHI: "#0b162a", CIN: "#fb4f14", CLE: "#ff3c00", DAL: "#002244", DEN: "#002244",
  DET: "#0076b6", GB: "#203731", HOU: "#03202f", IND: "#002c5f", JAX: "#006778",
  KC: "#e31837", LA: "#003594", LAC: "#007bc7", LV: "#000000", MIA: "#008e97",
  MIN: "#4f2683", NE: "#002244", NO: "#d3bc8d", NYG: "#0b2265", NYJ: "#003f2d",
  PHI: "#004c54", PIT: "#000000", SEA: "#002244", SF: "#aa0000", TB: "#a71930",
  TEN: "#4495d2", WAS: "#5a1414",
};
const NOW: Record<string, string> = { LAR: "LA", STL: "LA", SD: "LAC", OAK: "LV" };

/** Null for a team we have no colour for, and then the chip is the page's own. */
export function teamColor(abbr: string | null): string | null {
  if (abbr === null) return null;
  const now = Object.hasOwn(NOW, abbr) ? NOW[abbr] : abbr;
  return Object.hasOwn(COLORS, now) ? COLORS[now] : null;
}

/** WCAG 2 relative luminance of a `#rrggbb`. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Black or white on a team's colour, whichever reads better. 0.179 is where the two are level, at 4.58 to 1, so
 * the better one is always past the 4.5 that small letters need.
 */
export const inkOn = (color: string): "#000000" | "#ffffff" => (luminance(color) > 0.179 ? "#000000" : "#ffffff");
