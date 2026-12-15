"use client";

import { useRouter } from "next/navigation";
import { profileLabel } from "@/lib/profiles";
import type { Position, ScoringProfile } from "@/lib/types";

const select = "h-8 min-w-0 rounded-control border border-line-strong bg-well px-1.5 text-[13px] text-ink";
const POSITIONS = ["ALL", "QB", "RB", "WR", "TE"] as const;

/**
 * /week's one strip: the ruleset, the name search and the position tabs. The season board's
 * controls (FilterBar) minus Season, Window and View, which mean nothing for one week's
 * projections, and with the same classes so the two strips read as one product. On a phone it is
 * two rows -- ruleset and search, then the five tabs -- because a tab is one tap where a menu is two.
 */
export function WeekControls({
  profiles,
  profileId,
  onProfile,
  position,
  onPosition,
  find,
  onFind,
}: {
  profiles: ScoringProfile[] | undefined;
  profileId: number | null;
  onProfile: (id: number) => void;
  position: Position | null;
  onPosition: (position: Position | null) => void;
  find: string;
  onFind: (find: string) => void;
}) {
  const router = useRouter();
  return (
    <div
      aria-label="Week controls"
      className="flex flex-wrap items-center gap-1.5 border-y border-line bg-surface px-1.5 py-1 sm:py-1.5"
    >
      <select
        aria-label="Scoring"
        className={`${select} w-32 shrink-0`}
        value={profileId ?? ""}
        disabled={!profiles}
        onChange={(e) => {
          if (e.currentTarget.value === "new-ruleset") {
            // Navigation, not a selection: keep the current label while leaving (as FilterBar).
            e.currentTarget.value = String(profileId ?? "");
            router.push("/profiles");
            return;
          }
          onProfile(Number(e.currentTarget.value));
        }}
      >
        {!profiles && <option value="">Scoring…</option>}
        {profiles?.map((p) => (
          <option key={p.id} value={p.id}>
            {profileLabel(p)}
          </option>
        ))}
        <option value="new-ruleset">+ New ruleset…</option>
      </select>
      <input
        aria-label="Find a player this week"
        placeholder="Find a player"
        value={find}
        onChange={(e) => onFind(e.target.value)}
        maxLength={60}
        type="search"
        className="h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-well px-2 text-[13px] text-ink placeholder:text-faint"
      />
      <div role="group" aria-label="Position" className="grid w-full grid-cols-5 gap-1 sm:flex sm:w-auto">
        {POSITIONS.map((p) => {
          const active = (position ?? "ALL") === p;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={active}
              onClick={() => onPosition(p === "ALL" ? null : p)}
              className={`h-8 rounded-control px-3 text-[13px] ${active ? "bg-lift font-semibold text-ink" : "text-mute hover:bg-well"}`}
            >
              {p === "ALL" ? "All" : p}
            </button>
          );
        })}
      </div>
    </div>
  );
}
