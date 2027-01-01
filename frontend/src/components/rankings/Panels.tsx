"use client";

import Link from "next/link";
import { formatPoints, gamesLabel, type BoardRow } from "@/lib/board";
import { perGameTone, pointsTone, snapTone, type BoxTone, type PointBands } from "@/lib/bands";
import type { WeekItem } from "@/lib/boardColumns";
import { injuryTitle, nextManOf, oddsOf } from "@/lib/injuries";
import { kickoffLabel } from "@/lib/kickoff";
import { recentGames } from "@/lib/playerView";
import { availabilityBadge } from "@/lib/projections";
import { useGamelog } from "@/lib/queries";
import { accuracyLines, gameLine, goodToKnow, isKicker, pickName, pickReasons, started, type Pick as Pickup } from "@/lib/streamers";
import { matchup } from "@/lib/teams";
import type { Game, GamelogWeek, InjuredPlayer, MemberBoardRow, ProjectionRow, Scope } from "@/lib/types";
import { useLate } from "@/lib/useLate";
import { signed, whyRows } from "@/lib/weekChanges";
import { QUALITY_WORDS } from "../quality";
import { BUTTON_SECONDARY, LINK_QUIET } from "../ui/buttons";
import { PosTag } from "../ui/PosTag";
import { StatBox } from "../ui/StatBox";
import { Box, Boxes, Lead, Lines, Plate, type PanelLine } from "./PanelParts";

/** Whose panel it is and what his figures are scored by: what each of these needs to ask for the rest. */
interface About {
  profileId: number | null;
  season: number;
  /** The points his boxes are judged by. */
  bands: PointBands | null;
  /** Where his team plays this week, for the photo; null when it doesn't, or in a season that is over. */
  stadium: string | null;
  href: string;
  onOpen: () => void;
}

/**
 * His page has the rest: every game, every season, the injury and the scoring side by side. It stays in reach at
 * the panel's foot while what is over it scrolls.
 */
function OpenHisPage({ name, href, onOpen }: { name: string; href: string; onOpen: () => void }) {
  return (
    <p className="sticky -bottom-5 -mb-5 mt-[18px] bg-board px-5 pb-5 lap:-bottom-inset lap:-mb-inset lap:mt-3 lap:px-inset lap:pb-inset before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-[linear-gradient(transparent,var(--board))]">
      <Link href={href} scroll={false} prefetch={false} onClick={onOpen} aria-label={`Open ${name}’s page`} className={`${BUTTON_SECONDARY} w-full`}>
        Open his page
      </Link>
    </p>
  );
}

