"use client";

import { THEMES, nextTheme } from "@/lib/theme";
import { useTheme } from "@/lib/useTheme";
import { Segmented } from "./Segmented";

/**
 * Dark, Light or Auto, at the end of every header. One narrower than a laptop's has room for one of the three:
 * there it is a button that says which one is on and moves to the next.
 */
export function ThemeSwitch({ className = "" }: { className?: string }) {
  const [theme, choose] = useTheme();
  // Until the browser answers there is nothing true to say, and the place is kept for it.
  const now = theme ?? "dark";
  const label = THEMES.find((t) => t.value === now)!.label;
  const next = THEMES.find((t) => t.value === nextTheme(now))!.label;
  return (
    <div className={`${className} ${theme === null ? "invisible" : ""}`}>
      <Segmented legend="Theme" options={THEMES} value={theme} onChange={(value) => choose(value as typeof now)} size="small" className="max-lg:hidden" />
      <button
        type="button"
        onClick={() => choose(nextTheme(now))}
        aria-label={`Theme: ${label}. Change to ${next}`}
        className="h-11 min-w-14 rounded-control text-[15px] text-soft hover:text-lit hover:transition-colors lg:hidden"
      >
        <span className="inline-flex h-[34px] min-w-14 items-center justify-center rounded-segment bg-tray px-3 font-[560] text-text">{label}</span>
      </button>
    </div>
  );
}
