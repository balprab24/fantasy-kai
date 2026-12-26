"use client";

import { useState } from "react";
import { STARTERS, bandFor, formatPoints, gamesLabel } from "@/lib/board";
import { ageOn } from "@/lib/player";
import { lastWeekPlayed, starterShare } from "@/lib/playerView";
import { ordinal, positionName, positionPlural } from "@/lib/positions";
import { teamNickname } from "@/lib/teams";
import type { CareerSeason, PlayerDetail, ScoringProfile } from "@/lib/types";
import { QUALITY_TEXT, QUALITY_WORDS } from "../rankings/PlayerRow";
import { DetailPanel } from "../ui/DetailPanel";
import { FormatBar } from "../ui/FormatBar";
import { SeasonSelect } from "../ui/SeasonSelect";
import { SECTION_HEADING, Section } from "../ui/Section";
import { Skeleton } from "../ui/StatusMessage";

/** nflverse roster codes worth a sentence. Anything else is shown as it comes. */
const STATUS: Record<string, string> = {
  RES: "On reserve",
  INA: "Inactive",
  CUT: "Released",
  DEV: "On the practice squad",
  RET: "Retired",
  UFA: "Free agent",
};

export interface OverallRank {
  rank: number | null;
  outside: boolean;
  loading: boolean;
  stale: boolean;
}

/** What the season the page is on came back as: still being scored, not scored, or his line. */
export interface SeasonAnswer {
  /** The season the page is on; null until it is known, and for a player with no games at all. */
  season: number | null;
  line: CareerSeason | null;
  loading: boolean;
  /** The career could not be scored: say so, rather than "no games". */
  failed: boolean;
  /** Another ruleset is being scored, and these are the last one's figures. */
  stale: boolean;
}

/**
 * Who he is and what his season is worth: his name, the few words that place him, and across from
 * them the one number the page is about. His name is the headline, because he is the answer to
 * whatever opened the page.
 *
 * Every figure here is the API's. The age is arithmetic on his birth date, worked out in the
 * browser: this only renders after the player has been fetched there.
 */
export function PlayerHead({
  player,
  answer,
  scoringLabel,
  scored,
  current,
}: {
  player: PlayerDetail;
  answer: SeasonAnswer;
  scoringLabel: string;
  /** False for a position v1 does not score, which has no points to lead with. */
  scored: boolean;
  /** The season being played now, the only one still moving. */
  current: number;
}) {
  const [today] = useState(() => new Date());
  const age = ageOn(player.birthDate, today);
  const position = positionName(player.position);
  const status = player.status && player.status !== "ACT" ? player.status : null;
  const { line } = answer;
  const through = line && line.season === current ? lastWeekPlayed(line) : null;

  return (
    <header className="flex flex-col gap-x-10 gap-y-5 pt-2 pb-6 md:flex-row md:items-end md:justify-between md:pt-7 md:pb-9">
      <div className="min-w-0">
        <h1 id="player-name" className="type-title text-[42px] leading-none break-words md:text-[clamp(56px,5vw,88px)]">
          {player.name}
        </h1>
        <p className="mt-3 text-[16px] leading-[23px] text-soft md:mt-4 md:text-[18px] md:leading-[27px]">
          {position[0].toUpperCase() + position.slice(1)}, {player.team === null ? "no team" : teamNickname(player.team)}.
          {age !== null && ` ${age} years old.`}
          {status && <span title={`Roster status: ${status}`}> {STATUS[status] ?? status}.</span>}
        </p>
      </div>
      {scored && (line || answer.loading) && (
        <div className={`shrink-0 transition-opacity ${answer.stale ? "opacity-60" : ""}`}>
          {line ? (
            <p className="flex items-center gap-x-4 md:block md:text-right">
              <span className="type-big text-[52px] text-lit md:text-[64px]">{formatPoints(line.points)}</span>
              <span className="text-[15.5px] leading-[22px] text-soft md:mt-2.5 md:block md:text-[17px] md:leading-6">
                points in {gamesLabel(line.gamesPlayed)}
                <span className="block">
                  {scoringLabel}, {through === null ? line.season : `through Week\u00a0${through}`}
                </span>
              </span>
            </p>
          ) : (
            <Skeleton className="h-[52px] w-44 md:h-[122px] md:w-56" />
          )}
        </div>
      )}
    </header>
  );
}

/**
 * His season in four numbers, each with what it means under it: per game, his place at his
 * position and on the whole board, and the weeks he was worth starting. The places are the board's
 * own; the weeks are a count of the API's weekly ranks. Nothing is scored here.
 */
