import Link from "next/link";
import { pointsTone, type PointBands } from "@/lib/bands";
import { perWeek, slotLabel, slotOrder, spotName } from "@/lib/leagues";
import type { LeagueTeam, PlayerOutlook, RosterSpot, TeamNeedsView } from "@/lib/types";
import { PosTag } from "../ui/PosTag";
import { StatBox } from "../ui/StatBox";
import { TeamChip } from "../ui/TeamChip";

/** The bands are made from these. A kicker's or a defense's points are given and not judged. */
const JUDGED = ["QB", "RB", "WR", "TE"];

/** The roster by lineup slot, and what each player should score a week from here, in its box. */
export function Roster({ team, platform, season, profileId, needs, bands }: {
  team: LeagueTeam;
  platform: string;
  season: number;
  profileId: number | null;
  needs: TeamNeedsView | null;
  /** What a week's points are judged by under the league's scoring; null until that is known. */
  bands: PointBands | null;
}) {
  const outlooks = new Map<string, PlayerOutlook>((needs?.players ?? []).map((p) => [p.externalPlayerId, p]));
  const spots = [...team.roster].sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
  if (spots.length === 0) {
    return <p className="py-5 text-soft">This roster is empty.</p>;
  }
  return (
    <>
      {needs && (
        <p aria-hidden className="py-3 text-right type-small text-mute">
          Expected points a week, rest of season
        </p>
      )}
      <ul>
        {spots.map((spot) => (
          <li
            key={spot.externalPlayerId}
            className="relative grid min-h-[60px] grid-cols-[46px_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-line py-1 last:border-b md:min-h-14 md:grid-cols-[62px_minmax(0,1fr)_auto]"
          >
            <span className="type-small text-mute">{slotLabel(spot.slot)}</span>
            <span className="flex min-w-0 items-center gap-[9px] md:gap-[11px]">
              <TeamChip team={spot.team} />
              <span className="min-w-0 leading-[1.25] break-words">
                <SpotName spot={spot} platform={platform} season={season} profileId={profileId} />
                {spot.position && (
                  <span className="block text-[13.5px] text-mute">
                    <PosTag position={spot.position === "DST" ? "D/ST" : spot.position} team={spot.team} />
                  </span>
                )}
              </span>
            </span>
            {needs && <Points value={outlooks.get(spot.externalPlayerId)?.perWeek ?? null} judged={JUDGED.includes(spot.position ?? "") ? bands : null} />}
          </li>
        ))}
      </ul>
      {needs && bands && (
        <p className="mt-4 type-small text-mute">
          Boxes are green from {bands[1]} points, amber from {bands[2]} and red under that. Kickers and defenses aren&rsquo;t judged.
        </p>
      )}
    </>
  );
}

function Points({ value, judged }: { value: number | null; judged: PointBands | null }) {
  return (
    <StatBox lead tone={pointsTone(value, judged)} className="h-[46px] w-[66px] md:w-24">
      {value === null ? (
        <>
          <span aria-hidden>–</span>
          <span className="sr-only">not projected</span>
        </>
      ) : (
        <>
          {perWeek(value)}
          <span className="sr-only"> expected points a week</span>
        </>
      )}
    </StatBox>
  );
}

/** A player's name opens him, from anywhere on his row. */
function SpotName({ spot, platform, season, profileId }: {
  spot: RosterSpot;
  platform: string;
  season: number;
  profileId: number | null;
}) {
  const name = spotName(spot, platform);
  if (spot.kind === "PLAYER" && spot.playerId !== null) {
    return (
      <Link
        href={`/players/${spot.playerId}?season=${season}&profileId=${profileId ?? ""}`}
        className="covers-row text-[16.5px] font-semibold hover:transition-colors hover:text-lit"
      >
        {name}
      </Link>
    );
  }
  return <span className={spot.kind === "UNMATCHED" ? "text-mute" : "text-[16.5px] font-semibold"}>{name}</span>;
}
