"use client";

import { useId, useState } from "react";
import { barWords, points, pointsUnit, streakWords, weeksWords } from "@/lib/leaguePages";
import { platformName, record } from "@/lib/leagues";
import { ordinal, positionHue } from "@/lib/positions";
import { useLeaguePage } from "@/lib/queries";
import type { LeaguePlayer, LeagueStage, LeagueTeamLine } from "@/lib/types";
import { NAME } from "../ui/ListTable";
import { Skeleton } from "../ui/StatusMessage";
import { useLeagueHere } from "./LeagueContext";
import { leagueError } from "./leagueError";
import { AskForTeam, Failed, Notes, PlayerName, RankBox, Tag, VIEW } from "./parts";

/** Each position's part of a bar, by its token. */
const PART: Record<string, string> = { QB: "var(--part-qb)", RB: "var(--part-rb)", WR: "var(--part-wr)", TE: "var(--part-te)" };

/** Every team in the league, ranked by the points its best lineup should score. The member's own is open at first. */
export function LeagueView() {
  const { id, league } = useLeagueHere();
  const table = useLeaguePage(id, "table");
  // Theirs is open until they press one. None is a choice too.
  const [pressed, setPressed] = useState<string | "none" | null>(null);

  if (table.isError) return <Failed message={leagueError(table.error, league.platform)} retry={() => void table.refetch()} />;
  if (!table.data) return <Loading teams={league.numTeams} />;

  const { stage, teams, bestFree, unmatched } = table.data;
  const open = pressed ?? league.myTeamExternalId;
  const best = Math.max(...teams.map((team) => team.points));
  return (
    <div className={VIEW}>
      {league.myTeamExternalId === null && (
        <div className="mb-6 lap:mb-4">
          <AskForTeam />
        </div>
      )}
      <ol className="grid gap-2 lap:gap-[5px]">
        {teams.map((team) => (
          <Team
            key={team.externalTeamId}
            team={team}
            of={teams.length}
            best={best}
            stage={stage}
            place={1 + league.teams.findIndex((other) => other.externalTeamId === team.externalTeamId)}
            bestFree={team.mine ? bestFree : []}
            open={team.externalTeamId === open}
            onPress={() => setPressed(team.externalTeamId === open ? "none" : team.externalTeamId)}
          />
        ))}
      </ol>
      <Notes stage={stage} unmatched={unmatched}>
        {stage.phase !== "NOT_STARTED" && <TableNote stage={stage} />}
      </Notes>
    </div>
  );
}

function TableNote({ stage }: { stage: LeagueStage }) {
  const over = stage.phase === "FINISHED";
  return (
    <p>
      A bar is as long as the team&rsquo;s total and split by position, with where that ranks in this league.{" "}
      {over ? "The totals are the season’s, to its last week." : `The totals are an average of ${weeksWords(stage.weeks)}, each with the best lineup of its week, byes and injuries counted.`}{" "}
      The box by a player is his rank at his position in the NFL{over ? "" : " for those weeks"}, by this league&rsquo;s scoring.
    </p>
  );
}

function Team({ team, of, best, stage, place, bestFree, open, onPress }: {
  team: LeagueTeamLine;
  of: number;
  /** The best team's points, which is the whole width of a bar. */
  best: number;
  stage: LeagueStage;
  /** In the standings; 0 when we don't know. */
  place: number;
  bestFree: readonly LeaguePlayer[];
  open: boolean;
  onPress: () => void;
}) {
  const id = useId();
  const unit = pointsUnit(stage);
  const started = stage.phase !== "NOT_STARTED";
  return (
    <li className={`relative rounded-row lap:rounded-[10px] border bg-board ${team.mine ? "border-lit" : "border-line"}`}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onPress}
          className="grid w-full cursor-pointer grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-row px-[13px] py-[11px] text-left hover:bg-hover hover:transition-colors focus-visible:-outline-offset-2 md:grid-cols-[34px_minmax(0,210px)_104px_minmax(0,1fr)] md:gap-4 md:px-[18px] lap:grid-cols-[22px_minmax(0,270px)_52px_minmax(0,1fr)] lap:gap-3 lap:rounded-[9px] lap:px-3.5 lap:py-1.5"
        >
          <span className="text-[20px] lap:text-lead font-[650] text-soft">{started ? team.rank : "–"}</span>
          <span className={NAME}>
            <span title={team.name} className="text-[17px] leading-[1.25] font-[620] break-words lap:truncate lap:text-name">
              {team.name}
            </span>
            {team.mine && <Tag lit>You</Tag>}
            <span title={team.out ? "Out of the playoffs" : undefined} className="block text-[13.5px] leading-[1.3] text-mute lap:flex-none lap:text-fine">
              {record(team.wins, team.losses, team.ties)}
              {team.out && (
                <>
                  , out<span className="lap:sr-only"> of the playoffs</span>
                </>
              )}
            </span>
          </span>
          {started && (
            <>
              <span className="leading-[1.3]">
                <b className="text-[21px] lap:text-lead font-[660]">{points(team.points)}</b>
                {/* A laptop has it once, in the line beside the page's name. */}
                <span className="block text-[13.5px] whitespace-nowrap text-mute lap:sr-only">{stage.phase === "FINISHED" ? "this season" : unit}</span>
              </span>
              <Bar team={team} best={best} words={barWords(team, unit)} />
            </>
          )}
        </button>
      </h2>
      <div id={id} hidden={!open} className="border-t border-seam px-[13px] pb-[13px] md:px-[18px] md:pb-[18px] lap:px-3.5 lap:pb-2.5">
        {open && <Opened team={team} of={of} stage={stage} place={place} bestFree={bestFree} />}
      </div>
    </li>
  );
}