export function SeasonFigures({
  position,
  answer,
  scored,
  overall,
}: {
  position: string;
  answer: SeasonAnswer;
  scored: boolean;
  overall: OverallRank;
}) {
  const { season, line, loading, failed, stale } = answer;
  const starters = Object.hasOwn(STARTERS, position) ? STARTERS[position as keyof typeof STARTERS] : undefined;
  const starts = line ? starterShare(line.weeks, starters) : null;
  const quality = line ? bandFor(line.posRank, position) : null;

  return (
    <Section title={season === null ? "His season" : `His ${season}`}>
      {failed ? (
        <p className="py-5 text-soft">This season could not be scored. The parts below say why, and can try again.</p>
      ) : loading ? (
        Array.from({ length: scored ? 4 : 1 }, (_, i) => (
          <div key={i} className="flex h-[72px] items-center justify-between border-b border-line">
            <Skeleton className="h-9 w-52" />
            <Skeleton className="h-6 w-14" />
          </div>
        ))
      ) : line ? (
        <dl className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
          {scored ? (
            <>
              <Row label="Per game" reason={`Over ${gamesLabel(line.gamesPlayed)}`}>
                {formatPoints(line.pointsPerGame)}
              </Row>
              <Row label={`Among ${positionPlural(position)}`} reason="By season points">
                {line.posRank === null ? (
                  <None />
                ) : (
                  <span className={quality ? QUALITY_TEXT[quality] : ""} title={quality ? QUALITY_WORDS[quality] : undefined}>
                    {ordinal(line.posRank)}
                  </span>
                )}
              </Row>
              <Row label="On the whole board" reason="Every position, by season points">
                {overall.loading ? (
                  <Skeleton className="h-6 w-12" />
                ) : overall.outside ? (
                  <span className="text-mute">Below 200th</span>
                ) : overall.rank === null ? (
                  <None />
                ) : (
                  <span className={overall.stale ? "opacity-60" : ""}>{ordinal(overall.rank)}</span>
                )}
              </Row>
              {starts && (
                <Row
                  label={`Top-${starts.line} weeks`}
                  reason={`Weeks he was one of the ${starts.line} best ${positionPlural(position)}, the starters in a 12-team league`}
                >
                  {starts.starts}
                  <span className="ml-1.5 text-[17px] tracking-normal text-mute">of {starts.games}</span>
                </Row>
              )}
            </>
          ) : (
            <Row label="Games" reason="Regular season">
              {line.gamesPlayed}
            </Row>
          )}
        </dl>
      ) : (
        <p className="py-5 text-soft">
          {season === null ? "No regular-season games on record." : `No regular-season games in ${season}.`}
        </p>
      )}
    </Section>
  );
}

function Row({ label, reason, children }: { label: string; reason: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[72px] items-center justify-between gap-6 border-b border-line py-3">
      <dt className="min-w-0">
        <span className="block text-[17px] leading-[23px] font-[560]">{label}</span>
        <span className="block type-small text-soft">{reason}</span>
      </dt>
      <dd className="type-big shrink-0 text-[24px] whitespace-nowrap">{children}</dd>
    </div>
  );
}

function None() {
  return (
    <span className="text-mute">
      <span aria-hidden>–</span>
      <span className="sr-only">not ranked</span>
    </span>
  );
}

/**
 * The page's one panel: the two choices behind every number on it, which ruleset scores it and
 * which season.
 */
export function ScoringPanel({
  profiles,
  profileId,
  onProfile,
  seasons,
  season,
  onSeason,
}: {
  profiles: ScoringProfile[] | undefined;
  profileId: number | null;
  onProfile: (id: number) => void;
  /** Every season with a game, newest first. */
  seasons: number[];
  season: number | null;
  onSeason: (season: number) => void;
}) {
  return (
    <DetailPanel label="Scoring and season" sticky={false}>
      <div className="mb-3.5 flex min-h-11 items-center justify-between gap-4">
        <h2 className={SECTION_HEADING}>Scored as</h2>
        {seasons.length > 0 && season !== null && <SeasonSelect value={season} options={seasons} onChange={onSeason} />}
      </div>
      {profiles ? (
        <FormatBar profiles={profiles} selected={profileId} onSelect={onProfile} />
      ) : (
        <div className="h-[182px]" role="status" aria-label="Loading rulesets" />
      )}
    </DetailPanel>
  );
}
