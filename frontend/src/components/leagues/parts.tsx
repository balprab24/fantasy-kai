"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { pointsTone, rankTone, type BoxTone, type PointBands } from "@/lib/bands";
import { kickoffShort } from "@/lib/kickoff";
import { awayWords, doingWords, notCountedWords } from "@/lib/leaguePages";
import { platformName } from "@/lib/leagues";
import { ordinal, positionHue, positionName } from "@/lib/positions";
import { matchupShort } from "@/lib/teams";
import type { LeaguePlayer, LeagueStage } from "@/lib/types";
import { ListCredits } from "../Attribution";
import { BUTTON_SECONDARY, LINK_QUIET } from "../ui/buttons";
import { Select } from "../ui/Select";
import { StatBox } from "../ui/StatBox";
import { useLeagueHere } from "./LeagueContext";

/** What the four views of a league are drawn from. */

/** A league calls a defense D/ST. */
export const positionLetters = (position: string) => (position === "DST" ? "D/ST" : position);

/** The bands are made from these. A kicker's or a defense's points are given and not judged. */
const JUDGED = ["QB", "RB", "WR", "TE"];
export const toneOf = (position: string, points: number | null, bands: PointBands | null): BoxTone =>
  pointsTone(points, JUDGED.includes(position) ? bands : null);

/** A view's own part of the screen: from md it scrolls by itself, and a phone scrolls the page. */
export const VIEW = "min-h-0 flex-1 md:overflow-y-auto [scrollbar-width:thin]";
/** The same with a panel beside it where there is room, each scrolling by itself. Under that the panel comes after. */
export const VIEW_AND_PANEL = `${VIEW} wide:grid wide:grid-cols-[minmax(0,1fr)_380px] wide:gap-[18px] wide:overflow-visible full:grid-cols-[minmax(0,1fr)_440px]`;
/** A list on its own ground, to the edges of a phone. `relative` keeps what only a screen reader is told inside it. */
export const LIST =
  "relative min-h-0 bg-list [scrollbar-width:thin] max-md:-mx-3 max-md:border-t max-md:border-line md:rounded-list md:border md:border-line wide:overflow-y-auto";
export const SIDE = "relative rounded-list border border-transparent bg-board px-5 pb-5 [scrollbar-width:thin] in-data-[theme=light]:border-line max-wide:mt-3.5 wide:min-h-0 wide:overflow-y-auto";
export const SIDE_HEADING = "text-[24px] leading-[1.1] font-[620] tracking-[-0.02em] [font-stretch:118%]";
export const NOTE = "text-[14px] leading-5 text-mute";

/** A figure, or a dash that says what is missing. */
export function Box({ tone, value, missing = "no numbers yet", said, lead = false, title, size = "h-10", className = "" }: {
  tone: BoxTone;
  value: ReactNode | null;
  missing?: string;
  /** After the figure, for a screen reader. */
  said?: string;
  lead?: boolean;
  title?: string;
  /** Its height. */
  size?: string;
  className?: string;
}) {
  return (
    <StatBox tone={value === null ? "none" : tone} lead={lead} title={title} className={`${size} ${className}`}>
      {value === null ? (
        <>
          <span aria-hidden>–</span>
          <span className="sr-only">{missing}</span>
        </>
      ) : (
        <>
          {value}
          {said && <span className="sr-only"> {said}</span>}
        </>
      )}
    </StatBox>
  );
}

/** "QB10": his place at his position for the rest of the season, on the color of how good that is. */
export function RankBox({ player, over, size, className = "" }: { player: LeaguePlayer; over: boolean; size?: string; className?: string }) {
  const { position, rank } = player;
  return (
    <Box
      tone={rankTone(position, rank)}
      value={rank === null ? null : `${positionLetters(position)}${rank}`}
      title={rank === null ? undefined : `${ordinal(rank)} ${positionName(position)} ${over ? "of the season" : "for the rest of the season"}`}
      size={size}
      className={`text-[14.5px] ${className}`}
    />
  );
}

/** A row of a view's table. Its cells own the line over it, as every list's do. */
export const ROW = "[&>*]:h-[60px] [&>*]:border-t [&>*]:border-line hover:[&>*]:bg-hover";

/** His name, which opens him from anywhere in his part of the row. A defense has no page, so its name is only that. */
export function PlayerName({ player, className = "" }: { player: LeaguePlayer; className?: string }) {
  const { league } = useLeagueHere();
  const look = `text-[16.5px] font-semibold ${className}`;
  if (player.playerId === null) return <span className={look}>{player.name}</span>;
  return (
    <Link
      href={`/players/${player.playerId}?season=${league.season}${league.scoringProfileId === null ? "" : `&profileId=${league.scoringProfileId}`}`}
      scroll={false}
      prefetch={false}
      className={`covers-row hover:text-lit hover:transition-colors ${look}`}
    >
      {player.name}
    </Link>
  );
}

/** "WR Broncos" is said by `PosTag`; this is the short one, for a row that has his game on it too. */
export function PositionAndTeam({ player, children }: { player: LeaguePlayer; children?: ReactNode }) {
  return (
    <span className="text-[13.5px] text-mute">
      <b className="font-semibold" style={{ color: positionHue(player.position) }} title={positionName(player.position)}>
        {positionLetters(player.position)}
      </b>{" "}
      {player.team ?? "No team"}
      {children}
    </span>
  );
}

