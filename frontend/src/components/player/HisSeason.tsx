import { STARTERS, bandFor, formatPoints, gamesLabel } from "@/lib/board";
import type { LampWeek } from "@/lib/light";
import { starterShare } from "@/lib/playerView";
import { ordinal, positionHue, positionPlural } from "@/lib/positions";
import type { CareerSeason } from "@/lib/types";
import { QUALITY_TEXT, QUALITY_WORDS } from "../quality";
import { WeekLamps } from "../ui/WeekLamps";
import { Skeleton } from "../ui/StatusMessage";

export interface OverallRank {
  rank: number | null;
  outside: boolean;
  loading: boolean;
  stale: boolean;
}

/**
 * A season as light, a lamp a week, and what it comes to: his points, his place, and the weeks he was
 * worth starting. The places are the board's own; the weeks are a count of the API's weekly ranks.
 */
export function HisSeason({
  line,
  weeks,
  position,
  overall,
  stale,
}: {
  line: CareerSeason;
  weeks: readonly LampWeek[];
  position: string;
  overall: OverallRank;
  /** Another ruleset is being scored, and these are the last one's figures. */
  stale: boolean;
}) {
  const starters = Object.hasOwn(STARTERS, position) ? STARTERS[position as keyof typeof STARTERS] : undefined;
  const starts = starterShare(line.weeks, starters);
  const quality = bandFor(line.posRank, position);
  return (
    <div className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
      <div className="pt-[18px] lap:pt-2.5">
        <WeekLamps weeks={weeks} hue={positionHue(position)} label={`Points by week, ${line.season} regular season`} />
      </div>
      <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:flex lg:justify-between lap:mt-3 lap:gap-y-2.5">
        <Total label={`points in ${gamesLabel(line.gamesPlayed)}`}>{formatPoints(line.points)}</Total>
        <Total label="points a game">{formatPoints(line.pointsPerGame)}</Total>
        {line.posRank !== null && (
          <Total label={`among ${positionPlural(position)}`}>
            <span className={quality ? QUALITY_TEXT[quality] : ""} title={quality ? QUALITY_WORDS[quality] : undefined}>
              {ordinal(line.posRank)}
            </span>
          </Total>
        )}
        {overall.loading ? (
          <Skeleton className="h-[52px] lap:h-10 w-28" />
        ) : (
          (overall.outside || overall.rank !== null) && (
            <Total label="on the whole board">{overall.outside ? "Below 200th" : ordinal(overall.rank!)}</Total>
          )
        )}
        {starts && (
          <Total label={`weeks in the top ${starts.line}`}>
            {starts.starts} <span className="text-[17px] lap:text-body tracking-normal text-mute">of {starts.games}</span>
          </Total>
        )}
      </dl>
    </div>
  );
}

/** A figure over what it is; read out the other way round. */
function Total({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="mt-1 lap:mt-0 type-small text-soft">{label}</dt>
      <dd className="type-big text-[24px] lap:text-title">{children}</dd>
    </div>
  );
}
