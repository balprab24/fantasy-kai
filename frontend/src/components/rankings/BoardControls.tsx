import type { BoardState, WeekSort } from "@/lib/boardParams";
import { seasons } from "@/lib/season";
import type { Position, Scope } from "@/lib/types";
import { FIELD } from "../ui/buttons";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";

const POSITIONS = ["ALL", "QB", "RB", "WR", "TE"].map((p) => ({ value: p, label: p === "ALL" ? "All" : p }));
const SORTS: { value: WeekSort; label: string }[] = [
  { value: "points", label: "Points" },
  { value: "up", label: "Up most" },
  { value: "down", label: "Down most" },
];
const SCOPES: { value: Scope; label: string }[] = [
  { value: "season", label: "Season" },
  { value: "per_game", label: "Per game" },
  { value: "last4", label: "Last 4" },
];

/**
 * Both boards' controls, in one row where it fits and three on a phone: the position, what the list is
 * sorted by, which week or season it is, and the name search. A season has two more, its figures and
 * its tiers.
 */
export function BoardControls({
  state,
  write,
  find,
  onFind,
  tiers,
  onTiers,
}: {
  state: BoardState;
  write: (change: Partial<BoardState>) => void;
  find: string;
  onFind: (find: string) => void;
  tiers: boolean;
  onTiers: (tiers: boolean) => void;
}) {
  const week = state.board === "week";
  return (
    <div role="group" aria-label="Board controls" className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
      <Segmented
        legend="Position"
        options={POSITIONS}
        value={state.position ?? "ALL"}
        onChange={(p) => write({ position: p === "ALL" ? null : (p as Position) })}
      />
      {week ? (
        <Segmented legend="Sort by" options={SORTS} value={state.sort} onChange={(s) => write({ sort: s as WeekSort })} />
      ) : (
        <Segmented legend="Points from" options={SCOPES} value={state.scope} onChange={(s) => write({ scope: s as Scope })} />
      )}
      {!week && (
        <>
          {/* A phone's row has no room for either view's columns; his own page has those figures. */}
          <Select
            label="View"
            className="max-lg:hidden"
            value={state.view ?? "overview"}
            onChange={(e) => write({ view: e.target.value as "overview" | "usage" })}
          >
            <option value="overview">By week</option>
            <option value="usage">Usage</option>
          </Select>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] text-soft max-md:order-last hover:text-text">
            <input type="checkbox" checked={tiers} onChange={(e) => onTiers(e.target.checked)} className="size-[18px]" />
            Tiers
          </label>
        </>
      )}
      <div className="flex gap-2.5 max-md:w-full md:ml-auto">
        <Select
          label="Week or season"
          className="shrink-0"
          value={week ? "week" : state.season}
          onChange={(e) =>
            write(e.target.value === "week" ? { board: "week" } : { board: "season", season: Number(e.target.value) })
          }
        >
          <option value="week">This week</option>
          {seasons().map((y) => (
            <option key={y} value={y}>
              {y} season
            </option>
          ))}
        </Select>
        <input
          type="search"
          aria-label="Find in this list"
          placeholder="Find in this list"
          value={find}
          onChange={(e) => onFind(e.target.value)}
          maxLength={60}
          className={`${FIELD} max-md:flex-1 md:w-[230px]`}
        />
      </div>
    </div>
  );
}
