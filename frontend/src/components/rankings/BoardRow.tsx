import Link from "next/link";
import type { ReactNode } from "react";
import { positionHue } from "@/lib/positions";
import { teamNickname } from "@/lib/teams";
import { Beam } from "../ui/Beam";
import { Skeleton } from "../ui/StatusMessage";

/** A figure's column: its label over the list and its width from lg. */
export interface Column {
  key: string;
  label: string;
  title?: string;
  width: string;
}

/**
 * One grid for the labels and every row under them, from lg: the place, who he is, his beam, the
 * figures, and the number the list is about. The figures' tracks come from the board, because this
 * week's and a season's are not the same ones.
 */
function tracks(columns: readonly Column[]) {
  return { "--tracks": `34px minmax(0,1.25fr) minmax(0,1fr) ${columns.map((c) => c.width).join(" ")} 74px` } as React.CSSProperties;
}

const GRID = "lg:grid lg:grid-cols-[var(--tracks)] lg:gap-x-3 xl:gap-x-[22px]";

/**
 * The columns' names, from lg, which stay at the top of the screen while the list scrolls. A phone's
 * row has two figures and says them itself. Every row reads its figures out by name, so these are
 * hidden from a screen reader.
 */
export function BoardLabels({ columns, total, busy = false }: { columns: readonly Column[]; total: string; busy?: boolean }) {
  return (
    <div
      aria-hidden
      style={tracks(columns)}
      className={`sticky top-0 z-10 bg-night pt-2.5 pb-2.5 text-[14px] leading-[18px] whitespace-nowrap text-mute max-lg:hidden ${GRID}`}
    >
      <span />
      <span>{busy ? "Scoring…" : ""}</span>
      <span />
      {columns.map((c) => (
        <span key={c.key} title={c.title} className="text-right">
          {c.label}
        </span>
      ))}
      <span className="text-right">{total}</span>
    </div>
  );
}

/**
 * One player on a board: a line, not a card, the whole of it one link and one Tab stop.
 *
 *   from lg   place | name, POS, team | beam | figures ... | total
 *                   | second line     |
 *   below     place | name POS          aside | total
 *                   | second line
 *                   | beam
 *
 * It opens the player over the board (an intercepted route), so `scroll={false}`: the board stays
 * exactly where it is underneath. Never a `router.replace` or `history.replaceState` here;
 * docs/development.md has what those do to the interception. `open` marks the player whose view is
 * open, so closing it lands the eye where it left.
 *
 * Its name to a screen reader is the row in words, from the caller, who knows what the figures are.
 */
export function BoardRow({
  place,
  name,
  position,
  posRank = null,
  team,
  join = " ",
  line,
  words,
  href,
  onOpen,
  open = false,
  beam,
  columns,
  figures,
  aside,
  total,
}: {
  place: number;
  name: string;
  position: string;
  posRank?: number | null;
  team: string | null;
  /** Between the team and `line`, on a phone. */
  join?: string;
  /** After the team on a phone, and alone from lg, where the team stands beside the name. */
  line: ReactNode;
  words: string;
  href: string;
  /** Called as the link is followed, so the board can note its place. */
  onOpen: () => void;
  open?: boolean;
  beam: { value: number; max: number; usual?: number | null };
  columns: readonly Column[];
  /** One for each column, in order. */
  figures: readonly ReactNode[];
  /** The one figure a phone has room for beside the total. */
  aside: ReactNode;
  total: string;
}) {
  const teamName = team === null ? "No team" : teamNickname(team);
  return (
    <li data-player-row className="border-t border-line">
      <Link
        href={href}
        onClick={onOpen}
        scroll={false}
        aria-label={words}
        aria-current={open || undefined}
        style={tracks(columns)}
        className={`-mx-3 grid grid-cols-[26px_minmax(0,1fr)_auto_minmax(38px,auto)] gap-x-2.5 rounded-row px-3 pt-[11px] pb-[13px] duration-150 hover:bg-hover hover:transition-colors focus-visible:-outline-offset-2 active:bg-board lg:h-[61px] lg:content-center lg:py-0 ${GRID} ${open ? "bg-board" : ""}`}
      >
        <span aria-hidden className="self-baseline text-[14.5px] leading-6 text-mute lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-center lg:text-[15px]">
          {place}
        </span>
        <span aria-hidden className="col-start-2 row-start-1 truncate text-[17px] leading-6 font-[580] lg:leading-[22px]">
          {name}
          <span className="ml-2 text-[14px] font-[420] text-mute">
            {position}
            {posRank}
            <span className="max-lg:hidden">, {teamName}</span>
          </span>
        </span>
        <span aria-hidden className="col-start-2 -col-end-1 row-start-2 mt-px mb-2 truncate text-[14.5px] leading-5 text-mute lg:col-end-auto lg:m-0">
          <span className="lg:hidden">{teamName + join}</span>
          {line}
        </span>
        <span aria-hidden className="col-start-2 -col-end-1 row-start-3 lg:col-start-3 lg:col-end-auto lg:row-span-2 lg:row-start-1 lg:self-center">
          <Beam {...beam} hue={positionHue(position)} />
        </span>
        <span aria-hidden className="col-start-3 row-start-1 self-baseline text-[15px] leading-6 text-soft lg:hidden">
          {aside}
        </span>
        {figures.map((figure, i) => (
          <span
            key={columns[i].key}
            aria-hidden
            className="text-right text-[16.5px] text-soft max-lg:hidden lg:row-span-2 lg:row-start-1 lg:self-center"
          >
            {figure}
          </span>
        ))}
        <span
          aria-hidden
          className="col-start-4 row-start-1 self-baseline text-right text-[18.5px] leading-6 font-semibold lg:col-start-auto lg:row-span-2 lg:row-start-1 lg:self-center lg:text-[20px]"
        >
          {total}
        </span>
      </Link>
    </li>
  );
}

/** Nothing there, which is not a zero. The row's words say why. */
export function NoFigure({ title }: { title?: string }) {
  return (
    <span title={title} className="text-mute">
      –
    </span>
  );
}

/** The board's shape before it has rows, at the rows' own heights, so the answer lands without moving anything. */
export function BoardSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <div className="h-[38px] max-lg:hidden" />
      {Array.from({ length: 12 }, (_, i) => (
        <div
          key={i}
          className="grid h-[90px] grid-cols-[26px_minmax(0,1fr)_38px] content-center gap-x-2.5 border-t border-line lg:h-[62px] lg:grid-cols-[34px_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-x-[22px]"
        >
          <Skeleton className="h-4 w-3" />
          <div>
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="mt-2 h-3.5 w-32 max-w-full" />
          </div>
          <Skeleton className="h-4 lg:order-last lg:ml-auto lg:w-12" />
          <Skeleton className="col-start-2 -col-end-1 mt-2.5 h-2.5 lg:col-auto lg:mt-0" />
        </div>
      ))}
    </div>
  );
}