function Bar({ team, best, words }: { team: LeagueTeamLine; best: number; words: string }) {
  const parts = team.parts.filter((part) => part.points > 0);
  if (best <= 0 || parts.length === 0) return null;
  // A short bar on a phone in a league of 32: a part too narrow for its place says its position only.
  const look = "@container grid min-w-[min(51px,19%)] place-items-center overflow-hidden text-[12px] font-[650] whitespace-nowrap lg:min-w-[min(60px,19%)] lg:text-[13.5px] lap:text-fine";
  const place = "@max-[50px]:hidden lg:@max-[58px]:hidden";
  return (
    <span role="img" aria-label={words} className="flex h-[30px] lap:h-6 gap-0.5 overflow-hidden rounded-segment max-md:col-span-3" style={{ width: `${(100 * team.points) / best}%` }}>
      {parts.map((part) => (
        <span key={part.position} className={`text-on-part ${look}`} style={{ flex: part.points, background: PART[part.position] }}>
          <span>
            {part.position}
            <span className={place}> {ordinal(part.rank)}</span>
          </span>
        </span>
      ))}
      {team.others !== null && team.others > 0 && (
        <span className={`bg-(--unlit) text-text ${look}`} style={{ flex: team.others }}>
          <span className={place}>K, D/ST</span>
        </span>
      )}
    </span>
  );
}

/** Everybody on the team by position, best first, and what the platform says of its season. */
function Opened({ team, of, stage, place, bestFree }: {
  team: LeagueTeamLine;
  of: number;
  stage: LeagueStage;
  place: number;
  bestFree: readonly LeaguePlayer[];
}) {
  const { league } = useLeagueHere();
  const over = stage.phase === "FINISHED";
  const at = (...positions: string[]) => team.players.filter((player) => positions.includes(player.position));
  const others = team.players.filter((player) => !Object.hasOwn(PART, player.position));
  const from = platformName(league.platform);
  const facts: [string, string | null][] = [
    ["Standings", place > 0 ? ordinal(place) : null],
    ["Points for", team.pointsFor === null ? null : team.pointsFor.toLocaleString("en-US", FACT)],
    ["Points against", team.pointsAgainst === null ? null : team.pointsAgainst.toLocaleString("en-US", FACT)],
    ["Streak", streakWords(team.streak)],
    ["Manager", team.managerName !== team.name ? team.managerName : null],
  ];
  return (
    <>
      <div className={`grid gap-x-[18px] gap-y-1 lap:gap-x-gap md:grid-cols-3 ${bestFree.length > 0 ? "wide:grid-cols-5" : "wide:grid-cols-4"}`}>
        {team.parts.map((part) => (
          <div key={part.position} className="min-w-0">
            <Column title={`${part.position}, ${ordinal(part.rank)} of ${of}`} hue={positionHue(part.position)} players={at(part.position)} over={over} />
            {/* Under the shortest list, or they would have a column of two. */}
            {part.position === "TE" && others.length > 0 && <Column title="Kickers and defenses" players={others} over={over} />}
          </div>
        ))}
        {bestFree.length > 0 && <Column title="Best free players" players={bestFree} over={over} />}
      </div>
      {team.players.length === 0 && <p className="pt-3.5 text-soft lap:pt-2">This roster is empty.</p>}
      <dl className="mt-3.5 flex flex-wrap gap-x-7 gap-y-1 border-t border-seam pt-3 text-[14px] lap:mt-2 lap:gap-x-5 lap:pt-1.5 lap:text-note">
        <div className="flex gap-1 text-mute">
          <dt>From</dt>
          <dd>{from}</dd>
        </div>
        {facts.map(
          ([name, value]) =>
            value !== null && (
              <div key={name} className="flex min-w-0 gap-1.5">
                <dt className="text-mute">{name}</dt>
                <dd className="min-w-0 font-semibold break-words">{value}</dd>
              </div>
            ),
        )}
      </dl>
    </>
  );
}

const FACT = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;

function Column({ title, hue, players, over }: { title: string; hue?: string; players: readonly LeaguePlayer[]; over: boolean }) {
  return (
    <section className="min-w-0">
      <h3 className="mt-3.5 mb-1.5 text-[14.5px] font-[620] lap:mt-2 lap:mb-1 lap:text-note" style={{ color: hue }}>
        {title}
      </h3>
      {players.length === 0 ? (
        <p className="border-t border-seam pt-2 text-[14px] text-mute lap:pt-1.5 lap:text-note">Nobody</p>
      ) : (
        <ul>
          {players.map((player) => (
            <li key={player.id} className="relative flex min-h-11 items-center justify-between gap-2 border-t border-seam md:min-h-[42px] touch:min-h-11 lap:min-h-control">
              <PlayerName player={player} className="min-w-0 text-[15.5px]! leading-[1.25] font-[420]! break-words lap:text-note!" />
              <RankBox player={player} over={over} size="h-8 lap:h-boxlet" className="min-w-[58px] flex-none px-1.5 lap:min-w-[52px]" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Loading({ teams }: { teams: number }) {
  return (
    <div role="status" aria-label="Loading the league" data-list-credits="md" className={`${VIEW} grid content-start gap-2 lap:gap-[5px] overflow-hidden!`}>
      {Array.from({ length: Math.min(teams, 12) }, (_, i) => (
        <Skeleton key={i} className="h-[104px] rounded-row! md:h-[69px] lap:h-[38px]" />
      ))}
    </div>
  );
}

