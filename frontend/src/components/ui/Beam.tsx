import type { CSSProperties } from "react";
import { beamParts } from "@/lib/light";

/**
 * A bar from zero, the product's one way to draw points: the more points, the further the light
 * reaches. The colour fades in from the left. With `usual`, points gained this week are the hot end
 * and points lost are an empty dashed one.
 *
 * Decorative (`aria-hidden`): its figure is always printed beside it. `className` sets the height,
 * 10px in a list and 14px where one beam is read on its own.
 */
export function Beam({
  value,
  max,
  usual = null,
  hue,
  className = "h-2.5",
}: {
  value: number;
  /** The points that reach the end of the track. */
  max: number;
  /** What he usually scores, when the beam is about a change. */
  usual?: number | null;
  /** A CSS colour: `positionHue(position)`, or a token for a beam that is not a player. */
  hue: string;
  className?: string;
}) {
  const { solid, end, kind } = beamParts(value, max, usual);
  return (
    <span
      aria-hidden
      data-beam={kind}
      className={`relative block overflow-hidden rounded-full bg-track ${className}`}
      style={{ "--hue": hue } as CSSProperties}
    >
      {/* Absent at zero, so points that arrive on a dark track are there at once: only a beam that
          was already lit moves, when the person changes what it is scored by. */}
      {solid > 0 && (
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,color-mix(in_srgb,var(--hue)_33%,transparent),var(--hue))] transition-[width] duration-300"
          style={{ width: `${solid}%` }}
        />
      )}
      {kind !== "even" && (
        <span
          className={`absolute inset-y-0 rounded-r-full ${
            kind === "gained" ? "bg-hot" : "border-[1.5px] border-l-0 border-dashed border-dash"
          }`}
          style={{ left: `${solid}%`, width: `${end}%` }}
        />
      )}
    </span>
  );
}

/** What the two ends mean, said once above a list of beams that use them. */
export function BeamLegend({ className = "" }: { className?: string }) {
  return (
    <p className={`flex flex-wrap gap-x-5 gap-y-1 type-small text-mute ${className}`}>
      <span className="inline-flex items-center gap-2">
        <span aria-hidden className="h-[9px] w-[22px] rounded-full bg-hot" />
        Gained this week
      </span>
      <span className="inline-flex items-center gap-2">
        <span aria-hidden className="h-[9px] w-[22px] rounded-full border-[1.5px] border-dashed border-dash" />
        Lost this week
      </span>
    </p>
  );
}
