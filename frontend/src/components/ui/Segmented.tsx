"use client";

import { useId } from "react";

export interface Segment {
  value: string;
  label: React.ReactNode;
  title?: string;
}

/**
 * One choice out of a few that all stay in view, the chosen one raised. For a short list where
 * seeing the other options is the point: a position, a window, a view.
 *
 * Real radio inputs in a fieldset, not buttons with `aria-pressed`: the browser's own group gives
 * one Tab stop, arrow keys that move and choose, and a legend that names it.
 *
 * On a phone it fills the row and its segments share the width equally, 44px tall. `fill={false}`
 * keeps it as wide as its options, for one that shares its row with a label.
 */
export function Segmented({
  legend,
  options,
  value,
  onChange,
  fill = true,
  className = "",
}: {
  /** The group's name, for a screen reader; the options name themselves on screen. */
  legend: string;
  options: readonly Segment[];
  value: string | null;
  onChange: (value: string) => void;
  fill?: boolean;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={`min-w-0 ${fill ? "max-md:w-full" : ""} ${className}`}>
      <legend className="sr-only">{legend}</legend>
      <div className={`inline-flex max-w-full rounded-[10px] bg-tray p-[3px] ${fill ? "max-md:flex" : ""}`}>
        {options.map((option) => (
          <label key={option.value} title={option.title} className={`min-w-0 ${fill ? "max-md:flex-1" : ""}`}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className="flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-segment px-1.5 text-[15px] font-[480] whitespace-nowrap text-soft hover:transition-colors select-none peer-checked:bg-chosen peer-checked:font-[620] peer-checked:text-text peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lit hover:text-text md:h-[38px] md:px-3.5">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
