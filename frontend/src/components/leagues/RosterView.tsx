"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CHANCE_BANDS, chanceTone, snapTone } from "@/lib/bands";
import { NOT_COUNTED, UNKNOWN_STARTER, gapWords, moveWords, noteOnSet, points, pointsCaption, pointsStamp, viewPath } from "@/lib/leaguePages";
import { platformName, slotLabel, spotName } from "@/lib/leagues";
import { useLeaguePage } from "@/lib/queries";
import type { League, LeagueMove, LeagueRoster, LeagueRosterLine } from "@/lib/types";
import { AFTER_NAME, GroupHead, LIST_HEAD, LIST_TABLE, ListSkeleton, NAME, ONE_LINE } from "../ui/ListTable";
import { TeamChip } from "../ui/TeamChip";
import { useLeagueHere } from "./LeagueContext";
import { NeedsPanel } from "./NeedsPanel";
import { leagueError } from "./leagueError";
import {
  AskForTeam, BandsNote, Box, Failed, Foot, LIST, LatelyNote, LeagueAbout, PlayerName, PositionAndTeam, ROW, SIDE, SIDE_HEADING, SnapsNote, Tag,
  Instead, VIEW_AND_PANEL, gameOf, toneOf,
} from "./parts";

const PHONE_CARD = "max-md:rounded-list max-md:border max-md:border-transparent max-md:bg-board max-md:px-5 max-md:pt-px max-md:pb-5 max-md:in-data-[theme=light]:border-line";

/** The member's best lineup, their bench, and what to do about either. */
export function RosterView() {
  const { id, league } = useLeagueHere();
  const roster = useLeaguePage(id, "roster", league.myTeamExternalId !== null);

  if (league.myTeamExternalId === null) {
    return (
      <Instead>
        <AskForTeam />
      </Instead>
    );
  }
  if (roster.isError) return <Failed message={leagueError(roster.error, league.platform)} retry={() => void roster.refetch()} />;
  if (!roster.data) return <ListSkeleton />;

  const { stage, lineup, bench, reserve, next, unmatched, pointsUpdatedAt } = roster.data;
  const over = stage.phase === "FINISHED";
  return (
    <div className="flex min-h-0 flex-1 flex-col md:max-wide:overflow-y-auto">
      <Strip roster={roster.data} />
      <div className={`${VIEW_AND_PANEL} max-wide:flex-none! max-wide:overflow-visible! max-md:flex max-md:flex-col`}>
        <div className={`${LIST} min-w-0 max-md:order-2 max-md:mt-3.5`}>
          <Table lineup={lineup} bench={bench} reserve={reserve} over={over} />
          {lineup.length + bench.length + reserve.length === 0 && <p className="px-[18px] py-5 lap:py-3.5 text-soft">Your roster is empty.</p>}
          <Foot unmatched={unmatched} who={unmatchedSpots(league)} />
        </div>
        {/* A phone has what to do first, then the lineup, then the needs: the panel's two halves go either side of it. */}
        <aside aria-label="What to do next" className={`${SIDE} max-md:contents`}>
          <div className={`max-md:order-1 ${PHONE_CARD}`}>
            <Next moves={next} roster={roster.data} />
          </div>
          {!over && (
            <div className={`max-md:order-3 max-md:mt-3.5 md:mt-7 ${PHONE_CARD}`}>
              <NeedsPanel />
            </div>
          )}
        </aside>
      </div>
      <LeagueAbout
        title="About Roster"
        stage={stage}
        colors={
          <>
            <BandsNote />
            {!over && (
              <>
                <p>Points already scored have no color.</p>
                <SnapsNote />
                <p>
                  A chance to play is green from {CHANCE_BANDS[1]}%, amber from {CHANCE_BANDS[2]}% and red under that.
                </p>
              </>
            )}
          </>
        }
      >
        {over ? (
          <p>Points are the season&rsquo;s, by this league&rsquo;s scoring, with every week counted that it plays.</p>
        ) : (
          <>
            <p>{pointsStamp(pointsUpdatedAt)} A number marked “started” is still what he should score.</p>
            <LatelyNote />
          </>
        )}
      </LeagueAbout>
    </div>
  );
}

