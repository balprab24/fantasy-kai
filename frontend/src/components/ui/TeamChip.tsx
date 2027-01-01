import { inkOn, teamColor } from "@/lib/teamColors";

/**
 * A team as a square of its own colour with its letters in it, ahead of a name in a list. The team is written out
 * beside it, so it is a drawing to a screen reader. The design has a jersey number here, which the API does not send.
 */
export function TeamChip({ team, dim = false, className = "" }: { team: string | null; dim?: boolean; className?: string }) {
  const color = teamColor(team);
  return (
    <span
      aria-hidden
      className={`grid size-[34px] lap:size-chip flex-none place-items-center rounded-control lap:rounded-segment text-[13px] lap:text-fine font-bold tracking-[-0.01em] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] [font-stretch:80%] ${dim ? "opacity-50" : ""} ${color ? "" : "bg-chosen text-soft"} ${className}`}
      style={color ? { background: color, color: inkOn(color) } : undefined}
    >
      {team ?? "–"}
    </span>
  );
}
