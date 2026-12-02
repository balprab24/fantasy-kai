import { boardFigures, figureLabels, gamesLabel, type BoardRow, type Metric, type TierLetter } from "@/lib/board";
import { CompactRow } from "./CompactRow";
import { tierLabel, tierTitle } from "./TierHeader";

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
 * Each tier is a heading over its own list. Rows sit on the night ground (DESIGN.md); the
 * label band stays under the top bar while the list scrolls, as the table's does.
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
    <section aria-label="Player rankings" aria-busy={fetching} data-board="compact" className="relative">
      {/* What each figure is. The rows' own names say it to assistive technology. */}
      <div
        aria-hidden
        className="sticky top-[57px] z-10 grid h-6 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line bg-well pr-2 font-label text-[11px] font-semibold whitespace-nowrap text-mute"
      >
        <span />
        <span>Player</span>
        <span>
          <span className="text-ink">{labels.primary}</span> · {labels.secondary}
        </span>
      </div>
      {fetching && (
        <div aria-hidden className="absolute inset-x-4 top-6 z-20 h-0.5 overflow-hidden rounded-full">
          <div className="sweep h-full w-2/5 bg-energy" />
        </div>
      )}
      {groups.map((group) => (
        <div key={group.key}>
          {showTiers && (
            <h2
              title={tierTitle(group.rows.length, group.high, group.low, perGame)}
              className={`h-4 bg-well px-2 font-label text-[11px] leading-4 font-semibold ${group.letter === "S" ? "text-ki-text" : "text-ink"}`}
            >
              {tierLabel(group.letter)}
            </h2>
          )}
          <ol className="divide-y divide-line border-b border-line">
            {group.shown.map((row) => {
              const figures = boardFigures(row, metric);
              return (
                <CompactRow
                  key={row.playerId}
                  rank={row.rank}
                  name={row.name}
                  href={hrefFor(row.playerId)}
                  onOpen={() => onOpen(row.playerId)}
                  position={row.position}
                  posRank={row.posRank}
                  team={row.team}
                  meta={gamesLabel(row.gamesPlayed)}
                  primary={figures.primary}
                  secondary={figures.secondary}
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
