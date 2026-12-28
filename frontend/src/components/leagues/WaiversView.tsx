"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ApiError } from "@/lib/api";
import { gainTone } from "@/lib/bands";
import {
  MOST_MOVES, UNKNOWN_STARTER, added, freeUnder, gained, hiddenWords, lineupNote, movesSearch, parseMoves, points, signed, weekWords,
} from "@/lib/leaguePages";
import { platformName } from "@/lib/leagues";
import { positionHue } from "@/lib/positions";
import { useLeaguePage } from "@/lib/queries";
import type { LeaguePlayer, LeagueWaivers } from "@/lib/types";
import { LIST_TABLE, ListSkeleton } from "../ui/ListTable";
import { Segmented } from "../ui/Segmented";
import { TeamChip } from "../ui/TeamChip";
import { LINK_QUIET } from "../ui/buttons";
import { useLeagueHere } from "./LeagueContext";
import { leagueError } from "./leagueError";
import {
  AskForTeam, BandsNote, Box, Failed, LIST, NOTE, Notes, PlayerName, PositionAndTeam, RankBox, ROW, SIDE, SIDE_HEADING, Tag,
  Instead, VIEW_AND_PANEL, noPointsCaption, positionLetters, toneOf,
} from "./parts";

const TRY =
  "inline-flex min-h-11 min-w-[56px] cursor-pointer items-center justify-center rounded-control border border-edge px-3 font-semibold hover:border-fill hover:bg-fill hover:text-on-fill hover:transition-colors disabled:pointer-events-none disabled:border-line disabled:text-mute md:min-h-[42px] md:px-4";

/** Over each of the two lists. */
const HEADING = "px-2.5 pt-5 pb-1.5 text-[19px] leading-[1.2] font-[620] tracking-[-0.01em] [font-stretch:118%] md:px-[18px]";

/**
 * Who is free, by what they add to the best lineup, and the lineup with them in it. The moves being tried are in the
 * address, so a reload or a link keeps them, and nothing is written anywhere else: the league itself never changes.
 */
