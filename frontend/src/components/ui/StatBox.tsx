import type { ReactNode } from "react";
import type { BoxTone } from "@/lib/bands";

/** A box's ground and its figure, by how good the figure is. `none` has no ground: there is nothing to judge. */
export const BOX_TONE: Record<BoxTone, string> = {
  great: "bg-great text-on-great",
  good: "bg-good text-on-good",
  fair: "bg-fair text-on-fair",
  poor: "bg-poor text-on-poor",
  plain: "bg-plain text-soft",
  none: "font-[420] text-mute",
};

/**
 * One figure in its box: two greens, amber or red, by the bands in `lib/bands.ts`. The colour is never alone, the
 * figure is always in it, and the page says once what the colours mean.
 *
 * `lead` is the figure a row is about. `children` takes more than a figure where a box has a reason in it.
 */
export function StatBox({
  tone,
  children,
  lead = false,
  title,
  className = "",
}: {
  tone: BoxTone;
  children: ReactNode;
  lead?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={`flex items-center justify-center rounded-control ${lead ? "text-[19px] lap:text-lead font-[680]" : "font-[560]"} ${BOX_TONE[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
