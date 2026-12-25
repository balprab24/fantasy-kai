import { formatPoints } from "@/lib/board";
import { nameMatches, searchKey } from "@/lib/nameSearch";
import { matchup } from "@/lib/teams";
import type { InjuredPlayer, ProjectionRow } from "@/lib/types";
import { changeOf, changesOf, printed, rowStatus, signed, usualOf, weekWords, type ChangeCell } from "@/lib/weekChanges";
import { StatusMessage } from "../ui/StatusMessage";
import { BoardLabels, BoardRow, NoFigure, type Column } from "./BoardRow";
import { ShowMore } from "./ShowMore";

const COLUMNS: Column[] = [
  { key: "usual", label: "Usually", title: "What he usually scores: recent games count most", width: "62px" },
  { key: "line", label: "Line", title: "What the betting line says his team should score, against lately", width: "62px" },
  { key: "weather", label: "Weather", width: "74px" },
  { key: "injuries", label: "Injuries", title: "A first game back, or a teammate who is out", width: "74px" },
];

/** The points that fill a beam, unless somebody is due more. */
const FULL = 30;

function figure(cell: ChangeCell) {
  if (cell === null) return null;
  if ("skipped" in cell) return <NoFigure title={cell.skipped} />;
  const gained = printed(cell.points) > 0;
  return <span className={gained ? "text-lit" : ""}>{signed(cell.points)}</span>;
}

/**
 * This week, one row a player: what he usually scores, what the betting line, the weather and injuries
 * did to it, and what that comes to. The beam says the same thing in light. `rows` are in the order to
 * show them, and a player keeps his place in it while a search narrows the list.
 */
export function WeekChanges({
  rows,
  week,
  hurt,
  find,
  shown,
  onMore,
  onClear,
  stale,
  fetching,
  hrefFor,
  onOpen,
  openPlayerId,
}: {
  rows: readonly ProjectionRow[];
  week: number | null;
  /** By player id; empty while the injuries load, and if they don't. */
  hurt: ReadonlyMap<number, InjuredPlayer>;
  find: string;
  shown: number;
  onMore: () => void;
  onClear: () => void;
  /** These are the last ruleset's rows, and the next are on their way. */
  stale: boolean;
  fetching: boolean;
  hrefFor: (playerId: number) => string;
  onOpen: (playerId: number, sequence: { playerId: number; name: string; rank: number }[]) => void;
  openPlayerId: number | null;
}) {
  const needle = searchKey(find);
  const placed = rows.map((row, i) => ({ row, place: i + 1 }));
  const matching = needle ? placed.filter(({ row }) => nameMatches(row.name, needle)) : placed;
  if (matching.length === 0) {
    return (
      <StatusMessage
        tone="info"
        title={needle ? "Nobody by that name is projected this week." : "Nobody at this position is projected this week."}
        action={{ label: "Clear position and search", onClick: onClear }}
      />
    );
  }
  const max = Math.max(FULL, ...rows.map((r) => Math.max(r.points, usualOf(r))));
  const sequence = matching.map(({ row, place }) => ({ playerId: row.playerId, name: row.name, rank: place }));

  return (
    <div aria-busy={fetching} className={`transition-opacity duration-200 ${stale ? "opacity-60" : ""}`}>
      <BoardLabels columns={COLUMNS} total={week === null ? "Points" : `Week ${week}`} busy={stale} />
      <ol>
        {matching.slice(0, shown).map(({ row, place }) => {
          const changes = changesOf(row);
          const change = changeOf(row);
          const status = rowStatus(row, hurt.get(row.playerId));
          return (
            <BoardRow
              key={row.playerId}
              place={place}
              name={row.name}
              position={row.position}
              team={row.team}
              line={
                <>
                  {matchup(row.opponent, row.home)}
                  {status && <span className="text-soft">. {status}</span>}
                </>
              }
              words={weekWords(row, place, status)}
              href={hrefFor(row.playerId)}
              onOpen={() => onOpen(row.playerId, sequence)}
              open={row.playerId === openPlayerId}
              beam={{ value: row.points, usual: usualOf(row), max }}
              columns={COLUMNS}
              figures={[formatPoints(usualOf(row)), figure(changes.line), figure(changes.weather), figure(changes.injuries)]}
              aside={change === 0 ? null : <span className={change > 0 ? "text-lit" : ""}>{signed(change)}</span>}
              total={formatPoints(row.points)}
            />
          );
        })}
      </ol>
      <ShowMore shown={Math.min(shown, matching.length)} total={matching.length} onMore={onMore} />
    </div>
  );
}
