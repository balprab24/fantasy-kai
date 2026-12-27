import { ordinal, positionHue, positionName } from "@/lib/positions";
import { teamNickname } from "@/lib/teams";

/**
 * Under a name in a table: "RB1 Lions". The position is in its own colour and always spelled, his place at it is
 * there when it is known, and his team is by the name people use.
 *
 * @param basis what the place is a place on, for the tooltip.
 */
export function PosTag({ position, rank = null, team, basis = "on this board" }: {
  position: string;
  rank?: number | null;
  /** nflverse's abbreviation; null for a player without a team, left out when the caller has it elsewhere. */
  team?: string | null;
  basis?: string;
}) {
  return (
    <span className="whitespace-nowrap">
      <b
        className="font-semibold"
        style={{ color: positionHue(position) }}
        title={rank === null ? positionName(position) : `${ordinal(rank)} ${positionName(position)} ${basis}`}
      >
        {position}
        {rank}
      </b>
      {team !== undefined && ` ${team === null ? "No team" : teamNickname(team)}`}
    </span>
  );
}
