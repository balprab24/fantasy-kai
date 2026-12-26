import { boardFigures, figureLabels, gamesLabel, type BoardRow, type Metric, type TierLetter } from "@/lib/board";
import { teamNickname } from "@/lib/teams";
import { CompactRow } from "./CompactRow";
import { TIER_HEADING, tierLabel, tierRange } from "./TierHeader";

/** A tier of the board as `RankingsBoard` groups it: every row, and the ones search leaves. */
export interface CompactGroup {
  key: string;
  letter: TierLetter | null;
  rows: BoardRow[];
  shown: BoardRow[];
  high: number;
  low: number;
}

/**
 * The board below md: the same rows, tiers, search and movement as the table, drawn as
 * ordered lists of `CompactRow`s so the two numbers people come for -- points and per game --
 * are on screen at 360px with nothing to scroll sideways. Overview's weeks and Usage's counts
 * are not here; that detail lives on the player page.
 *
 * Each tier is a heading over its own list. Rows sit on the page's own ground (DESIGN.md); the
 * label band stays at the top of the screen while the list scrolls, as the table's does.
 */
export function CompactList({
  groups,
  showTiers,
  metric,
  showMove,
  baseline,
  delta,
  hrefFor,
  onOpen,
  openPlayerId,
  fetching,
}: {
  groups: CompactGroup[];
  showTiers: boolean;
  metric: Metric;
  /** Whether there is a previous ruleset to measure movement against. */
  showMove: boolean;
  /** How many rows the previous ruleset's board had loaded. */
  baseline: number;
  delta: (row: BoardRow) => number | null;
  hrefFor: (playerId: number) => string;
  onOpen: (playerId: number) => void;
  openPlayerId: number | null;
  fetching: boolean;
}) {
  const labels = figureLabels(metric);
  const perGame = metric === "pointsPerGame";
  return (
    <section aria-label="Player rankings" aria-busy={fetching} data-board="compact">
      {/* What each figure is. The rows' own names say it to assistive technology. */}
      <div
        aria-hidden
        className="sticky top-0 z-10 grid h-9 grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-x-2.5 border-b border-line bg-night text-[14px] whitespace-nowrap text-mute"
      >
        <span>#</span>
        <span>{fetching ? "Scoring…" : "Player"}</span>
        <span>
          <span className="text-text">{labels.primary}</span> · {labels.secondary}
        </span>
      </div>
      {groups.map((group) => (
        <div key={group.key}>
          {showTiers && (
            <div className="flex flex-wrap items-baseline gap-x-2.5 border-b border-line pt-6 pb-2.5">
              <h2 className={TIER_HEADING}>{tierLabel(group.letter)}</h2>
              <p className="type-small text-mute">{tierRange(group.rows.length, group.high, group.low, perGame)}</p>
            </div>
          )}
          <ol className="divide-y divide-line border-b border-line">
            {group.shown.map((row) => {
              const figures = boardFigures(row, metric);
              const team = row.team === null ? null : teamNickname(row.team);
              return (
                <CompactRow
                  key={row.playerId}
                  rank={row.rank}
                  name={row.name}
                  href={hrefFor(row.playerId)}
                  onOpen={() => onOpen(row.playerId)}
                  position={row.position}
                  posRank={row.posRank}
                  team={team}
                  line={`${team ?? "No team"}, ${gamesLabel(row.gamesPlayed)}`}
                  primary={figures.primary}
                  secondary={figures.secondary}
                  share={row.share}
                  move={showMove ? { delta: delta(row), baseline } : null}
                  open={row.playerId === openPlayerId}
                />
              );
            })}
          </ol>
        </div>
      ))}
    </section>
  );
}
