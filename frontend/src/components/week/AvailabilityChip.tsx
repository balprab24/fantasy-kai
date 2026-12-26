import type { AvailabilityBadge } from "@/lib/projections";

/**
 * A row's availability mark. Questionable is the letter fantasy apps share (Q) on a phone and the
 * word from md; Doubtful is the louder claim (the 2026-12-06 decision, lib/projections.ts), so it is
 * spelled out at every width. So is "Out on Sleeper", which has to say whose word it is. No status
 * colour: the palette has none, and the words carry it.
 *
 * It sits inside the row's hidden drawing; the row's accessible name says it in words
 * (`weekRowWords`), and the title says it to a pointer.
 */
export function AvailabilityChip({ badge }: { badge: AvailabilityBadge }) {
  return (
    <span
      title={badge.note ? `${badge.label}: ${badge.note}` : badge.label}
      className="shrink-0 rounded-[5px] border border-edge px-1.5 text-[12.5px] leading-[18px] font-semibold text-text"
    >
      {badge.tone === "alert" ? (
        badge.label
      ) : (
        <>
          <span className="md:hidden">{badge.short}</span>
          <span className="max-md:hidden">{badge.label}</span>
        </>
      )}
    </span>
  );
}
