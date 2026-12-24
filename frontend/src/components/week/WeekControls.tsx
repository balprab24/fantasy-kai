"use client";

import { useRouter } from "next/navigation";
import { FIELD } from "@/components/ui/buttons";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { profileLabel } from "@/lib/profiles";
import type { Position, ScoringProfile } from "@/lib/types";

const POSITIONS = ["ALL", "QB", "RB", "WR", "TE"].map((p) => ({ value: p, label: p === "ALL" ? "All" : p }));

/**
 * /week's controls: the position, the ruleset and the name search. The season board's (FilterBar)
 * minus Season, Window and View, which mean nothing for one week's projections, in the same pieces
 * so the two read as one product. On a phone it is two rows -- the five positions, then ruleset and
 * search -- because a segment is one tap where a menu is two.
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
    <div role="group" aria-label="Week controls" className="flex flex-wrap items-center gap-2 md:gap-2.5">
      <Segmented
        legend="Position"
        options={POSITIONS}
        value={position ?? "ALL"}
        onChange={(p) => onPosition(p === "ALL" ? null : (p as Position))}
      />
      <div className="flex min-w-0 flex-1 gap-2 max-md:basis-full md:gap-2.5">
        <Select
          label="Scoring"
          className="w-36 shrink-0 md:w-40"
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
        </Select>
        <input
          aria-label="Find a player this week"
          placeholder="Find a player"
          value={find}
          onChange={(e) => onFind(e.target.value)}
          maxLength={60}
          type="search"
          className={`${FIELD} flex-1`}
        />
      </div>
    </div>
  );
}
