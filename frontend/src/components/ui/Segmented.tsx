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
 * On a phone it fills the row and its segments share the width equally. The tray is 44px tall there, and
 * all of it can be pressed, as it is on a laptop, where it is 34px. `fill={false}` keeps it as wide as its options, for one that shares its row.
 */
export function Segmented({
  legend,
  options,
  value,
  onChange,
  fill = true,
  size = "row",
  className = "",
  children,
}: {
  /** The group's name, for a screen reader; the options name themselves on screen. */
  legend: string;
  options: readonly Segment[];
  value: string | null;
  onChange: (value: string) => void;
  fill?: boolean;
  /** `small` is a header's, which has less height to give than a row of controls. */
  size?: "row" | "small";
  className?: string;
  /** Inside the tray, after the options: a way to more of them. */
  children?: React.ReactNode;
}) {
  const name = useId();
  return (
    <fieldset className={`min-w-0 ${fill ? "max-md:w-full" : ""} ${className}`}>
      <legend className="sr-only">{legend}</legend>
      <div className={`inline-flex max-w-full rounded-[10px] bg-tray px-[3px] ${fill ? "max-md:flex" : ""}`}>
        {options.map((option) => (
          <label key={option.value} title={option.title} className={`min-w-0 cursor-pointer py-[3px] ${fill ? "max-md:flex-1" : ""}`}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className={`flex min-w-10 items-center justify-center rounded-segment px-1.5 text-[15px] lap:text-note whitespace-nowrap text-soft hover:transition-colors select-none peer-checked:bg-chosen peer-checked:font-semibold peer-checked:text-text peer-checked:shadow-lift peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-1 peer-focus-visible:outline-lit hover:text-text md:px-[13px] touch:h-[38px] lap:h-press lap:px-2 lap:full:px-2.5 ${size === "small" ? "h-[30px]" : "h-[38px] md:h-[34px]"}`}>
              {option.label}
            </span>
          </label>
        ))}
        {children}
      </div>
    </fieldset>
  );
}
