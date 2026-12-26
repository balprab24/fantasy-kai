"use client";

import { Select } from "./Select";

/**
 * The season. A select rather than segments: seasons are navigation, not a comparison, and seven of
 * them would fill a phone's screen before a single number.
 */
export function SeasonSelect({
  value,
  options,
  onChange,
  label = "Season",
  className = "",
}: {
  value: number;
  /** Newest first. */
  options: readonly number[];
  onChange: (season: number) => void;
  label?: string;
  className?: string;
}) {
  return (
    <Select label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} className={className}>
      {options.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </Select>
  );
}
