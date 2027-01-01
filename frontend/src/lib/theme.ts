/**
 * Dark, light, or whichever the person's own computer is on.
 *
 * The choice is kept in this browser and nowhere else: it is about a screen, not about an account. The
 * page's palette is `data-theme` on <html> (app/globals.css). Dark is what the server sends and what a
 * browser without a choice gets, so only somebody who asked for light ever sees the page change. The landing page
 * is dark whatever was chosen: it is about lights at night.
 *
 * `THEME_SCRIPT` runs in <head>, before anything is drawn, so a light page is never dark first. It is the
 * one script the app writes itself, and it carries the request's nonce (app/layout.tsx, lib/csp.ts).
 */
export type Theme = "dark" | "light" | "auto";
export type Palette = "dark" | "light";

/** In the order the switch lists them. */
export const THEMES: readonly { value: Theme; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "auto", label: "Auto" },
];

export const THEME_KEY = "kai-theme";
export const PREFERS_LIGHT = "(prefers-color-scheme: light)";

/** The page's own ground in each, for the browser's frame round it: `--night` in app/globals.css. */
export const GROUND: Record<Palette, string> = { dark: "#0f1714", light: "#f2f5f2" };

/** What was stored, checked: anything can write to a browser's storage. */
export const themeFrom = (stored: string | null): Theme => (stored === "light" || stored === "auto" ? stored : "dark");

/** The landing page. */
export const NIGHT = "/";

export const paletteOf = (theme: Theme, prefersLight: boolean, path: string): Palette =>
  path === NIGHT ? "dark" : theme === "auto" ? (prefersLight ? "light" : "dark") : theme;

/**
 * `themeFrom` and `paletteOf` again, small enough to stand in the page: no import reaches a script that has
 * to run this early. tests/theme.test.ts runs it against the two of them.
 */
export const THEME_SCRIPT = `(function(){if(location.pathname==="${NIGHT}")return;var t=null;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}
if(t==="light"||(t==="auto"&&matchMedia("${PREFERS_LIGHT}").matches)){document.documentElement.dataset.theme="light";
var m=document.querySelector('meta[name="theme-color"]');if(m)m.content="${GROUND.light}"}})()`;
