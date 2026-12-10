import type { AvailabilityBadge } from "@/lib/projections";

/**
 * Full class names, so Tailwind can see every one. The letters over their own 14% tint were
 * measured on canvas, surface, well and lift: q-mid 6.2:1 at worst, danger 5.0:1 (globals.css,
 * 2026-12-06). Amber is the notice colour DESIGN.md gives availability; Doubtful takes danger
 * because it is the louder claim (the 2026-12-06 decision, lib/projections.ts).
 */
const TONE = {
  caution: "bg-q-mid/14 text-q-mid",
  alert: "bg-danger/14 text-danger",
} as const;

/**
 * A row's availability mark: the letters fantasy apps share (Q, D), so it is never colour alone.
 * It sits inside the row's hidden drawing; the row's accessible name says it in words
 * (`weekRowWords`), and the title says it to a pointer.
 */
export function AvailabilityChip({ badge }: { badge: AvailabilityBadge }) {
  return (
    <span
      title={badge.note ? `${badge.label}: ${badge.note}` : badge.label}
      className={`inline-flex h-5 shrink-0 items-center rounded-control px-1.5 font-label text-[11px] font-semibold ${TONE[badge.tone]}`}
    >
      {badge.short}
    </span>
  );
}
