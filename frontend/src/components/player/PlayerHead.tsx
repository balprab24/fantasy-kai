import type { Odds } from "@/lib/injuries";
import { clockTime, kickoffDay } from "@/lib/kickoff";
import { positionName } from "@/lib/positions";
import { teamNickname } from "@/lib/teams";
import type { PlayerDetail } from "@/lib/types";
import { Bulb } from "../ui/Bulb";

/** nflverse roster codes worth a sentence. Anything else is shown as it comes. */
const STATUS: Record<string, string> = {
  RES: "On reserve",
  INA: "Inactive",
  CUT: "Released",
  DEV: "On the practice squad",
  RET: "Retired",
  UFA: "Free agent",
};

/** The game he has this week. */
export interface HisGame {
  opponent: string;
  home: boolean;
  kickoff: string | null;
}

/**
 * Who he is, and the one thing about him that isn't settled: his name, where and when he plays, and,
 * for a hurt man, the chance he does, with the bulb that burns with it. His name is the headline,
 * because he is the answer to whatever opened the page.
 */
export function PlayerHead({
  player,
  game,
  rosteredPct,
  odds,
}: {
  player: PlayerDetail;
  game: HisGame | null;
  /** Percent of Sleeper's leagues; null when nobody has said, which is not 0. */
  rosteredPct: number | null;
  /** Null for a healthy player, and for one nobody can give odds for. */
  odds: Odds | null;
}) {
  const position = positionName(player.position);
  const team = player.team === null ? "no team" : teamNickname(player.team);
  // A roster code is worth saying only where the odds don't already say it.
  const status = odds === null && player.status && player.status !== "ACT" ? player.status : null;
  const lit = odds !== null && odds.kind !== "none";
  return (
    <header className="relative items-center justify-between gap-[60px] pt-3 md:flex md:pt-0 lap:gap-8 lap:pt-1.5">
      <div className={`min-w-0 ${lit ? "max-md:pr-[84px]" : ""}`}>
        <h1 id="player-name" className="type-title text-[38px] leading-[1.04] break-words md:text-[clamp(56px,5vw,88px)] md:leading-[.98] lap:text-title lap:leading-[1.2]">
          {player.name}
        </h1>
        <p className="mt-2.5 text-[15.5px] leading-[23px] text-soft md:mt-3.5 md:text-[18px] md:leading-[27px] lap:mt-0.5 lap:text-note lap:leading-[1.4]">
          <span className="md:hidden">{player.position}</span>
          <span className="max-md:hidden">{position[0].toUpperCase() + position.slice(1)}</span>, {team}.
          {game && (
            <>
              {` ${game.home ? "Home to" : "At"} the ${teamNickname(game.opponent)}, `}
              <span className="whitespace-nowrap">
                {game.kickoff === null ? "time to be decided" : `${kickoffDay(game.kickoff)} ${clockTime(game.kickoff)} ET`}
              </span>
              .
            </>
          )}
          {rosteredPct !== null && (
            <span className="max-md:hidden"> On {rosteredPct > 0 && rosteredPct < 1 ? "under 1" : Math.round(rosteredPct)}% of teams.</span>
          )}
          {status && <span title={`Roster status: ${status}`}> {STATUS[status] ?? status}.</span>}
        </p>
      </div>
      {lit && (
        <div className="shrink-0 items-center gap-[30px] md:flex md:pr-5 lap:gap-4 lap:pr-2">
          <Chance odds={odds} />
          <Bulb
            chance={odds.kind === "chance" ? odds.percent / 100 : odds.kind === "out" ? 0 : null}
            className="text-[56px] max-md:absolute! max-md:top-2 max-md:right-3 md:relative md:my-1 md:text-[84px] lap:my-0 lap:text-big"
            cord="h-6 w-0.5 bg-cord lap:h-3"
          />
        </div>
      )}
    </header>
  );
}

function Chance({ odds }: { odds: Exclude<Odds, { kind: "none" }> }) {
  if (odds.kind === "early") {
    return <p className="mt-[18px] text-[18px] leading-[26px] text-soft md:mt-0 md:max-w-[9em] md:text-right lap:max-w-none lap:text-note">Too early to say if he plays</p>;
  }
  return (
    <p className="mt-[18px] flex items-center gap-3.5 md:mt-0 md:block md:text-right lap:flex lap:gap-2.5">
      <b className="type-big text-[52px] md:text-[64px] lap:text-odds">
        {odds.kind === "out" ? "Out" : <>{odds.percent}<span className="text-[.5em]">%</span></>}
      </b>
      <span className="max-w-[10em] text-balance text-[15.5px] leading-[21px] text-soft md:mt-1.5 md:ml-auto md:block md:max-w-[12em] md:text-[16px] lap:mt-0 lap:text-left lap:text-note">{odds.words}</span>
    </p>
  );
}
