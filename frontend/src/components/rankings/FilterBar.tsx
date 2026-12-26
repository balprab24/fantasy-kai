"use client";

import { useRouter } from "next/navigation";
import { profileLabel } from "@/lib/profiles";
import { seasons } from "@/lib/season";
import type { Position, Scope, ScoringProfile } from "@/lib/types";
import { BUTTON_SECONDARY, FIELD } from "../ui/buttons";
import { Icon } from "../ui/Icon";
import { SeasonSelect } from "../ui/SeasonSelect";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";

export const SCOPES: { value: Scope; label: string }[] = [
  { value: "season", label: "Season" },
  { value: "per_game", label: "Per game" },
  { value: "last4", label: "Last 4" },
];

const POSITIONS = ["ALL", "QB", "RB", "WR", "TE"].map((p) => ({ value: p, label: p === "ALL" ? "All" : p }));

/**
 * The board's controls: the position in segments, because its other choices are worth seeing, and
 * the rest in native menus. One row where it fits; on a phone, three.
 */
export function FilterBar({ profiles, profileId, onProfile, view, onView, season, onSeason,
  scope, onScope, position, onPosition, find, onFind, filtersOpen, onFilters }: {
  profiles: ScoringProfile[] | undefined; profileId: number | null; onProfile: (id: number) => void;
  view: "overview" | "usage"; onView: (view: "overview" | "usage") => void;
  season: number; onSeason: (season: number) => void;
  scope: Scope; onScope: (scope: Scope) => void;
  position: Position | null; onPosition: (position: Position | null) => void;
  find: string; onFind: (find: string) => void; filtersOpen: boolean; onFilters: () => void;
}) {
  const router = useRouter();

  return (
    <div role="group" aria-label="Board controls" className="flex flex-wrap items-center gap-2 md:gap-2.5">
      <Segmented
        legend="Position"
        options={POSITIONS}
        value={position ?? "ALL"}
        onChange={(p) => onPosition(p === "ALL" ? null : (p as Position))}
      />
      {/* Below md the View menu is hidden -- a phone's row shows neither Overview's weeks nor
          Usage's counts; that detail lives on the player page -- so the phone grid has three
          tracks. From md the strip is a flex row and the grid template does not apply. */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_92px_minmax(0,1fr)] gap-2 max-md:w-full md:flex md:gap-2.5">
        <Select label="Scoring" className="md:w-40" value={profileId ?? ""} disabled={!profiles} onChange={(e) => {
          if (e.currentTarget.value === "new-ruleset") {
            // This is navigation, not a profile selection. Keep the current label while leaving.
            e.currentTarget.value = String(profileId ?? "");
            router.push("/profiles");
            return;
          }
          onProfile(Number(e.currentTarget.value));
        }}>
          {!profiles && <option value="">Scoring…</option>}
          {profiles?.map((p) => <option key={p.id} value={p.id}>{profileLabel(p)}</option>)}
          <option value="new-ruleset">+ New ruleset…</option>
        </Select>
        <Select label="View" className="max-md:hidden" value={view} onChange={(e) => onView(e.target.value as "overview" | "usage")}>
          <option value="overview">Overview</option>
          <option value="usage">Usage</option>
        </Select>
        <SeasonSelect value={season} options={seasons()} onChange={onSeason} />
        <Select label="Window" value={scope} onChange={(e) => onScope(e.target.value as Scope)}>
          {SCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </div>
      <div className="flex min-w-0 flex-1 gap-2 max-md:basis-full md:min-w-[300px] md:gap-2.5">
        <input
          type="search"
          aria-label="Find a player on this board"
          placeholder="Find a player"
          value={find}
          onChange={(e) => onFind(e.target.value)}
          maxLength={60}
          className={`${FIELD} flex-1`}
        />
        <button type="button" aria-expanded={filtersOpen} aria-controls="board-options" onClick={onFilters} className={BUTTON_SECONDARY}>
          <Icon name="scoring" size={18} />
          Filters
        </button>
      </div>
    </div>
  );
}
