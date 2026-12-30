"use client";

import { THEMES } from "@/lib/theme";
import { useTheme } from "@/lib/useTheme";

/**
 * Dark, Light or Auto: in the header where it has room for all three, and on the More page where it hasn't
 * (`className` says which). Three buttons, and the one that is on says so. They look like a row of segments
 * (`Segmented`), and a press is a choice about this browser, not about what the page shows.
 */
export function ThemeSwitch({ className = "" }: { className?: string }) {
  const [theme, choose] = useTheme();
  return (
    // Until the browser answers there is nothing true to say, and the place is kept for it.
    <div role="group" aria-label="Theme" className={`inline-flex flex-none rounded-[10px] bg-tray px-[3px] ${className} ${theme === null ? "invisible" : ""}`}>
      {THEMES.map(({ value, label }) => (
        <button key={value} type="button" aria-pressed={value === theme} onClick={() => choose(value)} className="group cursor-pointer py-[3px] focus-visible:-outline-offset-1">
          <span className="flex h-[38px] items-center rounded-segment px-[13px] text-[15px] text-soft group-hover:text-text group-aria-pressed:bg-chosen group-aria-pressed:font-semibold group-aria-pressed:text-text group-aria-pressed:shadow-lift hover:transition-colors lg:h-[30px] touch:h-[38px] lap:h-6 lap:px-2.5 lap:text-note">
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}
