import { figureLabels, formatPoints, type TierLetter } from "@/lib/board";
import { COL, columnCount } from "./BoardColumns";

/** A tier's name, as its separator says it: on the table and on the phone's list alike. */
export function tierLabel(letter: TierLetter | null) {
  return letter ? `Tier ${letter}` : "Remaining players";
}

/** A tier's size and range, beside its name: "4 players, 340.1 to 322.0 points". */
export function tierRange(count: number, high: number, low: number, perGame: boolean) {
  const span = count === 1 ? formatPoints(high) : `${formatPoints(high)} to ${formatPoints(low)}`;
  return `${count} ${count === 1 ? "player" : "players"}, ${span} ${perGame ? "points a game" : "points"}`;
}

/** The type both tier headings share, on the table and on the phone's list. */
export const TIER_HEADING = "text-[19px] leading-6 font-semibold tracking-[-0.015em] [font-stretch:118%]";

/** Tier separators identify the row group; column names live in the sticky header. */
export function TierHeader({ letter, count, high, low, perGame, showMove, view }: {
  letter: TierLetter | null; count: number; high: number; low: number;
  perGame: boolean; showMove: boolean; view: "overview" | "usage";
}) {
  return (
    <tr>
      <th scope="rowgroup" colSpan={columnCount(view, showMove)} className="pt-7 pb-2.5 text-left font-normal">
        <span className="sticky left-0 inline-flex items-baseline gap-3 whitespace-nowrap">
          <span className={TIER_HEADING}>{tierLabel(letter)}</span>
          <span className="type-small text-mute">{tierRange(count, high, low, perGame)}</span>
        </span>
      </th>
    </tr>
  );
}

/** Used visually in the sticky band and semantically in the body table's hidden thead. */
export function ColumnHeaders({ perGame, showMove, view, busy = false }: {
  perGame: boolean; showMove: boolean; view: "overview" | "usage";
  /** The visible band says so while the next board is being scored. */
  busy?: boolean;
}) {
  const labels = figureLabels(perGame ? "pointsPerGame" : "points");
  return (
    <tr className="text-[14px] leading-[18px] whitespace-nowrap text-mute [&>th]:h-10 [&>th]:font-[420]">
      <th scope="col" className={COL.rank} aria-label="Rank">#</th>
      <th scope="col" className={COL.player}>{busy ? "Scoring…" : "Player"}</th>
      <th scope="col" className={COL.primary}>{labels.primary}</th>
      <th scope="col" className={COL.secondary}>{labels.secondary}</th>
      <th scope="col" className={COL.recent} title="Points per game over the last four league weeks">Recent</th>
      <th scope="col" className={COL.form} title="Recent points per game minus season points per game">Form ±</th>
      {view === "usage" ? (
        <>
          <th scope="col" className={COL.usage} title="Pass attempts in the selected window">Pass att</th>
          <th scope="col" className={COL.usage} title="Carries in the selected window">Carries</th>
          <th scope="col" className={COL.usage} title="Targets in the selected window">Targets</th>
        </>
      ) : <th scope="col" className={COL.detail}>Last 4 weeks, oldest first</th>}
      {showMove && <th scope="col" className={COL.move}>Move</th>}
    </tr>
  );
}