/** "vs NYG" and "Mon 8:15"; why he has none, when he has none. */
export function gameOf(player: LeaguePlayer, scored = false): { who: string; when: string } | null {
  if (player.opponent === null || player.home === null) return null;
  return {
    who: matchupShort(player.opponent, player.home),
    when: scored ? "Final" : player.started ? "Started" : kickoffShort(player.kickoff),
  };
}

/** Under a man's points this week, when they are not what he should score. */
export const noPointsCaption = (player: LeaguePlayer) => (player.away === null ? null : awayWords(player.away));

export const Tag = ({ children, lit = false, title }: { children: ReactNode; lit?: boolean; title?: string }) => (
  <em
    title={title}
    className={`ml-2 inline-block rounded-[6px] border px-[5px] align-[1px] text-[12px] leading-[1.4] font-semibold whitespace-nowrap not-italic ${lit ? "border-fill bg-fill text-on-fill" : "border-edge text-text"}`}
  >
    {children}
  </em>
);

/** What is left out of the page, and what its colors mean. Ends whatever scrolls, so it has the credits too. */
export function Notes({ stage, unmatched, children }: { stage: LeagueStage | null; unmatched: number; children?: ReactNode }) {
  const { league } = useLeagueHere();
  const notCounted = stage && notCountedWords(stage.notCounted);
  return (
    <div className={`px-3 pt-[18px] pb-6 md:px-[18px] ${NOTE}`}>
      <div className="grid max-w-[66em] gap-1.5">
        {children}
        {notCounted && <p>{notCounted}</p>}
        {unmatched > 0 && (
          <p>
            {unmatched === 1 ? "One roster spot has a player" : `${unmatched} roster spots have players`} we couldn&rsquo;t match to anybody on{" "}
            {platformName(league.platform)}, so {unmatched === 1 ? "he isn’t" : "they aren’t"} in any number here.
          </p>
        )}
      </div>
      <ListCredits />
    </div>
  );
}

/** What the colors of the points mean, with the ones this league's scoring uses. */
export function BandsNote() {
  const { bands } = useLeagueHere();
  return bands === null ? null : (
    <p>
      A week&rsquo;s points are bright green from {bands[0]}, green from {bands[1]}, amber from {bands[2]} and red under that. Kickers and defenses
      aren&rsquo;t judged.
    </p>
  );
}

/** A view with nothing to draw: what it says instead, and the credits a view ends with. */
export function Instead({ children }: { children: ReactNode }) {
  return (
    <div className={`${VIEW} flex flex-col justify-between gap-10`}>
      <div className="max-w-[44em] border-t border-line pt-6">{children}</div>
      <div className={NOTE}>
        <ListCredits />
      </div>
    </div>
  );
}

/** What stands in the way of a page being about this week, and what to do about it. */
export function StageNote({ stage }: { stage: LeagueStage }) {
  const { update, updateLabel } = useLeagueHere();
  if (stage.mine !== "NOT_LOADED") return null;
  return (
    <div role="status" className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-list border border-edge px-[18px] py-2.5 text-[15px]">
      <p className="min-w-0 flex-1 basis-64">
        {stage.playoffs ? "The playoffs have started since we last read this league, so we don’t know who plays whom." : doingWords("NOT_LOADED")} Bring it up to date
        to load them.
      </p>
      <button type="button" onClick={update} className={BUTTON_SECONDARY}>
        {updateLabel}
      </button>
    </div>
  );
}

/** Which team is theirs, asked wherever a view can't be drawn without it. */
export function TeamPicker({ label, className = "" }: { label: string; className?: string }) {
  const { league, chooseTeam, choosing } = useLeagueHere();
  return (
    <Select
      label={label}
      className={className}
      value={league.myTeamExternalId ?? ""}
      disabled={choosing}
      onChange={(e) => e.target.value && chooseTeam(e.target.value)}
    >
      {league.myTeamExternalId === null && <option value="">Pick a team</option>}
      {league.teams.map((team) => (
        <option key={team.externalTeamId} value={team.externalTeamId}>
          {team.name}
        </option>
      ))}
    </Select>
  );
}

export function AskForTeam() {
  const { league } = useLeagueHere();
  return (
    <div>
      <h2 className="type-row">Which team is yours?</h2>
      <p className="mt-2 text-soft">
        {league.platform === "sleeper" && "Your Sleeper account doesn’t manage a team here. "}Pick it to see its matchup, its lineup and who to pick up.
      </p>
      <TeamPicker label="Your team" className="mt-4 w-72 max-w-full" />
    </div>
  );
}

/** A view that didn't load, in the words the API gave. */
export function Failed({ title = "This page didn’t load", message, retry, children }: {
  title?: string;
  message: string;
  /** Left out where asking again would get the same answer. */
  retry?: () => void;
  children?: ReactNode;
}) {
  return (
    <Instead>
      <div role="alert">
        <h2 className="type-row">{title}</h2>
        <p className="mt-2 text-soft">
          {message}{" "}
          {retry && (
            <button type="button" onClick={retry} className={`min-h-11 text-text ${LINK_QUIET}`}>
              Try again
            </button>
          )}
        </p>
        {children}
      </div>
    </Instead>
  );
}

