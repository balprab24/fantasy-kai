import { useId } from "react";
import { bodyPart, type BodyPart } from "@/lib/bodyParts";

/** Where each part is on the drawing, on his right: the left of it, as he faces you. */
const AT: Record<BodyPart, readonly [x: number, y: number]> = {
  whole: [50, 72], head: [50, 17], neck: [50, 33], chest: [50, 55], back: [50, 76], belly: [50, 90], groin: [50, 112],
  shoulder: [30, 46], ribs: [38, 72], arm: [23, 64], elbow: [18.5, 80], forearm: [16.5, 94], wrist: [14.5, 107], hand: [13.5, 117],
  hip: [37, 104], thigh: [40, 129], knee: [40, 151], shin: [39.5, 171], ankle: [39, 188], foot: [36, 199],
};
/** Parts there is one of. The others are drawn on both sides, because a report seldom says which. */
const MIDDLE = 50;

/**
 * Where he is hurt, on a plain figure facing you. What it shows is written beside it, so it is a picture with a name to
 * a screen reader. An injury that names no part of the body, or a day of rest, is the figure alone.
 */
export function BodyFigure({ injury, label, className = "" }: {
  /** In the report's own words. */
  injury: string | null;
  /** What it is a picture of. */
  label: string;
  className?: string;
}) {
  const glow = useId();
  const hurt = bodyPart(injury);
  const [x, y] = hurt ? AT[hurt.part] : [0, 0];
  const spots = !hurt ? [] : x === MIDDLE ? [x] : hurt.side === "right" ? [x] : hurt.side === "left" ? [100 - x] : [x, 100 - x];
  return (
    <svg viewBox="0 0 100 208" role="img" aria-label={label} className={className}>
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="var(--hot-spot)" />
          <stop offset=".28" stopColor="var(--ache)" stopOpacity=".88" />
          <stop offset="1" stopColor="var(--ache)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="var(--figure)" stroke="var(--figure)" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="50" cy="17" rx="10.5" ry="12.5" stroke="none" />
        <path stroke="none" d="M45.5 27h9l1 9.5h-11z" />
        <path stroke="none" d="M50 34c9 0 17 2 22 7 3 11-2 25-5 39-1 9 1 17 1 29H32c0-12 2-20 1-29-3-14-8-28-5-39 5-5 13-7 22-7Z" />
        <g fill="none" strokeWidth="10.5">
          <path d="M31 45c-6 12-9 24-12 36-2 9-4 17-4.5 26" />
          <path d="M69 45c6 12 9 24 12 36 2 9 4 17 4.5 26" />
        </g>
        <circle cx="13.5" cy="116" r="5.2" stroke="none" />
        <circle cx="86.5" cy="116" r="5.2" stroke="none" />
        <g fill="none" strokeWidth="14">
          <path d="M40 110c-1 16 0 28 0 41s0 26-1 39" />
          <path d="M60 110c1 16 0 28 0 41s0 26 1 39" />
        </g>
        <ellipse cx="36" cy="200" rx="9" ry="4.5" stroke="none" />
        <ellipse cx="64" cy="200" rx="9" ry="4.5" stroke="none" />
      </g>
      {spots.map((cx) => (
        <circle key={cx} data-spot={hurt!.part} cx={cx} cy={y} r={hurt!.part === "whole" ? 44 : 16} fill={`url(#${glow})`} />
      ))}
    </svg>
  );
}
