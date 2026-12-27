import Link from "next/link";
import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from "react";
import type { BoardColumn, Cell } from "@/lib/boardColumns";
import { sortOf, type Sort, type SortKey } from "@/lib/boardParams";
import { ListCredits } from "../Attribution";
import { StatBox } from "../ui/StatBox";
import { TeamChip } from "../ui/TeamChip";

/** One line of a board, whichever board it is: a player, a kicker or a defense. */
export interface TableRow {
  id: string;
  /** Null for somebody the board gives no place, because he isn't playing. */
  place: number | null;
  team: string | null;
  name: string;
  /**
   * His own page, which a middle click or a second press on his name opens; the first press is the panel's. Null for
   * a kicker or a defense, who have no page.
   */
  href: string | null;
  /** The row in a sentence: what the link says to somebody who can't see the columns. */
  words: string;
  mark: { short: string; words: string } | null;
  /** Under the name: his position, his place at it and his team. */
  under: ReactNode;
  /** Who he plays and when; left out of a season's board. */
  game?: { who: string; when: string } | null;
  /** One for each column, in order. */
  cells: readonly Cell[];
  /** His game has begun, or he is out: still here, and no longer a choice. */
  dim: boolean;
}

export interface TableGroup {
  key: string;
  /** A tier's name; null for a list that has none. */
  name: string | null;
  note: string;
  /** How bright its lamp is: 1 the brightest, 5 the dimmest. */
  lamp: 1 | 2 | 3 | 4 | 5;
  rows: readonly TableRow[];
  /** Under its last row: how to see the rest of it. */
  after?: ReactNode;
}

const LAMPS: Record<TableGroup["lamp"], string> = {
  1: "bg-[var(--tier-1)] shadow-[0_0_18px_5px_var(--halo)]",
  2: "bg-[var(--tier-2)] shadow-[0_0_11px_1px_var(--halo)]",
  3: "bg-[var(--tier-3)] shadow-[0_0_5px_var(--halo)]",
  4: "bg-[var(--tier-4)]",
  5: "bg-[var(--tier-5)]",
};

/** A phone has room for the lead figure alone; the panel has the rest. `minor` goes first on a laptop. */
const shows = (column: BoardColumn) =>
  column.lead ? "" : column.minor ? "max-full:hidden" : column.wide ? "max-lg:hidden" : "max-md:hidden";

/** Which row a list's keys act on, and the link in it that has the focus. */
export const rowLinkId = (id: string) => `row-${id}`;

/** A press that means "here", not "in a new tab". */
const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * The list every board is drawn as: a row a player, a box a figure, his tier over him. A real table, so a screen
 * reader can go down a column and hear its name, and pressing a column's name sorts by it.
 *
 * From md the list scrolls inside its own frame with its column names at the top of it, and a phone scrolls the
 * page. The frame is a named region and a Tab stop, for a keyboard to scroll; up and down in it move the chosen
 * row, which is what the panel beside it is about.
 */