/** Whoever is on the roster in the league and nobody we know, by the number the platform has for him. */
function unmatchedSpots(league: League): string | null {
  const spots = league.teams.find((team) => team.mine)?.roster.filter((spot) => spot.kind === "UNMATCHED") ?? [];
  return spots.length === 0 ? null : `On your roster: ${spots.map((spot) => `${slotLabel(spot.slot)}, ${spotName(spot, league.platform)}`).join("; ")}.`;
}

/** The week in one line: both totals, and a bar cut where they meet. */
function Strip({ roster: { stage, total, opponent, setTotal } }: { roster: LeagueRoster }) {
  const { id, league } = useLeagueHere();
  const over = stage.phase === "FINISHED";
  const set = setTotal === null ? null : noteOnSet(total, setTotal, platformName(league.platform));
  return (
    <section aria-label={over ? "Your season" : "This week"} className="mb-3.5 flex-none rounded-list border border-transparent bg-board px-4 py-3 in-data-[theme=light]:border-line md:px-6 md:py-3.5 lap:mb-5 lap:px-6 lap:py-4">
      <div className="flex items-center gap-3.5 md:gap-[22px] lap:gap-4">
        <p className="min-w-0 text-[14px] leading-5 text-soft lap:text-note lap:leading-[1.3]">
          {over ? "Your best lineup, points this season" : opponent ? "You" : `Your best lineup, week ${stage.week}`}
          <b className={TOTAL}>{points(total)}</b>
        </p>
        {opponent && (
          <>
            <Link
              href={viewPath(id, "matchup")}
              aria-label={`${gapWordsOf(total, opponent)}. Open the matchup`}
              className="relative flex h-3 lap:h-2.5 min-w-10 flex-1 rounded-[6px] bg-(--unlit) after:absolute after:-inset-y-4 after:inset-x-0"
            >
              <span className="rounded-l-[6px] bg-[linear-gradient(90deg,var(--fill-foot),var(--fill))]" style={{ width: `${share(total, opponent.total)}%` }} />
            </Link>
            <p className="max-w-[40%] min-w-0 text-right text-[14px] leading-5 break-words text-soft lap:text-note lap:leading-[1.3]">
              {opponent.name}
              <b className={TOTAL}>{points(opponent.total)}</b>
            </p>
          </>
        )}
      </div>
      {set && <p className="mt-1 text-[14px] leading-5 text-soft lap:mt-0.5 lap:text-note lap:leading-[1.3]">{set}</p>}
    </section>
  );
}

const TOTAL = "block text-[27px] leading-[1.1] font-semibold tracking-[-0.03em] text-text [font-stretch:118%] md:text-[38px] lap:text-score";

/** The first total's share of the two, in percent; half of the bar when there is nothing to share out. */
const share = (one: number, other: number) => (one + other > 0 ? Math.min(100, Math.max(0, (100 * one) / (one + other))) : 50);

function gapWordsOf(total: number, opponent: NonNullable<LeagueRoster["opponent"]>): string {
  const { words, by } = gapWords({ ...opponent, total }, opponent);
  return by ? `${words} ${by}` : words;
}

