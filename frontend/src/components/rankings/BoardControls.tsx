import { SCOPES, WEEK_COLUMNS, isPick, type BoardPosition, type BoardState, type WeekColumns } from "@/lib/boardParams";
import { currentSeason, seasons } from "@/lib/season";
import type { Scope, ScoringProfile } from "@/lib/types";
import { FIELD } from "../ui/buttons";
import { Icon } from "../ui/Icon";
import { PageBar } from "../ui/PageBar";
import { ScoringSelect } from "../ui/ScoringLink";
import { Segmented } from "../ui/Segmented";
import { MethodButton } from "./Method";

const POSITIONS = ["ALL", "QB", "RB", "WR", "TE"].map((p) => ({ value: p, label: p === "ALL" ? "All" : p }));
/** Nobody projects these two for a season, so they are on the week's board alone. */
const WEEK_POSITIONS = [...POSITIONS, { value: "K", label: "K", title: "Kickers" }, { value: "DEF", label: "DEF", title: "Defenses" }];

const COLUMN_NAMES: Record<WeekColumns, string> = { overview: "Overview", reasons: "Reasons", advanced: "Advanced", weeks: "Weeks" };
const COLUMNS = WEEK_COLUMNS.map((value) => ({ value, label: COLUMN_NAMES[value] }));

const SCOPE_NAMES: Record<Scope, string> = { season: "Season", per_game: "Per game", last4: "Last 4" };
const SCOPE_OPTIONS = SCOPES.map((value) => ({ value, label: SCOPE_NAMES[value] }));
const VIEWS = [
  { value: "overview", label: "Weeks" },
  { value: "usage", label: "Usage" },
];

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 px-1 md:min-h-10 touch:min-h-11 text-[15px] text-soft hover:text-text lap:min-h-control lap:gap-2 lap:px-0.5 lap:text-note">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-[17px] lap:size-[15px]" />
      {label}
    </label>
  );
}

/**
 * Everything the list can be asked for, in one row where it fits: the week or a season, the position, which figures
 * are the columns, who is left out, the scoring, and a name. What is asked for is in the address, all but the tiers.
 *
 * On a phone the page's name and the columns go: there is one column, and the panel has the rest.
 */
export function BoardControls({ state, week, write, profiles, profileId, onProfile, find, onFind, tiers, onTiers }: {
  state: BoardState;
  /** The week the list is of; null until it is known. */
  week: number | null;
  write: (change: Partial<BoardState>) => void;
  profiles: readonly ScoringProfile[] | undefined;
  profileId: number | null;
  onProfile: (id: number) => void;
  find: string;
  onFind: (find: string) => void;
  tiers: boolean;
  onTiers: (tiers: boolean) => void;
}) {
  const onWeek = state.board === "week";
  const now = currentSeason();
  // The columns are another board's, so what this one was sorted by is not one of them.
  const toSeason = (season: number) => write({ board: "season", season, ...(onWeek ? { sort: "points" } : {}) });
  const shownSeason = onWeek ? now : state.season;
  return (
    <PageBar title="Rankings">
      <Segmented
        legend="Week or season"
        fill={false}
        options={[
          { value: "week", label: week === null ? "This week" : `Week ${week}` },
          { value: "season", label: String(shownSeason) },
        ]}
        value={state.board}
        onChange={(value) => (value === "week" ? write({ board: "week", sort: "points" }) : toSeason(now))}
      >
        <span className="relative flex w-8 lap:w-press items-center justify-center rounded-segment text-mute has-focus-visible:outline-2 has-focus-visible:-outline-offset-1 has-focus-visible:outline-lit hover:text-lit">
          <Icon name="chevronDown" size={14} />
          {/* The browser's own list over the arrow: every season, this one too, for the way back from an earlier one. */}
          <select
            aria-label="Another season"
            value={onWeek ? "" : state.season}
            onChange={(e) => toSeason(Number(e.target.value))}
            className="absolute inset-0 w-full cursor-pointer bg-board text-[16px] text-text opacity-0"
          >
            {onWeek && <option value="">Pick a season</option>}
            {seasons().map((y) => (
              <option key={y} value={y}>
                {y} season
              </option>
            ))}
          </select>
        </span>
      </Segmented>
      <Segmented
        legend="Position"
        className="max-md:order-2"
        options={onWeek ? WEEK_POSITIONS : POSITIONS}
        value={state.position ?? "ALL"}
        onChange={(p) => write({ position: p === "ALL" ? null : (p as BoardPosition) })}
      />
      {onWeek ? (
        !isPick(state.position) && (
          <Segmented
            legend="Columns"
            className="max-md:hidden"
            options={COLUMNS}
            value={state.columns}
            onChange={(c) => write({ columns: c as WeekColumns, sort: "points" })}
          />
        )
      ) : (
        <>
          <Segmented legend="Points from" className="max-md:order-3" options={SCOPE_OPTIONS} value={state.scope} onChange={(s) => write({ scope: s as Scope, sort: "points" })} />
          <Segmented
            legend="Columns"
            className="max-md:hidden"
            options={VIEWS}
            value={state.view ?? "overview"}
            onChange={(v) => write({ view: v as "overview" | "usage", sort: "points" })}
          />
        </>
      )}
      <div className="max-md:order-4">
        {onWeek ? (
          <Check label="Still to play" checked={state.left} onChange={(left) => write({ left })} />
        ) : (
          <Check label="Tiers" checked={tiers} onChange={onTiers} />
        )}
      </div>
      <div className="contents md:ml-auto md:flex md:gap-2 lap:gap-[9px]">
        <div className="flex gap-1 max-md:order-5 max-md:ml-auto lap:gap-0.5">
          <ScoringSelect profiles={profiles} profileId={profileId} onProfile={onProfile} className="w-[150px] md:[&>select]:h-10 touch:[&>select]:h-11 lap:w-[112px] lap:full:w-[150px] lap:[&>select]:h-control" />
          <MethodButton />
        </div>
        <input
          type="search"
          aria-label="Find a player in this list"
          placeholder="Find a player"
          value={find}
          onChange={(e) => onFind(e.target.value)}
          maxLength={60}
          className={`${FIELD} max-md:order-1 max-md:w-0 max-md:flex-1 md:h-10 touch:h-11 md:w-[210px] lap:h-control lap:w-[122px] lap:full:w-[210px]`}
        />
      </div>
    </PageBar>
  );
}
