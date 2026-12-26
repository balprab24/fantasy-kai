"use client";

import { useId } from "react";
import { profileCaption, profileLabel } from "@/lib/profiles";
import type { ScoringProfile } from "@/lib/types";

/**
 * Every ruleset you can score against, each saying what it pays a catch -- the one thing the presets
 * disagree on -- so the choice explains itself.
 *
 * Points are never stored; they are computed per request against whichever
 * ruleset is chosen here, which is why switching re-orders a board instead of
 * filtering it. A row of radios rather than a dropdown, because comparing the
 * options is the point, and real radio inputs inside a fieldset rather than
 * buttons with `role="radio"`: the native group gives one Tab stop and arrow
 * keys that move and select, for free.
 *
 * It sits in the page's one panel, so the chosen one is on `raise`.
 */
export function FormatBar({
  profiles,
  selected,
  onSelect,
  legend = "Scoring",
  className = "",
}: {
  profiles: readonly ScoringProfile[];
  selected: number | null;
  onSelect: (id: number) => void;
  legend?: string;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={`min-w-0 ${className}`}>
      <legend className="sr-only">{legend}</legend>
      <div className="-mx-3 grid gap-0.5">
        {profiles.map((p) => (
          <label key={p.id} className="min-w-0">
            <input
              type="radio"
              name={name}
              value={p.id}
              checked={p.id === selected}
              onChange={() => onSelect(p.id)}
              className="peer sr-only"
            />
            <span className="group flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-control px-3 py-1.5 text-soft hover:transition-colors select-none peer-checked:bg-raise peer-checked:font-[620] peer-checked:text-text peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-lit hover:text-text">
              <span className="min-w-0 truncate">{profileLabel(p)}</span>
              <span className="shrink-0 type-small font-[420] text-mute">{profileCaption(p)}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
