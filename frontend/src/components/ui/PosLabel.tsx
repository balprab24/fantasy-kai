import { ordinal, positionName } from "@/lib/positions";
import { teamNickname } from "@/lib/teams";

/**
 * What stands after a name: "RB1, Lions". His position, his place at it when that is known, and his
 * team by the name people use. One quiet label, the same everywhere a player is named.
 *
 * @param basis what the place is a place on, for the tooltip.
 */
export function PosLabel({
  position,
  rank = null,
  team,
  basis = "on this board",
  className = "",
}: {
  position: string;
  rank?: number | null;
  /** nflverse's abbreviation; null for a player without a team, left out when the caller has it elsewhere. */
  team?: string | null;
  basis?: string;
  className?: string;
}) {
  return (
    <span
      title={rank === null ? positionName(position) : `${ordinal(rank)} ${positionName(position)} ${basis}`}
      className={`text-[14px] lap:text-note font-[420] whitespace-nowrap text-mute ${className}`}
    >
      {position}
      {rank}
      {team !== undefined && `, ${team === null ? "no team" : teamNickname(team)}`}
    </span>
  );
}
