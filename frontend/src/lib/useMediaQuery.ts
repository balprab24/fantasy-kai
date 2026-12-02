"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether a media query matches, kept in step as the viewport changes.
 *
 * `fallback` is the answer before there is a browser to ask: the server's render and the
 * hydration pass that has to match it. Give a query in the unit its CSS twin uses (Tailwind's
 * breakpoints are rems), so the two switch at the same width even under a larger default font.
 */
export function useMediaQuery(query: string, fallback: boolean) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}
