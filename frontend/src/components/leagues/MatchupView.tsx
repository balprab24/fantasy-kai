"use client";

import type { ReactNode } from "react";
import { NOT_COUNTED, UNKNOWN_STARTER, doingWords, gapWords, points, pointsCaption, pointsStamp, roundWords, sideWords } from "@/lib/leaguePages";
import { record } from "@/lib/leagues";
import { positionHue } from "@/lib/positions";
import { useLeaguePage } from "@/lib/queries";
import type { LeagueMatchup, MatchupSide, MatchupStarter } from "@/lib/types";
import { ListSkeleton } from "../ui/ListTable";
import { TeamChip } from "../ui/TeamChip";
import { useLeagueHere } from "./LeagueContext";
import { leagueError } from "./leagueError";
import {
  AskForTeam, BandsNote, Box, Failed, Foot, LIST, LeagueAbout, NOTE, PlayerName, PositionAndTeam, SIDE, SIDE_HEADING, VIEW_AND_PANEL,
  Instead, gameOf, toneOf,
} from "./parts";

/** The member's team against this week's opponent, spot by spot, and the league's other games beside it. */
export function MatchupView() {
  const { id, league } = useLeagueHere();
  const matchup = useLeaguePage(id, "matchup", league.myTeamExternalId !== null);

  if (league.myTeamExternalId === null) {
    return (
      <Instead>
        <AskForTeam />
      </Instead>
    );
  }
  if (matchup.isError) return <Failed message={leagueError(matchup.error, league.platform)} retry={() => void matchup.refetch()} />;
  if (!matchup.data) return <ListSkeleton />;

  const { stage, mine, theirs, rows, doing, others, later } = matchup.data;
  const over = stage.phase === "FINISHED";
  if (mine === null) return <Nothing matchup={matchup.data} />;
  const round = roundWords(matchup.data);
  return (
    <div className={VIEW_AND_PANEL}>
      <div className={`${LIST} min-w-0`}>
        <Totals mine={mine} theirs={theirs}>
          {theirs ? <Gap mine={mine} theirs={theirs} /> : doingWords(doing ?? "NO_GAME")}
        </Totals>
        <table className="w-full table-fixed border-separate border-spacing-0">
          <caption className="sr-only">
            {theirs ? `${mine.name} against ${theirs.name}, spot by spot` : `${mine.name}’s best lineup`}
          </caption>
          <colgroup>
            <col />
            <col className="w-[62px] md:w-[120px] lap:w-[86px] lap:lg:w-[150px]" />
            <col className="w-10 md:w-[76px] lap:w-16" />
            {theirs && <col className="w-[62px] md:w-[120px] lap:w-[86px] lap:lg:w-[150px]" />}
            {theirs && <col />}
          </colgroup>
          <thead className="sr-only">
            <tr>
              <th scope="col">{mine.name}</th>
              <th scope="col">Points</th>
              <th scope="col">Spot</th>
              {theirs && (
                <>
                  <th scope="col">Points</th>
                  <th scope="col">{theirs.name}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="[&>*]:h-[60px] lap:[&>*]:h-pair [&>*]:border-t [&>*]:border-line [&>*]:py-1 [&:first-child>*]:border-t-0">
                <Who starter={row.mine} />
                <Points starter={row.mine} counted={row.counted} />
                <th scope="row" className="text-center text-[12px] font-[650] md:text-[14px] lap:text-note" style={{ color: positionHue(row.slot) }}>
                  {/* The longest one breaks in two on a phone. */}
                  {row.label.replace("Superflex", "Super\u00ADflex")}
                </th>
                {theirs && (
                  <>
                    <Points starter={row.theirs} counted={row.counted} />
                    <Who starter={row.theirs} right />
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <Foot className="lap:px-6">{round && <p>{round}</p>}</Foot>
      </div>
      <aside aria-label="Around the league" className={SIDE}>
        {others.length > 0 && (
          <>
            <h2 className={`mt-5 mb-3 lap:mb-3.5 ${SIDE_HEADING}`}>Around the league</h2>
            <ul className="grid gap-2 lap:gap-2.5">
              {others.map(({ one, two, title }) => (
                <li key={one.externalTeamId} className="rounded-[10px] bg-raise px-3.5 py-[9px] lap:px-4 lap:py-2.5 lap:text-note">
                  <Pair side={one} ahead={one.total >= two.total} />
                  <Pair side={two} ahead={two.total > one.total} />
                  {stage.playoffs && <p className="mt-0.5 text-[13px] lap:mt-0 lap:text-fine text-mute">{title ? "Playoffs" : "Consolation"}</p>}
                </li>
              ))}
            </ul>
            <p className={`mt-2.5 ${NOTE}`}>
              {over ? "What each team’s starters scored." : "Projected finals: points scored so far, plus what everyone left should score."}
            </p>
          </>
        )}
        <Later matchup={matchup.data} later={later} />
      </aside>
      <LeagueAbout
        title="About Matchup"
        stage={stage}
        colors={
          !over && (
            <>
              <BandsNote />
              <p>Points already scored have no color.</p>
            </>
          )
        }
      >
        {over ? (
          <p>What each team&rsquo;s starters scored, by this league&rsquo;s scoring, with the lineups it had when we last read it.</p>
        ) : (
          <>
            <p>{pointsStamp(matchup.data.pointsUpdatedAt)} A number marked “started” is still what he should score.</p>
            <p>
              A total is what the starters have scored, plus what everyone left should score. Somebody whose game has started stays where your league
              has him, and the rest of each lineup is its best.
            </p>
          </>
        )}
      </LeagueAbout>
    </div>
  );
}

/** Both totals, and what is between them. */
function Totals({ mine, theirs, children }: { mine: MatchupSide; theirs: MatchupSide | null; children: ReactNode }) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-line px-[13px] py-[13px] md:gap-[18px] md:px-6 md:py-[18px] lap:px-6 lap:py-5">
      <Total side={mine} />
      <div className={`text-center text-[14px] leading-[1.35] text-soft md:text-[15px] lap:text-note ${theirs ? "max-md:max-w-[92px]" : "col-span-2 text-right!"}`}>{children}</div>
      {theirs && <Total side={theirs} right />}
    </header>
  );
}

function Total({ side, right = false }: { side: MatchupSide; right?: boolean }) {
  return (
    <div className={`min-w-0 ${right ? "text-right" : ""}`}>
      <h2 className="text-[14px] leading-5 break-words text-soft lap:text-note lap:leading-[1.3]">
        {side.name}, <span className="whitespace-nowrap">{record(side.wins, side.losses, side.ties)}</span>
      </h2>
      <strong className="block text-[27px] leading-[1.1] font-semibold tracking-[-0.03em] [font-stretch:118%] md:text-[44px] lap:text-big">{points(side.total)}</strong>
      <span className="block text-[12px] leading-4 text-soft md:text-[14px] md:leading-5 lap:text-note lap:leading-[1.3]">{sideWords(side)}</span>
    </div>
  );
}

function Gap({ mine, theirs }: { mine: MatchupSide; theirs: MatchupSide }) {
  const { words, by } = gapWords(mine, theirs);
  return (
    <>
      {words}
      {by && <b className="block text-[19px] lap:text-part font-[620] whitespace-nowrap text-lit">{by}</b>}
    </>
  );
}

/** A starter: his name, and his game where there is room for it. The other team's is the same, turned round. */
function Who({ starter, right = false }: { starter: MatchupStarter | null; right?: boolean }) {
  const player = starter?.player;
  const game = player && gameOf(player, starter.scored);
  return (
    <td className={`relative ${right ? "pr-2.5 text-right md:pr-3 lap:pr-6" : "pl-2.5 text-left md:pl-3 lap:pl-6"}`}>
      {player ? (
        <span className={`flex min-w-0 items-center gap-[11px] lap:gap-3 ${right ? "flex-row-reverse" : ""}`}>
          <TeamChip team={player.team} className="max-md:hidden" />
          <span className="min-w-0 leading-[1.25] lap:[&>*]:max-w-full">
            <PlayerName player={player} className={`block break-words max-md:text-[14.5px]! ${starter.scored ? "text-soft" : ""}`} />
            <PositionAndTeam player={player} cut={[player.team ?? "No team", game?.who, game?.when].filter(Boolean).join(" ")}>
              {game && (
                <span className="max-md:hidden">
                  {" "}
                  {game.who} {game.when}
                </span>
              )}
            </PositionAndTeam>
          </span>
        </span>
      ) : (
        <span className="text-[14.5px] lap:text-note text-mute">{starter ? UNKNOWN_STARTER : "Empty"}</span>
      )}
    </td>
  );
}

function Points({ starter, counted }: { starter: MatchupStarter | null; counted: boolean }) {
  const { bands } = useLeagueHere();
  return (
    <td className="px-0.5 md:px-1">
      {starter && (
        <div className="lap:lg:flex lap:lg:items-center lap:lg:gap-2">
          <Box
            lead
            tone={!counted || starter.player === null ? "none" : starter.scored ? "plain" : toneOf(starter.player.position, starter.points, bands)}
            value={starter.points === null ? null : points(starter.points)}
            size="h-9 lap:h-boxlet"
            className="text-[15px]! md:text-[19px]! lap:min-w-[58px] lap:text-lead!"
          />
          <small className="block text-center text-[12px] leading-[1.3] text-mute lap:text-fine lap:max-lg:leading-none">
            {((c) => (c === "projected" ? <span className="sr-only">{c}</span> : c))(counted && starter.player ? pointsCaption(starter.scored, starter.player) : NOT_COUNTED)}
          </small>
        </div>
      )}
    </td>
  );
}

const Pair = ({ side, ahead }: { side: MatchupSide; ahead: boolean }) => (
  <p className={`flex justify-between gap-3 py-0.5 ${ahead ? "font-[620]" : "text-soft"}`}>
    <span className="min-w-0 break-words">{side.name}</span>
    <span>{points(side.total)}</span>
  </p>
);

/** The member's own games after this one, as far as they are known. */
function Later({ matchup: { stage }, later }: { matchup: LeagueMatchup; later: LeagueMatchup["later"] }) {
  const { league } = useLeagueHere();
  if (stage.phase !== "PLAYING") return null;
  return (
    <>
      <h2 className={`mt-6 mb-2 lap:mt-7 lap:mb-2.5 ${SIDE_HEADING}`}>Still to play</h2>
      {later.length === 0 ? (
        <p className="text-[15px] lap:text-note text-soft">{nothingLater(stage.mine === "OUT", stage.playoffs, stage.week === stage.lastWeek, league.platform)}</p>
      ) : (
        <ul>
          {later.map((week) => (
            <li key={week.week} className="flex min-h-11 items-center gap-4 border-t border-seam py-1.5 lap:min-h-press lap:gap-3 lap:py-1 lap:text-note">
              <span className="w-[72px] lap:w-[60px] flex-none whitespace-nowrap text-mute">Week {week.week}</span>
              <span className="min-w-0 break-words">
                {week.opponent === null ? "The week off" : <b className="font-[580]">{week.opponent}</b>}
                {week.playoffs && week.opponent !== null && <span className="text-mute">, {week.consolation ? "consolation" : "playoffs"}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function nothingLater(out: boolean, playoffs: boolean, last: boolean, platform: string): string {
  if (out) return "Nothing. The playoffs go on without you.";
  if (last) return "This is the league’s last week.";
  if (playoffs) return "The next round is set once this one is over.";
  return platform === "sleeper"
    ? "Sleeper hasn’t paired the rest of the season yet. It fills in on a sync once it has."
    : "Nothing until the playoffs are drawn up.";
}

/** Not a dash in sight: why there is no game to show. */
function Nothing({ matchup: { stage } }: { matchup: LeagueMatchup }) {
  const over = stage.phase === "FINISHED";
  return (
    <Instead>
      <h2 className="type-row">{over ? "The season is over" : "Nothing to play yet"}</h2>
      <p className="mt-2 text-soft lap:mt-1">
        {over
          ? `This league’s last week was week ${stage.lastWeek}. We didn’t read it that week, so we don’t know the lineups its last games were played with. What every team scored this season is under League.`
          : "Your matchups show up here once the season starts."}
      </p>
    </Instead>
  );
}
