import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from "react";
import { ListSources } from "../Attribution";

/**
 * What every list page's table is made of: the frame it scrolls in, the row its column names are in, the heading over a
 * group of rows, and a row. The columns are each list's own (`rankings/BoardTable`, `injuries/InjuryTable`).
 */

/** The names at the top of the frame, or under a phone's top bar, which stay while the rows go under them. */
export const LIST_HEAD =
  "[&>th]:sticky [&>th]:top-0 max-md:[&>th]:top-[57px] [&>th]:z-[2] [&>th]:h-[42px] max-md:[&>th]:h-11 touch:[&>th]:h-11 lap:[&>th]:h-head [&>th]:bg-board [&>th]:px-1 [&>th]:text-[14px] lap:[&>th]:text-note [&>th]:font-medium [&>th]:whitespace-nowrap [&>th]:text-mute";

/** A row somebody can choose. It has `data-selected` when he is. */
export const LIST_ROW =
  "cursor-pointer scroll-mt-[46px] lap:scroll-mt-[40px] [&>td]:h-[60px] [&>td]:border-t [&>td]:border-line [&>td]:p-1 md:[&>td]:h-14 lap:[&>td]:h-row lap:[&>td]:py-[3px] hover:[&>td]:bg-hover data-selected:[&>td]:bg-raise";

/**
 * A name and what goes with it. Two lines to a thumb. On a laptop they are one, `ONE_LINE`, and his `NAME` comes first:
 * it is cut only where it is longer than the whole line, and its marks ("Yours", "97%") never are. `AFTER_NAME`, his
 * position and team, has what is left. Where that is under 40px it goes under his name, in a row no taller for it.
 * Whatever can be cut has a `title` with all of it.
 */
export const ONE_LINE = "min-w-0 lap:flex lap:flex-1 lap:flex-wrap lap:items-baseline lap:gap-x-2 lap:leading-[1.15] lap:whitespace-nowrap";
export const NAME = "min-w-0 lap:flex lap:max-w-full lap:flex-none lap:items-baseline lap:gap-2 lap:whitespace-nowrap";
/** The name in `NAME`. Off a laptop its box is not there, so the line breaks where the words alone would. */
export const NAME_TEXT = "contents lap:block lap:truncate";
/** `NAME` for one with no marks. */
export const NAME_ALONE = "truncate lap:max-w-full lap:flex-none";
export const AFTER_NAME = "lap:min-w-0 lap:flex-[1_1_40px] lap:truncate lap:leading-[1.15]";
/** `AFTER_NAME` in a list whose column of names is narrow in a window under 1280px: there it is always under, in every row. */
export const UNDER_NAME = `${AFTER_NAME} lap:max-xl:basis-full`;
/** The cell round a line, which would grow to fit it if it could. */
export const ONE_LINE_CELL = "lap:max-w-0 lap:py-0!";

export const LIST_TABLE = "w-full border-separate border-spacing-0";

/** The link or button in a row that has the focus, by the row's id. */
export const rowLinkId = (id: string) => `row-${id}`;

/** A press that means "here", not "in a new tab". */
export const plainPress = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * Anywhere on a row will do for a pointer. A keyboard has the link or button in it, and the arrow keys. The focus goes
 * there from a press too, so the arrows go on from him, and a sheet that closes gives the focus back to his row.
 */
export const pressRow = (onPress: () => void) => (e: MouseEvent<HTMLTableRowElement>) => {
  if (!plainPress(e) || (e.target as HTMLElement).closest("a, button")) return;
  e.currentTarget.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
  onPress();
};

/**
 * The frame. From md the list scrolls inside it with its column names at the top, and a phone scrolls the page. It is a
 * named region and a Tab stop, for a keyboard to scroll; up and down in it move the chosen row, which is what the
 * panel beside it is about.
 */
export function ListFrame({ label, ids, selected, onSelect, busy, frame, foot, children }: {
  /** What the list is of, for its region's name. */
  label: string;
  /** Every row, in the order they are in. */
  ids: readonly string[];
  selected: string | null;
  /** Up and down: that row is the one the panel is about. */
  onSelect: (id: string) => void;
  busy: boolean;
  frame?: Ref<HTMLDivElement>;
  /** Under the last row: a line a member could go wrong without. */
  foot?: ReactNode;
  /** The table. */
  children: ReactNode;
}) {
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
      {children}
      <ListFoot className="border-t border-line lap:px-5">{foot}</ListFoot>
    </div>
  );
}

/** The end of whatever scrolls. Nothing is explained here (`ui/About` does that): a line each, if there is one, and the link. */
export function ListFoot({ className = "lap:px-5", children }: {
  /** Its sides on a laptop, where the first thing in a row isn't at the usual place. */
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`px-3 text-[14px] leading-5 text-mute max-md:not-has-[p]:hidden max-md:py-3.5 md:px-[18px] md:py-3 lap:text-note lap:leading-[1.4] ${className}`}>
      {children}
      <ListSources />
    </div>
  );
}

/** The heading over a group of rows, across the whole table: a tier, a day. */
export function GroupHead({ name, note, span, lamp }: {
  name: string;
  note: string;
  /** How many columns there are. */
  span: number;
  /** Ahead of the name: how bright a tier is. */
  lamp?: ReactNode;
}) {
  return (
    <tr>
      <th scope="rowgroup" colSpan={span} className="h-11 lap:h-tier border-t border-line bg-tier px-[18px] lap:px-[22px] text-left font-[420]">
        <span className="flex flex-wrap items-baseline gap-x-3">
          {lamp}
          <h2 className="-ml-0.5 text-[17px] font-semibold [font-stretch:116%] lap:text-group">{name}</h2>
          <span className="text-[14px] lap:text-note text-mute">{note}</span>
        </span>
      </th>
    </tr>
  );
}

/**
 * A list's shape before it has rows, at the rows' own heights, so the answer lands without moving anything. It is
 * marked as the list is, so the page is one screen already; there is nothing on it yet to name a source for.
 */
export function ListSkeleton() {
  return (
    <div data-sources="md" role="status" aria-label="Loading" className="min-h-0 overflow-hidden bg-list max-md:-mx-3 max-md:border-t max-md:border-line md:rounded-list md:border md:border-line">
      <div className="h-[42px] touch:h-11 lap:h-head bg-board" />
      {Array.from({ length: 24 }, (_, i) => (
        <div key={i} className="flex h-[60px] items-center gap-3 border-t border-line px-3 md:h-14 md:pl-[50px] lap:h-row">
          <span className="size-[34px] lap:size-chip flex-none rounded-control bg-board" />
          <span className="h-4 w-36 rounded-segment bg-board md:w-44" />
          <span className="ml-auto h-[46px] lap:h-box w-[62px] flex-none rounded-control bg-board md:w-24" />
          <span className="h-[46px] lap:h-box w-[45%] flex-none rounded-control bg-board max-lg:hidden" />
        </div>
      ))}
    </div>
  );
}