/** Slot, player, game, points, usually, last three, snaps. A phone keeps the first four. */
function Table({ lineup, bench, reserve, over }: Pick<LeagueRoster, "lineup" | "bench" | "reserve"> & { over: boolean }) {
  const columns = over ? 5 : 7;
  return (
    <table className={LIST_TABLE}>
      <caption className="sr-only">Your best lineup, then your bench</caption>
      <colgroup>
        <col className="w-11 md:w-[74px] lap:w-[58px]" />
        <col />
        {!over && <col className="w-[76px] md:w-[110px] full:w-[140px] lap:w-[76px] lap:lg:w-[118px] lap:full:w-[150px]" />}
        <col className="w-[72px] md:w-[104px] full:w-[150px] lap:w-[146px] lap:full:w-[160px]" />
        <col className="w-[96px] max-md:hidden full:w-[150px] lap:w-[62px] lap:wide:w-[74px] lap:full:w-[132px]" />
        <col className="w-[96px] max-md:hidden full:w-[150px] lap:w-[62px] lap:wide:w-[74px] lap:full:w-[132px]" />
        {!over && <col className="w-[86px] max-md:hidden full:w-[150px] lap:w-[62px] lap:wide:w-[74px] lap:full:w-[132px]" />}
      </colgroup>
      <thead>
        <tr className={LIST_HEAD}>
          <th scope="col">
            <span className="sr-only">Spot</span>
          </th>
          <th scope="col" className="pl-2! text-left md:pl-3!">{over ? "The season’s best lineup" : "Your best lineup"}</th>
          {!over && <th scope="col" className="text-left">Game</th>}
          <th scope="col">
            <span className="lap:block lap:w-[58px]">Points</span>
          </th>
          <th scope="col" className="max-md:hidden">{over ? "A game" : "Usually"}</th>
          <th scope="col" className="max-md:hidden">Last three</th>
          {!over && <th scope="col" className="max-md:hidden">Snaps</th>}
        </tr>
      </thead>
      <tbody>
        {lineup.map((line, i) => (
          <Row key={`${line.slot}-${i}`} line={line} over={over} />
        ))}
      </tbody>
      {bench.length > 0 && (
        <tbody>
          <GroupHead span={columns} name="Bench" note="" />
          {bench.map((line) => (
            <Row key={line.player!.id} line={line} over={over} />
          ))}
        </tbody>
      )}
      {reserve.length > 0 && (
        <tbody>
          <GroupHead span={columns} name="Injured reserve" note="" />
          {reserve.map((line) => (
            <Row key={line.player!.id} line={line} over={over} />
          ))}
        </tbody>
      )}
    </table>
  );
}

function Row({ line, over }: { line: LeagueRosterLine; over: boolean }) {
  const { bands, league } = useLeagueHere();
  const { player, label, points: figure, scored, counted, unknown, differs, lastThree, snapShare, odds } = line;
  const spot = (
    <td className="pl-2.5 text-[13px] text-mute md:pl-[18px] md:text-[16px] lap:pl-5 lap:text-note">
      {label ?? <span className="sr-only">Bench</span>}
    </td>
  );
  if (player === null) {
    return (
      <tr className={ROW}>
        {spot}
        <td colSpan={over ? 4 : 6} className="px-2 text-mute md:px-3">
          {unknown ? `${UNKNOWN_STARTER}, ${NOT_COUNTED}` : "Empty: nobody on your roster can start here"}
        </td>
      </tr>
    );
  }
  const game = gameOf(player, scored);
  const caption = counted ? pointsCaption(scored, player) : NOT_COUNTED;
  const percent = snapShare === null ? null : Math.round(snapShare * 100);
  return (
    <tr className={ROW}>
      {spot}
      <td className="relative py-1.5 pr-1 pl-2 md:pl-3 lap:max-w-0 lap:py-0">
        <span className="flex min-w-0 items-center gap-[11px] lap:gap-3">
          <TeamChip team={player.team} className="max-md:hidden" />
          <span className={`leading-[1.25] ${ONE_LINE}`}>
            <span className={NAME}>
              <PlayerName player={player} className={`break-words ${scored ? "text-soft" : ""}`} />
              {odds !== null && !over && !player.started && <Odds odds={odds} />}
              {differs && (
                <Tag title={`Not how ${platformName(league.platform)} has your lineup`}>{differs === "BENCHED" ? "On your bench" : "You’re starting him"}</Tag>
              )}
            </span>
            <span className={`block ${AFTER_NAME}`}>
              <PositionAndTeam player={player} />
            </span>
          </span>
        </span>
      </td>
      {!over && (
        <td className="px-1 text-[14px] leading-[1.3] text-soft md:text-[15px] lap:text-note lap:whitespace-nowrap lap:max-lg:leading-[1.15]">
          {game ? (
            <>
              {game.who}{" "}
              <span className="block text-[13.5px] text-mute lap:text-fine lap:lg:ml-0.5 lap:lg:inline">{game.when}</span>
            </>
          ) : (
            <span className="text-mute">{player.away === "BYE" ? "Bye" : "–"}</span>
          )}
        </td>
      )}
      <td className="px-1">
        <div className="lap:flex lap:items-center lap:gap-2">
        <Box
          lead
          size="h-9 lap:h-boxlet"
          className="lap:min-w-[58px]"
          tone={!counted ? "none" : over || scored ? "plain" : toneOf(player.position, figure, bands)}
          value={figure === null ? null : points(figure)}
          missing={pointsCaption(scored, player)}
        />
        {(!over || !counted) && <small className="block text-center text-[12px] leading-[1.3] text-mute lap:text-fine lap:whitespace-nowrap">{caption === "projected" ? <span className="sr-only">projected</span> : caption}</small>}
        </div>
      </td>
      <td className="px-1.5 max-md:hidden">
        <Box tone={toneOf(player.position, player.usual, bands)} value={player.usual === null ? null : points(player.usual)} />
      </td>
      <td className="px-1.5 max-md:hidden">
        <Box tone={toneOf(player.position, lastThree, bands)} value={lastThree === null ? null : points(lastThree)} />
      </td>
      {!over && (
        <td className="px-1.5 max-md:hidden">
          <Box tone={snapTone(player.position, percent)} value={percent === null ? null : `${percent}%`} missing="none on record" />
        </td>
      )}
    </tr>
  );
}

