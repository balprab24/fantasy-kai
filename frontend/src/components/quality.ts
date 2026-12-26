import type { Quality } from "@/lib/board";

/**
 * Light, not hue: lit means "inside a 12-team league's starters at his
 * position" everywhere a season is judged -- on the board and on the player's page.
 * The bench range is a step down and beyond it another.
 */
export const QUALITY_TEXT: Record<Quality, string> = {
  good: "text-lit",
  mid: "text-soft",
  poor: "text-mute",
};

export const QUALITY_WORDS: Record<Quality, string> = {
  good: "starter range",
  mid: "bench range",
  poor: "below bench range",
};