export function WaiversView() {
  const { id, league, bands } = useLeagueHere();
  const params = useSearchParams();
  const [moves, setMoves] = useState<string[]>(() => parseMoves(new URLSearchParams(params)));
  const [position, setPosition] = useState<string | null>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lineup = useRef<HTMLElement>(null);
  // The button just pressed is about to go. Once the answer is in, focus goes to the way back from the last move, or to
  // the lineup when no move is left.
  const pressed = useRef<number | "undo" | null>(null);
  const waivers = useLeaguePage(id, "waivers", league.myTeamExternalId !== null, movesSearch(moves));
  const { data, isPlaceholderData: working } = waivers;

  const change = (next: string[]) => {
    setMoves(next);
    // Not `router`: that is a navigation, and with `null` Next still reads the new address (docs/development.md).
    window.history.replaceState(null, "", `${window.location.pathname}${movesSearch(next)}`);
  };

  const takeBack = (next: string[]) => {
    pressed.current = "undo";
    change(next);
  };

  useEffect(() => {
    if (pressed.current === null || working || !data) return;
    if (pressed.current !== "undo" && !data.moves.some((move) => move.add.id === pressed.current)) return;
    pressed.current = null;
    (undo.current ?? heading.current)?.focus({ preventScroll: true });
  }, [data, working]);

  if (league.myTeamExternalId === null) {
    return (
      <Instead>
        <AskForTeam />
      </Instead>
    );
  }
  if (waivers.isError) {
    // A 400 is about the moves: somebody was picked up since, or the address is an old one.
    const wrong = moves.length > 0 && waivers.error instanceof ApiError && waivers.error.status === 400;
    return (
      <Failed
        title={wrong ? "We can’t try that" : undefined}
        message={leagueError(waivers.error, league.platform)}
        retry={wrong ? undefined : () => void waivers.refetch()}
      >
        {moves.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-x-5">
            {/* It is the last one that can't be done, unless the address is an old one. */}
            <button type="button" onClick={() => takeBack(moves.slice(0, -1))} className={`min-h-11 ${LINK_QUIET}`}>
              Take back the last move
            </button>
            {moves.length > 1 && (
              <button type="button" onClick={() => takeBack([])} className={`min-h-11 ${LINK_QUIET}`}>
                Take back all of them
              </button>
            )}
          </p>
        )}
      </Failed>
    );
  }
  if (!data) return <ListSkeleton />;

  const { stage, best, free, positions, unmatched, hidden, openSpot } = data;
  if (stage.phase !== "PLAYING") return <Nothing waivers={data} />;
  const trying = new Set(moves.map(added));
  // Each with the drop it was given: taking one back must not change who another one costs.
  const settled = data.moves.map(({ add, drop }) => moveOf(add, drop));
  const attempt = (add: LeaguePlayer, drop: LeaguePlayer | null) => {
    pressed.current = add.id;
    change([...settled, moveOf(add, drop)]);
  };
  const full = moves.length >= MOST_MOVES;
  // Only one is put in at a time, so each answer is about the lineup the next one changes.
  const busy = working || full;
  const listed = freeUnder(free, position);
  const leftOut = hiddenWords(hidden, unmatched, league.platform);
  return (
    <div className={VIEW_AND_PANEL}>
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className={LIST}>
          <h2 className={HEADING}>Best pickups for you</h2>
          {best.length === 0 ? (
            <p className="px-2.5 pb-1 text-soft md:px-[18px]">
              {moves.length > 0 ? "Nobody else who’s free would make this lineup better." : "Nobody who’s free would make your best lineup better."}
            </p>
          ) : (
            <FreeTable caption="Best pickups for you" figure="Adds, in points">
              {best.map(({ player, drop, week, points: change }) => (
                <tr key={player.id} className={ROW}>
                  <Who player={player}>{drop ? `Drop ${drop.name}` : "You have an open spot"}</Who>
                  <Figure name={<><span className="max-md:hidden">adds </span>in week {week}</>}>
                    <Box lead size="h-[34px]" tone={gainTone(gained(change))} value={signed(gained(change))} />
                  </Figure>
                  <Figure name="rank" className="max-md:hidden">
                    <RankBox size="h-[34px]" player={player} over={false} />
                  </Figure>
                  <TryIt player={player} disabled={busy} onTry={() => attempt(player, drop)} />
                </tr>
              ))}
            </FreeTable>
          )}
          <h2 className={HEADING}>Everyone else who&rsquo;s free</h2>
          <div className="px-2.5 pt-1 pb-3 md:px-[18px]">
            <Segmented
              legend="Position"
              value={position ?? "ALL"}
              onChange={(value) => setPosition(value === "ALL" ? null : value)}
              options={[{ value: "ALL", label: "All" }, ...positions.map((at) => ({ value: at, label: positionLetters(at) }))]}
            />
          </div>
          {listed.length === 0 ? (
            <p className="px-2.5 pb-1 text-soft md:px-[18px]">Nobody we project is free{position ? " at this position" : ""}.</p>
          ) : (
            <FreeTable caption="Everyone else who’s free, most points a week first" figure="This week">
              {listed.map((player) => {
                const caption = noPointsCaption(player);
                return (
                  <tr key={player.id} className={ROW}>
                    <Who player={player} />
                    <Figure name={caption ?? "this week"} className="max-md:hidden">
                      <Box
                        lead
                        size="h-[34px]"
                        tone={toneOf(player.position, player.thisWeek, bands)}
                        value={player.thisWeek === null ? null : points(player.thisWeek)}
                      />
                    </Figure>
                    <Figure name="rank">
                      <RankBox size="h-[34px]" player={player} over={false} />
                    </Figure>
                    <TryIt player={player} disabled={busy || trying.has(player.id)} onTry={() => attempt(player, null)} title={openSpot ? undefined : "Drops whoever costs you least"} />
                  </tr>
                );
              })}
            </FreeTable>
          )}
          <Notes stage={stage} unmatched={unmatched}>
            {leftOut && <p>{leftOut}</p>}
            <p>
              What a pickup adds is your best lineup with him, less your best lineup without him, in the first week he can still play for you. The drop is whoever
              costs you least over the weeks left, and never somebody on injured reserve.
            </p>
            <BandsNote />
          </Notes>
        </div>
      </div>
      <aside ref={lineup} aria-label="Your lineup with these moves" className={`${SIDE} scroll-mt-[70px]`}>
        <Lineup waivers={data} working={working} undo={undo} heading={heading} onUndo={(i) => takeBack(settled.filter((_, at) => at !== i))} full={full} />
      </aside>
      {data.moves.length > 0 && (
        // A phone has the lineup under the list, a long way down: the total stays in reach, and so does the way there.
        <button
          type="button"
          onClick={() => lineup.current?.scrollIntoView({ block: "start" })}
          className="sticky bottom-[calc(56px+env(safe-area-inset-bottom)+8px)] z-20 mt-3 flex min-h-11 w-full cursor-pointer items-baseline justify-between gap-3 rounded-row border border-edge bg-raise px-3.5 py-2.5 shadow-lift md:hidden"
        >
          <span className="text-[14px] text-soft">Your lineup with {data.moves.length === 1 ? "this move" : "these moves"}</span>
          <span>
            <b className="text-[19px] font-[650]">{points(data.total)}</b> <span className="text-lit">{signed(gained({ before: data.before, after: data.total }))}</span>
          </span>
        </button>
      )}
    </div>
  );
}