/** The chance he plays, for a man on the injury list who isn't near certain to. */
function Odds({ odds }: { odds: number }) {
  const percent = Math.round(odds * 100);
  if (percent >= 90) return null;
  return <Box tone={chanceTone(percent)} value={`${percent}% to play`} size="h-[22px]" className="ml-2 lap:ml-0 lap:flex-none lap:self-center inline-flex! min-w-0! rounded-[6px]! px-1.5! align-[1px] text-[12px]!" />;
}

/** Three things at most, each from a rule in the API and each with a page that shows why. */
function Next({ moves, roster: { stage } }: { moves: readonly LeagueMove[]; roster: LeagueRoster }) {
  const { id } = useLeagueHere();
  return (
    <section>
      <h2 className={`mt-5 ${SIDE_HEADING}`}>Do these next</h2>
      {moves.length === 0 ? (
        <p className="mt-2 text-soft lap:mt-1 lap:text-note">
          {stage.phase === "FINISHED"
            ? "Nothing. The season is over."
            : stage.mine === "OUT"
              ? "Nothing. Your season is over."
              : "Nothing right now. Your best lineup is set, and nobody free would make it better."}
        </p>
      ) : (
        <ol className="mt-3.5 lap:mt-2">
          {moves.map((move, i) => {
            const { title, body } = moveWords(move);
            const button = nextLink(id, move);
            return (
              <li key={`${move.kind}-${move.player.id}`} className="flex gap-3.5 border-t border-seam py-4 lap:gap-3 lap:py-3.5">
                <span aria-hidden className="grid size-[30px] lap:size-6 lap:text-note flex-none place-items-center rounded-full bg-fill font-bold text-on-fill">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[17px] leading-[1.25] font-[620] break-words max-md:text-[16px] lap:text-name">{title}</h3>
                  <p className="mt-1 text-soft lap:mt-0.5 lap:text-note">{body}</p>
                  {button && (
                    <Link href={button.href} className="inline-flex min-h-11 items-center text-lit underline underline-offset-4 md:min-h-10 touch:min-h-11 lap:min-h-press lap:text-note">
                      {button.label}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function nextLink(league: number, { kind, player, other }: LeagueMove): { label: ReactNode; href: string } | null {
  switch (kind) {
    case "PICKUP":
      return { label: "Try the swap", href: `${viewPath(league, "waivers")}?try=${player.id}${other ? `:${other.id}` : ""}` };
    case "REPLACE":
      return other === null ? { label: "See who’s free", href: viewPath(league, "waivers") } : null;
    case "BACKUP":
      return { label: "See the injury list", href: "/injuries" };
    default:
      return null;
  }
}