export function BoardTable({
  label,
  caption,
  who,
  withGames,
  columns,
  groups,
  sort,
  onSort,
  selected,
  beside,
  onSelect,
  onPress,
  onOpen,
  busy,
  stale,
  frame,
  children,
}: {
  /** What the list is of, for its region's name. */
  label: string;
  caption: string;
  /** The first column's name: "Player", "Kicker", "Defense". */
  who: string;
  withGames: boolean;
  columns: readonly BoardColumn[];
  groups: readonly TableGroup[];
  /** Null for a list that is only ever in one order. */
  sort: Sort | null;
  onSort?: (key: SortKey) => void;
  selected: string | null;
  /** The panel stands beside the list, so the chosen row's is already in view. */
  beside: boolean;
  /** Up and down: he is the one the panel is about. */
  onSelect: (id: string) => void;
  /** A press on his row: the same, and the panel comes up where it isn't. */
  onPress: (id: string) => void;
  /** His page is about to open. */
  onOpen: (id: string) => void;
  busy: boolean;
  /** These are the last board's rows, and the next are on their way. */
  stale: boolean;
  frame?: Ref<HTMLDivElement>;
  /** Under the last row, inside the frame. */
  children?: ReactNode;
}) {
  const now = sort === null ? null : sortOf(sort);
  const span = columns.length + (withGames ? 3 : 2);
  const ids = groups.flatMap((g) => g.rows.map((r) => r.id));

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (by === 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || ids.length === 0) return;
    e.preventDefault();
    const at = selected === null ? -1 : ids.indexOf(selected);
    const next = ids[Math.max(0, Math.min(ids.length - 1, at + by))];
    onSelect(next);
    document.getElementById(rowLinkId(next))?.focus({ preventScroll: true });
    document.getElementById(rowLinkId(next))?.closest("tr")?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div
      ref={frame}
      role="region"
      aria-label={`${label}. Up and down arrows choose a row`}
      tabIndex={0}
      onKeyDown={move}
      aria-busy={busy}
      className="relative min-h-0 bg-list focus-visible:-outline-offset-2 max-md:-mx-3 max-md:border-t max-md:border-line md:overflow-auto md:rounded-list md:border md:border-line"
    >
      <table className={`w-full border-separate border-spacing-0 transition-opacity duration-200 ${stale ? "opacity-60" : ""}`}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="[&>th]:sticky [&>th]:top-0 max-md:[&>th]:top-[57px] [&>th]:z-[2] [&>th]:h-[42px] max-md:[&>th]:h-11 [&>th]:bg-board [&>th]:px-1 [&>th]:text-[14px] [&>th]:font-medium [&>th]:whitespace-nowrap [&>th]:text-mute">
            <th scope="col" className="w-[30px] md:w-[46px]">
              <span className="sr-only">Place</span>
            </th>
            <th scope="col" className="text-left md:w-[230px] md:pl-2 full:w-[270px]">
              {who}
            </th>
            {withGames && (
              <th scope="col" className="w-[66px] text-left md:w-[92px]">
                Game
              </th>
            )}
            {columns.map((column) => {
              const on = now?.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  title={column.title}
                  aria-sort={on ? (now.ascending ? "ascending" : "descending") : undefined}
                  className={`last:pr-3 ${shows(column)}`}
                >
                  {onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(column.key)}
                      className={`h-[42px] w-full cursor-pointer px-1 max-md:h-11 max-[379px]:px-0 focus-visible:-outline-offset-2 hover:text-text ${on ? "text-lit" : ""}`}
                    >
                      {column.label}
                      {on && <span aria-hidden> {now.ascending ? "↑" : "↓"}</span>}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.key}>
            {group.name !== null && (
              <tr>
                <th scope="rowgroup" colSpan={span} className="h-11 border-t border-line bg-tier px-[18px] text-left font-[420]">
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <span aria-hidden className={`size-[15px] flex-none self-center rounded-full ${LAMPS[group.lamp]}`} />
                    <h2 className="-ml-0.5 text-[17px] font-semibold [font-stretch:116%]">{group.name}</h2>
                    <span className="text-[14px] text-mute">{group.note}</span>
                  </span>
                </th>
              </tr>
            )}
            {group.rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                columns={columns}
                withGames={withGames}
                selected={row.id === selected}
                beside={beside}
                onPress={onPress}
                onOpen={onOpen}
              />
            ))}
            {group.after && (
              <tr>
                <td colSpan={span} className="border-t border-line px-3 py-[18px] md:px-[18px]">
                  {group.after}
                </td>
              </tr>
            )}
          </tbody>
        ))}
      </table>
      <div className="border-t border-line px-3 pt-[18px] pb-6 md:px-[18px]">
        {children}
        <ListCredits />
      </div>
    </div>
  );
}