const moveOf = (add: LeaguePlayer, drop: LeaguePlayer | null) => (drop === null ? `${add.id}` : `${add.id}:${drop.id}`);

function Who({ player, children }: { player: LeaguePlayer; children?: string }) {
  return (
    <td className="relative py-1.5 pr-1 pl-2.5 md:pl-[18px]">
      <span className="flex min-w-0 items-center gap-[11px]">
        <TeamChip team={player.team} className="max-md:hidden" />
        <span className="min-w-0 leading-[1.25]">
          <PlayerName player={player} className="block break-words" />
          <PositionAndTeam player={player} />
          {children && <span className="block text-[13.5px] text-soft">{children}</span>}
        </span>
      </span>
    </td>
  );
}

/** The columns are the same in both lists, so their boxes line up. */
function FreeTable({ caption, figure, children }: { caption: string; figure: string; children: ReactNode }) {
  return (
    <table className={LIST_TABLE}>
      <caption className="sr-only">{caption}</caption>
      <colgroup>
        <col />
        <col className="w-[74px] md:w-[108px]" />
        {/* A phone has room for one of the two. */}
        <col className="w-[108px] max-md:hidden" />
        <col className="w-[70px] md:w-[92px]" />
      </colgroup>
      <thead className="sr-only">
        <tr>
          <th scope="col">Player</th>
          <th scope="col">{figure}</th>
          <th scope="col" className="max-md:hidden">Rank at his position</th>
          <th scope="col">Try</th>
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

function Figure({ name, className = "", children }: { name: ReactNode; className?: string; children: ReactNode }) {
  return (
    <td className={`w-[74px] px-[5px] py-1 md:w-[108px] ${className}`}>
      <small className="block text-center text-[12px] leading-[1.35] whitespace-nowrap text-mute">{name}</small>
      {children}
    </td>
  );
}

const TryIt = ({ player, disabled, onTry, title }: { player: LeaguePlayer; disabled: boolean; onTry: () => void; title?: string }) => (
  <td className="w-[70px] pr-2.5 text-right md:w-[92px] md:pr-[18px]">
    <button type="button" disabled={disabled} onClick={onTry} title={title} className={TRY}>
      Try<span className="sr-only"> {player.name}</span>
    </button>
  </td>
);

/** The lineup with the moves in it, the total beside what it was, and a way back from each. */
function Lineup({ waivers, working, undo, heading, onUndo, full }: {
  waivers: LeagueWaivers;
  working: boolean;
  undo: RefObject<HTMLButtonElement | null>;
  heading: RefObject<HTMLHeadingElement | null>;
  onUndo: (i: number) => void;
  full: boolean;
}) {
  const { league, bands } = useLeagueHere();
  const { stage, week, total, before, moves, lineup } = waivers;
  const by = gained({ before, after: total });
  const why = weekWords(waivers);
  return (
    <>
      <h2 ref={heading} tabIndex={-1} className={`mt-5 ${SIDE_HEADING}`}>
        {moves.length > 0 ? "Your lineup with these moves" : "Try a move"}
      </h2>
      <p role="status" aria-busy={working} className="mt-3 mb-2 flex items-center gap-3.5">
        <strong className="text-[46px] leading-none font-[580] tracking-[-0.03em] text-lit [font-stretch:120%]">{points(total)}</strong>
        <span className="leading-[1.35] text-soft">
          points in week {week}
          <br />
          {moves.length === 0 ? "as you are now" : `${by === 0 ? "no change" : signed(by)} from ${points(before)}`}
        </span>
      </p>
      {moves.length > 0 ? (
        <>
          <ul>
            {moves.map((move, i) => (
              <li key={move.add.id} className="flex items-center justify-between gap-2 border-t border-seam">
                <span className="min-w-0 py-1 leading-5 break-words">
                  {move.add.name} {move.drop ? `for ${move.drop.name}` : "in an open spot"}
                </span>
                <button
                  type="button"
                  ref={i === moves.length - 1 ? undo : undefined}
                  disabled={working}
                  onClick={() => onUndo(i)}
                  className="min-h-11 flex-none cursor-pointer px-1.5 text-lit underline underline-offset-4 disabled:opacity-60"
                >
                  Undo<span className="sr-only"> {move.add.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {full && <p className={`mt-2 ${NOTE}`}>That&rsquo;s as many as you can try at once.</p>}
        </>
      ) : (
        <p className={NOTE}>Press Try on a player to see your best lineup with him in it. Nothing changes in your real league.</p>
      )}
      <h3 className="mt-6 mb-2 text-[15px] text-soft">Best lineup, week {week}</h3>
      {lineup.length > 0 && (
        <table className="w-full">
          <caption className="sr-only">Your best lineup in week {week}, spot by spot</caption>
          <tbody>
            {lineup.map((line, i) => {
              const note = lineupNote(line, week === stage.week);
              return (
                <tr key={`${line.slot}-${i}`} className="[&>*]:h-11 [&>*]:border-t [&>*]:border-seam">
                  <th scope="row" className="w-[52px] text-left font-[650]" style={{ color: positionHue(line.slot) }}>
                    {line.label}
                  </th>
                  <td className="relative py-1 leading-5">
                    {line.player ? (
                      <PlayerName player={line.player} className="text-[16px]! font-[420]!" />
                    ) : (
                      <span className="text-mute">{line.unknown ? UNKNOWN_STARTER : "Empty"}</span>
                    )}
                    {line.added && <Tag lit>New</Tag>}
                    {note && <span className="ml-2 text-[13.5px] whitespace-nowrap text-mute">{note}</span>}
                  </td>
                  <td className="w-[62px]">
                    {line.player && (
                      <Box
                        size="h-[34px]"
                        tone={!line.counted ? "none" : line.scored ? "plain" : toneOf(line.player.position, line.points, bands)}
                        value={line.points === null ? null : points(line.points)}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className={`mt-3 ${NOTE}`}>
        {why && `${why} `}Nothing changes in your real league: make the move on {platformName(league.platform)}.
      </p>
    </>
  );
}

function Nothing({ waivers: { stage } }: { waivers: LeagueWaivers }) {
  const over = stage.phase === "FINISHED";
  return (
    <Instead>
      <h2 className="type-row">{over ? "The season is over" : "The season hasn’t started"}</h2>
      <p className="mt-2 text-soft">
        {over
          ? `This league’s last week was week ${stage.lastWeek}, so a pickup can’t add to anything. What your players scored is under Roster.`
          : "Free players show up here once there are projections to rank them by."}
      </p>
    </Instead>
  );
}
