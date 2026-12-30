import { Fragment } from "react";
import {
  GROUP_LABELS,
  formatCount,
  type ColumnGroup,
  type StatSource,
} from "@/lib/playerStats";
import type { HeatStep } from "@/lib/playerView";

/** A column before the box score: week, opponent, points, rank... */
export interface LeadColumn<R> {
  key: string;
  label: string;
  /** Full name for the header tooltip, when the label is an abbreviation. */
  title?: string;
  /** The group header above it; consecutive columns sharing one merge. */
  group: string;
  align?: "left" | "right";
  /** A width hint, so a short column does not soak up a wide table's slack. */
  width?: string;
  cell: (row: R) => React.ReactNode;
  /** The cell's ground: a tile as bright as what the value means (a week's finish). */
  tone?: (row: R) => string | undefined;
}

/**
 * A tile on the four bands (`HeatStep`), in the stat boxes' own colours
 * (`ui/StatBox.tsx`): two greens, amber, then red. A tile with no band -- a
 * stat with no league cut-off for the position, a game with no snap reading,
 * a summary row -- has no ground at all.
 * Cells print their figure without a colour of their own, so they take
 * whichever the tile sets.
 */
export const TILE: Record<HeatStep, string> = {
  0: "bg-great text-on-great",
  1: "bg-good text-on-good",
  2: "bg-fair text-on-fair",
  3: "bg-poor text-on-poor",
};
export const NEUTRAL_TILE = "text-soft";

/**
 * The game log and the career table are one table with a different first few
 * columns, so they are one component: the box-score columns come from
 * `columnsFor` (lib/playerStats.ts), decided over every row, and line up the
 * same way in both.
 *
 * A grid of tiles: every figure sits on its own small ground, lit by where it
 * falls, so the big games and the quiet ones stand out of a column without
 * being read one by one. The caller decides the step (`shade` for the box
 * score, `tone` for a lead column); this table only paints it. Every value is
 * printed, so the light is never the only cue.
 *
 * Wide by nature -- a running back's log is eleven numbers a week -- so it
 * scrolls sideways inside its own box on a narrow screen, with the first
 * column pinned, rather than shrinking the type until nobody can read it.
 * That box is a named region and a Tab stop: a table holds nothing focusable,
 * so without one a keyboard could not scroll it at all (axe,
 * scrollable-region-focusable, at 390px).
 */
export function StatTable<R>({
  label,
  caption,
  lead,
  groups,
  rows,
  source,
  rowKey,
  rowProps,
  foot,
  shade,
}: {
  /** The scrolling region's short name -- "Game log" -- where `caption` is the sentence. */
  label: string;
  caption: string;
  lead: LeadColumn<R>[];
  groups: ColumnGroup[];
  rows: R[];
  source: (row: R) => StatSource;
  rowKey: (row: R) => string;
  rowProps?: (row: R) => { className?: string; "aria-current"?: boolean };
  /** A summary row -- supplied whole by the caller, never summed here. */
  foot?: { row: R; label: string };
  /** A box-score tile's step on the scale, or null for no ground. */
  shade?: (key: string, value: number, row: R) => HeatStep | null;
}) {
  // Lead group headers: merge runs of the same label.
  const leadGroups: { label: string; span: number }[] = [];
  for (const col of lead) {
    const last = leadGroups[leadGroups.length - 1];
    if (last && last.label === col.group) last.span++;
    else leadGroups.push({ label: col.group, span: 1 });
  }

  const cell = "h-11 px-2 whitespace-nowrap md:h-9 touch:h-11 lap:h-[30px]";
  // The gap before a group is its first cell's transparent left border, and the wider corner is
  // that border's width more than the others', so the tile inside it is rounded the same.
  const gap = "border-l-[10px] border-l-transparent bg-clip-padding";
  const corner = "[border-bottom-left-radius:15px_5px] [border-top-left-radius:15px_5px]";
  // Pinned and opaque, so the columns scrolling under it on a phone do not
  // show through.
  const pin = "sticky left-0 z-[1] bg-night";
  const renderRow = (row: R, isFoot: boolean) => {
    const stats = source(row);
    return lead
      .map((col, i) => (
        <td
          key={col.key}
          className={`${cell} ${col.align === "left" ? "text-left" : "text-right"} ${
            i === 0 ? pin : isFoot ? "" : (col.tone?.(row) ?? NEUTRAL_TILE)
          } ${isFoot ? "font-semibold" : "rounded-[5px]"}`}
        >
          {isFoot && i === 0 && foot ? foot.label : col.cell(row)}
        </td>
      ))
      .concat(
        groups.flatMap((g) =>
          g.columns.map((c, ci) => {
            const v = c.value(stats);
            const step = isFoot ? null : (shade?.(c.key, v, row) ?? null);
            const tone = isFoot ? "font-semibold" : step === null ? (v === 0 ? "text-mute" : NEUTRAL_TILE) : TILE[step];
            return (
              <td
                key={c.key}
                className={`${cell} text-right ${tone} ${ci === 0 ? gap : ""} ${isFoot ? "" : ci === 0 ? `rounded-r-[5px] ${corner}` : "rounded-[5px]"}`}
              >
                {formatCount(v)}
              </td>
            );
          }),
        ),
      );
  };

  return (
    <div
      role="region"
      aria-label={`${label}, scroll horizontally for more columns`}
      tabIndex={0}
      className="relative overflow-x-auto pb-1 focus-visible:-outline-offset-2 max-md:-mr-5"
    >
      {/* Separate borders and a 2px gap: each figure is a tile. Groups are
          told apart by a wider gap before their first column. */}
      <table className="w-full border-separate border-spacing-[2px] text-[14.5px] lap:text-note">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-[13.5px] lap:text-fine whitespace-nowrap">
          <tr className="text-soft [&>th]:h-8 lap:[&>th]:h-6 [&>th]:px-2 [&>th]:text-left [&>th]:font-[540]">
            {leadGroups.map((g, i) => (
              <th key={`${g.label}-${i}`} scope="colgroup" colSpan={g.span} className={i === 0 ? pin : ""}>
                {g.label}
              </th>
            ))}
            {groups.map((g) => (
              <th key={g.group} scope="colgroup" colSpan={g.columns.length} className={gap}>
                {GROUP_LABELS[g.group]}
              </th>
            ))}
          </tr>
          <tr className="text-mute [&>th]:h-7 lap:[&>th]:h-6 [&>th]:px-2 [&>th]:font-[420]">
            {lead.map((col, i) => (
              <th
                key={col.key}
                scope="col"
                title={col.title}
                className={`${col.width ?? ""} ${col.align === "left" ? "text-left" : "text-right"} ${i === 0 ? pin : ""}`}
              >
                {col.label}
              </th>
            ))}
            {groups.map((g) => (
              <Fragment key={g.group}>
                {g.columns.map((c, ci) => (
                  <th
                    key={c.key}
                    scope="col"
                    title={c.title}
                    className={`text-right ${ci === 0 ? gap : ""}`}
                  >
                    <abbr title={c.title} className="no-underline">
                      {c.label}
                    </abbr>
                  </th>
                ))}
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const extra = rowProps?.(row) ?? {};
            return (
              <tr
                key={rowKey(row)}
                aria-current={extra["aria-current"] || undefined}
                className={`[&>td]:transition-[filter] hover:[&>td]:brightness-(--under) ${extra.className ?? ""}`}
              >
                {renderRow(row, false)}
              </tr>
            );
          })}
        </tbody>
        {foot && (
          <tfoot className="[&>tr>td]:border-t [&>tr>td]:border-t-line">
            <tr>{renderRow(foot.row, true)}</tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