const mean = (values: readonly number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** What his team has had him do lately. The API's own game log, so it is there for anybody who has played. */
function Role({ playerId, position, profileId, season }: { playerId: number; position: string } & Pick<About, "profileId" | "season">) {
  const asked = useLate(playerId, 250);
  const log = useGamelog(asked, profileId, season);
  // While the next man's log is on its way the last one's is still here, and it isn't his.
  const games = log.data?.playerId === playerId ? recentGames(log.data.weeks, 3) : null;
  if (games !== null && games.length === 0) return null;
  const of = (read: (g: GamelogWeek) => number | null) => mean((games ?? []).flatMap((g) => read(g) ?? []));
  const snaps = of((g) => g.snapPct);
  const [targets, carries, passes] = [of((g) => g.usage.targets), of((g) => g.usage.rushAtt), of((g) => g.usage.passAtt)];
  const box = (value: number | null, tone: BoxTone, figure: string) => (
    <StatBox tone={tone} className="h-[46px] lap:h-box lap:text-figure">
      {value === null ? "–" : figure}
    </StatBox>
  );
  const title = games === null || games.length >= 3 ? "His role, last three games" : `His role, last ${games.length === 1 ? "game" : "two games"}`;
  return (
    <Boxes title={title}>
      <Box label="Snaps">{box(snaps, snapTone(position, snaps), `${Math.round(snaps ?? 0)}%`)}</Box>
      {position === "QB" ? (
        <Box label="Passes">{box(passes, perGameTone(position, "pass_att", passes), formatPoints(passes ?? 0))}</Box>
      ) : (
        <Box label="Targets">{box(targets, perGameTone(position, "targets", targets), formatPoints(targets ?? 0))}</Box>
      )}
      <Box label="Carries">{box(carries, perGameTone(position, "rush_att", carries), formatPoints(carries ?? 0))}</Box>
    </Boxes>
  );
}

function LastWeeks({ season, bands }: { season: MemberBoardRow | undefined } & Pick<About, "bands">) {
  if (!season?.recentWeeks.length) return null;
  return (
    <Boxes title={season.recentWeeks.length === 4 ? "Last four weeks" : "His weeks so far"}>
      {season.recentWeeks.map(({ week, points }) => (
        <Box key={week} label={`Wk ${week}`}>
          <StatBox tone={pointsTone(points, bands)} className="h-[46px] lap:h-box lap:text-figure" title={points === null ? "No game that week" : undefined}>
            {points === null ? "–" : formatPoints(points)}
          </StatBox>
        </Box>
      ))}
    </Boxes>
  );
}

/** Whether he'll play, ahead of the reasons, when that is a question at all. */
function chance(row: ProjectionRow, hurt: InjuredPlayer | undefined): PanelLine[] {
  if (row.locked) return [];
  if (row.outOnSleeper) return [{ key: "chance", label: "Out on Sleeper", note: "Not official yet" }];
  if (hurt && hurt.reason !== "CLEARED") {
    const odds = oddsOf(hurt);
    const note = injuryTitle(hurt.injury);
    if (odds.kind === "chance") return [{ key: "chance", label: odds.words.replace(/^./, (c) => c.toUpperCase()), figure: `${odds.percent}%`, note }];
    if (odds.kind !== "none") return [{ key: "chance", label: odds.kind === "out" ? "Out" : "Hurt, no odds yet", note: odds.kind === "out" ? `${note}, ${odds.words}` : odds.words }];
  }
  const badge = availabilityBadge(row.availability.status);
  return badge ? [{ key: "chance", label: badge.label, note: badge.note }] : [];
}

/** This week: his points, what each thing moved them by, and what they are made of lately. */
export function WeekPanel({ item, hurt, week, profileId, season, bands, stadium, href, onOpen }: { item: WeekItem; hurt: InjuredPlayer | undefined; week: number | null } & About) {
  const { row } = item;
  const rank = `${row.position}${row.positionRank ?? ""}`;
  return (
    <>
      <Plate stadium={stadium} team={row.team} name={row.name}>
        <PosTag position={row.position} team={row.team} />, {matchup(row.opponent, row.home)}, {row.locked ? "started" : kickoffLabel(row.kickoff)}
      </Plate>
      <Lead figure={formatPoints(row.points)}>
        {row.locked ? "was projected" : "should score"}
        <br />
        {rank} {week === null ? "this week" : `in Week ${week}`}
      </Lead>
      <Lines
        lines={[
          ...chance(row, hurt),
          ...whyRows(row).map(({ key, label, reason, figure, kind }) => ({
            key, label, figure,
            note: kind === "usual" || key === "rounding" ? null : reason,
            gained: figure.startsWith("+") && key !== "rounding",
            quiet: kind === "none",
          })),
        ]}
      />
      <Role playerId={row.playerId} position={row.position} profileId={profileId} season={season} />
      <LastWeeks season={item.season} bands={bands} />
      <OpenHisPage name={row.name} href={href} onOpen={onOpen} />
    </>
  );
}

/** A season: his number on this board, and what it is made of. */
export function SeasonPanel({ row, scope, profileId, season, bands, stadium, href, onOpen }: { row: BoardRow & MemberBoardRow; scope: Scope } & About) {
  const lines: PanelLine[] = [
    {
      key: "average", label: "Points a game", figure: formatPoints(row.pointsPerGame),
      note: row.quality && row.ppgPosRank !== null ? `${row.position}${row.ppgPosRank} by points a game, ${QUALITY_WORDS[row.quality]}` : null,
    },
    ...(scope === "per_game" ? [{ key: "total", label: "Points", figure: formatPoints(row.points) }] : []),
    ...(row.recentPpg === null ? [] : [{ key: "recent", label: "Last four weeks, a game", figure: formatPoints(row.recentPpg) }]),
    ...(row.form === null ? [] : [{ key: "form", label: "Against his season", figure: signed(row.form), gained: row.form > 0 }]),
    // A phone has no Usage columns, so his season's are here.
    ...(!row.usage ? [] : [
      row.position === "QB" ? { key: "passes", label: "Pass attempts", figure: String(row.usage.passAtt) } : { key: "targets", label: "Targets", figure: String(row.usage.targets) },
      { key: "carries", label: "Carries", figure: String(row.usage.rushAtt) },
    ]),
  ];
  const games = gamesLabel(row.gamesPlayed);
  return (
    <>
      <Plate stadium={stadium} team={row.team} name={row.name}>
        <PosTag position={row.position} team={row.team} />
      </Plate>
      <Lead figure={formatPoints(row.value)}>
        {scope === "per_game" ? `a game over ${games}` : `points in ${games}`}
        <br />
        {row.position}
        {row.posRank} {scope === "last4" ? "the last four weeks" : `in ${season}`}
      </Lead>
      <Lines lines={lines} />
      <Role playerId={row.playerId} position={row.position} profileId={profileId} season={season} />
      <LastWeeks season={row} bands={bands} />
      <OpenHisPage name={row.name} href={href} onOpen={onOpen} />
    </>
  );
}

/** Ruled out: what he has, and who is in for him. */
export function OutPanel({ hurt, played, week, bands, stadium, href, onOpen }: {
  hurt: InjuredPlayer;
  /** His season, when he has one. */
  played: MemberBoardRow | undefined;
  week: number | null;
} & Pick<About, "bands" | "stadium" | "href" | "onOpen">) {
  const { player } = hurt;
  const odds = oddsOf(hurt);
  const next = nextManOf(hurt);
  return (
    <>
      <Plate stadium={stadium} team={player.team} name={player.name}>
        <PosTag position={player.position} team={player.team} />, {matchup(hurt.opponent, hurt.home)}
      </Plate>
      <Lead figure="Out">
        {injuryTitle(hurt.injury)}
        <br />
        {odds.words}
      </Lead>
      <Lines
        lines={[
          ...(hurt.ifHePlays ? [{ key: "usual", label: "What he usually scores", figure: formatPoints(hurt.ifHePlays.usual) }] : []),
          ...(next.kind === "nobody" ? [] : [{
            key: "next", label: `${next.name} is next up`,
            note: next.kind === "named" ? next.why : `${next.from[0].toUpperCase()}${next.from.slice(1)}${next.hurt ? ", and hurt too" : ""}`,
            figure: next.kind === "number" ? next.points : undefined,
          }]),
        ]}
      />
      <LastWeeks season={played} bands={bands} />
      <OpenHisPage name={player.name} href={href} onOpen={onOpen} />
      <p className="mt-3 px-5 text-center text-soft lap:mt-2 lap:px-inset lap:text-note">
        <Link href="/injuries" className={LINK_QUIET}>
          Everybody who is hurt{week === null ? "" : ` in Week ${week}`}
        </Link>
      </p>
    </>
  );
}

/** A kicker or a defense: an average one, and what moved this one from there. */
export function PickPanel({ pick, of, week, game, hurt, now }: {
  pick: Pickup;
  /** How many are listed. */
  of: number;
  week: number;
  game: Game | undefined;
  hurt: readonly InjuredPlayer[];
  now: number;
}) {
  const facts = goodToKnow(pick, game, hurt, now);
  const kicks = accuracyLines(pick);
  const owner = pick.owner && (pick.owner.mine ? "On your team" : `${pick.owner.team} has ${isKicker(pick) ? "him" : "them"}`);
  return (
    <>
      <Plate stadium={game?.stadium?.id ?? null} team={pick.team} name={pickName(pick)}>
        {isKicker(pick) ? <PosTag position="K" team={pick.team} /> : <PosTag position="DEF" />}, {gameLine(pick)}
      </Plate>
      <Lead figure={formatPoints(pick.points)}>
        {started(pick, now) ? "was projected" : "should score"}
        <br />
        {pick.rank} of {of} in Week {week}
      </Lead>
      <Lines
        lines={[
          ...pickReasons(pick, game).map(({ key, label, figure, kind }) => ({ key, label, figure, gained: kind === "gained", quiet: kind === "rounding" })),
          ...(owner ? [{ key: "owner", label: owner }] : []),
        ]}
      />
      {(facts.length > 0 || kicks.length > 0) && (
        <section className="mt-4 lap:mt-2.5">
          <h3 className="mb-[7px] px-5 text-[14px] font-medium text-mute lap:mb-1 lap:px-inset lap:text-note">Good to know, not counted</h3>
          <Lines lines={[...facts.map((fact) => ({ key: fact, label: fact, quiet: true })), ...kicks.map(({ from, made }) => ({ key: from, label: from, note: made, beside: true, quiet: true }))]} />
        </section>
      )}
      <p className="mt-[18px] px-5 lap:mt-3 lap:px-inset">
        <Link href="/streamers" className={`${BUTTON_SECONDARY} w-full`}>
          Who to pick up
        </Link>
      </p>
    </>
  );
}
