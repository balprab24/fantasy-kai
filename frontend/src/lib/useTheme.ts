"use client";

import { useEffect, useSyncExternalStore } from "react";
import { GROUND, PREFERS_LIGHT, THEME_KEY, paletteOf, themeFrom, type Theme } from "./theme";

const listeners = new Set<() => void>();
/** What was chosen on this page, when the browser would not store it. */
let chosen: Theme | null = null;

function read(): Theme {
  try {
    return themeFrom(window.localStorage.getItem(THEME_KEY) ?? chosen);
  } catch {
    return chosen ?? "dark"; // storage blocked: the choice lasts this visit
  }
}

function subscribe(onChange: () => void) {
  // `storage` is another tab's change; `listeners` is this one's.
  const elsewhere = (event: StorageEvent) => {
    if (event.key === THEME_KEY || event.key === null) onChange();
  };
  listeners.add(onChange);
  window.addEventListener("storage", elsewhere);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", elsewhere);
  };
}

function paint(theme: Theme) {
  const palette = paletteOf(theme, window.matchMedia(PREFERS_LIGHT).matches);
  document.documentElement.dataset.theme = palette;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", GROUND[palette]);
}

function choose(theme: Theme) {
  chosen = theme;
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // As above.
  }
  listeners.forEach((listener) => listener());
}

/** The person's choice, null until the browser can be asked, and the way to change it. */
export function useTheme(): [Theme | null, (theme: Theme) => void] {
  return [useSyncExternalStore<Theme | null>(subscribe, read, () => null), choose];
}

/**
 * Keeps the page on the chosen palette after the first paint: a choice here or in another tab, and, on Auto,
 * the computer going light or dark while the page is open.
 */
export function useThemePainter() {
  const [theme] = useTheme();
  useEffect(() => {
    if (theme === null) return;
    paint(theme);
    const device = window.matchMedia(PREFERS_LIGHT);
    const follow = () => paint(theme);
    device.addEventListener("change", follow);
    return () => device.removeEventListener("change", follow);
  }, [theme]);
}