function Row({ row, columns, withGames, selected, beside, onPress, onOpen }: {
  row: TableRow;
  columns: readonly BoardColumn[];
  withGames: boolean;
  selected: boolean;
  beside: boolean;
  onPress: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const name = `block text-left text-[16.5px] ${row.dim ? "font-medium text-mute" : "font-semibold"}`;
  const inside = (
    <>
      {row.name}
      {row.mark && (
        <span title={row.mark.words} className="ml-2 rounded-[6px] border border-edge px-[5px] text-[12px] font-semibold whitespace-nowrap text-text">
          {row.mark.short}
        </span>
      )}
    </>
  );
  return (
    <tr
      data-player-row
      data-selected={selected || undefined}
      // Anywhere on the row will do for a pointer. A keyboard has the link, and the arrow keys.
      onClick={(e) => {
        if (plain(e) && !(e.target as HTMLElement).closest("a, button")) onPress(row.id);
      }}
      className="cursor-pointer scroll-mt-[46px] [&>td]:h-[60px] [&>td]:border-t [&>td]:border-line [&>td]:p-1 md:[&>td]:h-14 hover:[&>td]:bg-hover data-selected:[&>td]:bg-raise"
    >
      <td className="text-right text-soft md:pr-3!">
        <span className="text-mute">{row.place}</span>
      </td>
      <td className="text-left">
        <span className="flex min-w-0 items-center gap-[9px] max-[379px]:gap-1.5 md:gap-[11px] md:pl-1">
          {/* The narrowest phones have room for his name or the drawing, and his team is under his name. */}
          <TeamChip team={row.team} dim={row.dim} className="max-[349px]:hidden" />
          <span className="min-w-0 leading-[1.25]">
            {row.href === null ? (
              <button
                type="button"
                id={rowLinkId(row.id)}
                aria-label={row.words}
                aria-current={selected || undefined}
                onClick={() => onPress(row.id)}
                className={`cursor-pointer ${name}`}
              >
                {inside}
              </button>
            ) : (
              <Link
                id={rowLinkId(row.id)}
                href={row.href}
                scroll={false}
                prefetch={false}
                aria-label={row.words}
                aria-current={selected || undefined}
                onClick={(e) => {
                  if (!plain(e)) return;
                  // The panel already has him, so pressing his name again is asking for the rest.
                  if (beside && selected) {
                    onOpen(row.id);
                    return;
                  }
                  e.preventDefault();
                  onPress(row.id);
                }}
                className={name}
              >
                {inside}
              </Link>
            )}
            <span className="block text-[13.5px] text-mute">{row.under}</span>
          </span>
        </span>
      </td>
      {withGames && (
        <td className="text-left text-soft">
          {row.game && (
            <>
              {row.game.who}
              <small className="block text-[13px] leading-[1.25] whitespace-nowrap text-mute">{row.game.when}</small>
            </>
          )}
        </td>
      )}
      {columns.map((column, i) => (
        <td key={column.key} className={`last:pr-3 ${shows(column)}`}>
          <CellBox cell={row.cells[i]} column={column} />
        </td>
      ))}
    </tr>
  );
}

function CellBox({ cell, column }: { cell: Cell; column: BoardColumn }) {
  const { tone, figure, label, title, spoken, gained } = cell;
  if (column.wide) {
    return (
      <StatBox tone={tone} title={title} className={`h-[46px] min-w-[140px] gap-3 px-3.5 ${label ? "justify-between! text-[15px]" : "text-[14px]"}`}>
        {label && <span className="whitespace-nowrap">{label}</span>}
        <span className={gained ? "text-lit" : ""}>{figure}</span>
      </StatBox>
    );
  }
  return (
    <StatBox tone={tone} title={title} lead={column.lead} className={`h-[46px] min-w-[62px] md:min-w-16 ${column.lead ? "" : "text-[16.5px]"}`}>
      {spoken ? (
        <>
          <span aria-hidden>{figure}</span>
          <span className="sr-only">{spoken}</span>
        </>
      ) : (
        <span className={gained ? "text-lit" : ""}>{figure}</span>
      )}
    </StatBox>
  );
}

/**
 * The board's shape before it has rows, at the rows' own heights, so the answer lands without moving anything. It is
 * marked as the list is, so the page is one screen already; there is nothing on it yet to credit anybody for.
 */
export function BoardSkeleton() {
  return (
    <div data-list-credits role="status" aria-label="Loading" className="min-h-0 overflow-hidden bg-list max-md:-mx-3 max-md:border-t max-md:border-line md:rounded-list md:border md:border-line">
      <div className="h-[42px] bg-board" />
      {Array.from({ length: 14 }, (_, i) => (
        <div key={i} className="flex h-[60px] items-center gap-3 border-t border-line px-3 md:h-14 md:pl-[50px]">
          <span className="size-[34px] flex-none rounded-control bg-board" />
          <span className="h-4 w-36 rounded-segment bg-board md:w-44" />
          <span className="ml-auto h-[46px] w-[62px] flex-none rounded-control bg-board md:w-24" />
          <span className="h-[46px] w-[45%] flex-none rounded-control bg-board max-lg:hidden" />
        </div>
      ))}
    </div>
  );
}
