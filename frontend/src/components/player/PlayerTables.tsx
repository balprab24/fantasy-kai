"use client";

import { ApiError } from "@/lib/api";
import { formatPoints, gamesLabel } from "@/lib/board";
import { playoffRound } from "@/lib/player";
import { columnsFor, printedCount, type StatSource } from "@/lib/playerStats";
import { HEAT_INVERTED, HEAT_PER_GAME, HEAT_RELEVANT, HEAT_SEASONS, HEAT_WEEK } from "@/lib/heatBands";
import { finishStep, statStep, type HeatStep } from "@/lib/playerView";
import { ordinal, positionPlural } from "@/lib/positions";
import { matchup, teamNickname } from "@/lib/teams";
import type { CareerSeason, GamelogWeek, StatKey, Usage } from "@/lib/types";
import { Skeleton, StatusMessage } from "../ui/StatusMessage";
import { NEUTRAL_TILE, StatTable, TILE, type LeadColumn } from "./StatTable";

/**
 * How brightly a fantasy tile is lit, by where the figure finished at his
 * position: 1st to 12th the brightest, then 13th to 24th, 25th to 36th, and
 * below that the darkest -- a 12-team league's first, second and third
 * string, and the rest.
 */
export function finishTone(rank: number | null): string {
  const step = finishStep(rank);
  return step === null ? NEUTRAL_TILE : TILE[step];
}

/** A box-score figure's step against the league's games, or null where the position has no cut-off for it. */
function leagueStep(table: typeof HEAT_WEEK, position: string, key: string, value: number): HeatStep | null {
  const cuts = table[position]?.[key];
  return cuts ? statStep(value, cuts, HEAT_INVERTED.includes(key)) : null;
}

/**
 * What the light in the two tables means, shown above the game log and the
 * career. Two scales share four steps, so the legend names which is which:
 * fantasy tiles are a positional rank tier (this week's, or this season's),
 * box-score tiles a percentile against history. Each key is drawn as the tile
 * it explains.
 */
export function HeatLegend({ position, per }: { position: string; per: "game" | "season" }) {
  const relevant = HEAT_RELEVANT[position];
  const key = (step: HeatStep, label: string) => (
    <span className={`inline-flex h-6 lap:h-5 items-center rounded-[5px] px-2 ${TILE[step]}`}>{label}</span>
  );
  return (
    <div className="flex flex-col gap-2.5 py-4 text-[14px] leading-5 text-soft lap:gap-1.5 lap:py-2.5 lap:text-note lap:leading-[1.4]">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
        <span className="mr-1.5">
          <span className="font-[560] text-text">Points and rank</span>: his place among {positionPlural(position)} that{" "}
          {per === "game" ? "week" : "season"}
        </span>
        {key(0, `${position}1–12`)}
        {key(1, "13–24")}
        {key(2, "25–36")}
        {key(3, "37+")}
      </p>
      {relevant !== undefined && (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
          <span className="mr-1.5">
            <span className="font-[560] text-text">{per === "game" ? "Snaps and box score" : "Box score"}</span>:{" "}
            {per === "game" ? "against every game" : "per game, against every season"} by the top {relevant}{" "}
            {positionPlural(position)}, {HEAT_SEASONS.replace("-", " to ")}
          </span>
          {key(0, "Top 25%")}
          {key(1, "25–50%")}
          {key(2, "50–75%")}
          {key(3, "Bottom 25%")}
          <span className="ml-1.5 text-mute">No tile: not graded.</span>
        </p>
      )}
    </div>
  );
}

/**
 * The player view's two long tables -- the game log and the career -- and the
 * pieces they share. One `StatTable` underneath both, so their box-score
 * columns line up the same way (`columnsFor`).
 */

/** Nothing recorded, which is not a zero. */
function None() {
  return (
    <>
      <span aria-hidden className="text-mute">–</span>
      <span className="sr-only">not recorded</span>
    </>
  );
}

export function CareerError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <StatusMessage
      tone="error"
      title="This player's seasons could not be scored."
      action={{ label: "Try again", onClick: onRetry }}
    >
      {error instanceof ApiError ? error.message : "The API did not answer. Check that it is running."}
    </StatusMessage>
  );
}

export function TableSkeleton({ rows }: { rows: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-0.5 pt-4">
      <Skeleton className="h-[60px] lap:h-12" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 md:h-9 lap:h-[30px]" />
      ))}
    </div>
  );
}

/** A week of the log, or the regular-season line beneath it. */
type LogRow = { kind: "week"; week: GamelogWeek } | { kind: "season"; season: CareerSeason };

export function GameLog({
  position,
  scored,
  weeks,
  loading,
  error,
  onRetry,
  season,
  stale,
}: {
  position: string;
  /** False for a position v1 does not score: points read "–", not 0.0. */
  scored: boolean;
  weeks: GamelogWeek[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  /** The career's regular season: weekly ranks, and the line under the log. */
  season: CareerSeason | null;
  stale: boolean;
}) {
  if (error) {
    return (
      <StatusMessage tone="error" title="The game log could not be loaded." action={{ label: "Try again", onClick: onRetry }}>
        {error instanceof ApiError ? error.message : "The API did not answer. Check that it is running."}
      </StatusMessage>
    );
  }
  if (loading || !weeks) return <TableSkeleton rows={6} />;
  if (weeks.length === 0) {
    return <p className="py-5 lap:py-3 text-soft">No games recorded this season.</p>;
  }

  const weeklyRank = new Map(season?.weeks.map((w) => [w.week, w.posRank]) ?? []);
  // The API ranks the regular season only: a playoff game has no weekly rank.
  const rankOf = (w: GamelogWeek) => (w.seasonType === "REG" ? (weeklyRank.get(w.week) ?? null) : null);
  const traded = new Set(weeks.map((w) => w.team)).size > 1;
  const rows: LogRow[] = weeks.map((week) => ({ kind: "week", week }));

  const lead: LeadColumn<LogRow>[] = [
    {
      key: "wk",
      label: "Wk",
      title: "Week",
      group: "Game",
      align: "left",
      width: "w-16",
      cell: (r) => {
        if (r.kind !== "week") return null;
        const round = playoffRound(r.week.seasonType);
        return round ? (
          <span title={`${round} playoff game`}>
            {r.week.week} <span className="text-[13px] lap:text-fine text-mute">{r.week.seasonType}</span>
          </span>
        ) : (
          r.week.week
        );
      },
    },
    {
      key: "opp",
      label: "Opp",
      title: "Opponent",
      group: "Game",
      align: "left",
      width: "w-36",
      cell: (r) => (r.kind === "week" ? matchup(r.week.opponent, r.week.home) : gamesLabel(r.season.gamesPlayed)),
    },
    ...(traded
      ? [
          {
            key: "team",
            label: "Team",
            title: "His team that week",
            group: "Game",
            align: "left" as const,
            cell: (r: LogRow) => (r.kind === "week" ? r.week.team : r.season.teams.join("/")),
          },
        ]
      : []),
    {
      key: "pts",
      label: "Pts",
      title: "Fantasy points under the selected scoring",
      group: "Fantasy",
      tone: (r) => (scored && r.kind === "week" ? finishTone(rankOf(r.week)) : undefined),
      cell: (r) =>
        scored ? (
          <span className="font-semibold">{formatPoints(r.kind === "week" ? r.week.points : r.season.points)}</span>
        ) : (
          <None />
        ),
    },
    {
      key: "rank",
      label: "Rank",
      title: `Place among every ${position} that week; the season row is by season points. Playoff games are not ranked.`,
      group: "Fantasy",
      tone: (r) => (r.kind === "week" ? finishTone(rankOf(r.week)) : undefined),
      cell: (r) =>
        r.kind === "week" ? (
          <RankCell position={position} rank={rankOf(r.week)} />
        ) : (
          <RankCell position={position} rank={r.season.posRank} />
        ),
    },
    {
      key: "snap",
      label: "Snap%",
      title: "Share of the offense's snaps he was on the field for",
      group: "Fantasy",
      // Graded like the box score, against the same games. No reading is not a low one, and a quarterback has them all.
      tone: (r) => {
        if (position === "QB" || r.kind !== "week" || r.week.snapPct === null) return undefined;
        const step = leagueStep(HEAT_WEEK, position, "snap", Math.round(r.week.snapPct));
        return step === null ? undefined : TILE[step];
      },
      cell: (r) =>
        r.kind === "week" && r.week.snapPct !== null ? (
          `${Math.round(r.week.snapPct)}%`
        ) : (
          <None />
        ),
    },
  ];

  return (
    <div className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
      <StatTable
        label="Game log"
        caption="Game log: every game this season, with fantasy points under the selected scoring and the box score"
        lead={lead}
        groups={columnsFor(position, weeks)}
        rows={rows}
        source={(r) => (r.kind === "week" ? r.week : r.season)}
        rowKey={(r) => (r.kind === "week" ? `${r.week.season}-${r.week.week}` : "season")}
        shade={(key, value, r) => (r.kind === "week" ? leagueStep(HEAT_WEEK, position, key, value) : null)}
        rowProps={(r) =>
          r.kind === "week" && r.week.seasonType !== "REG" ? { className: "[&>td:nth-child(-n+2)]:text-mute" } : {}
        }
        // Not the sum of the rows above when playoff rows are there, so it says
        // which season it is -- short, because it sits in the pinned column.
        foot={season ? { row: { kind: "season", season }, label: "Reg. season" } : undefined}
      />
    </div>
  );
}

/** A season's box score divided by its games: per-game counts for the career's "Per game" view. */
function perGame(s: CareerSeason): StatSource {
  const g = Math.max(1, s.gamesPlayed);
  const stats = Object.fromEntries(Object.entries(s.stats).map(([k, v]) => [k, v / g])) as Record<StatKey, number>;
  const usage = Object.fromEntries(Object.entries(s.usage).map(([k, v]) => [k, v / g])) as unknown as Usage;
  return { stats, usage };
}

export type CareerMode = "game" | "total";

export function CareerTable({
  position,
  scored,
  seasons,
  selected,
  onSelect,
  stale,
  mode = "total",
}: {
  position: string;
  scored: boolean;
  seasons: CareerSeason[];
  selected: number | null;
  onSelect: (season: number) => void;
  stale: boolean;
  /** Season totals, or every count divided by games played. Points are the API's either way. */
  mode?: CareerMode;
}) {
  const lead: LeadColumn<CareerSeason>[] = [
    {
      key: "season",
      label: "Season",
      group: "",
      align: "left",
      cell: (s) => (
        <button
          type="button"
          onClick={() => onSelect(s.season)}
          aria-pressed={s.season === selected}
          title={`Show ${s.season} above`}
          className={`-mx-2 flex h-11 w-[calc(100%+1rem)] items-center rounded-[5px] px-2 hover:transition-colors hover:text-lit focus-visible:-outline-offset-2 md:h-9 touch:h-11 lap:h-[30px] ${
            s.season === selected ? "font-semibold text-lit" : "underline decoration-edge"
          }`}
        >
          {s.season}
        </button>
      ),
    },
    {
      key: "team",
      label: "Team",
      group: "",
      align: "left",
      cell: (s) => s.teams.map(teamNickname).join(", "),
    },
    {
      key: "age",
      label: "Age",
      title: "Age on 1 September of the season",
      group: "",
      cell: (s) =>
        s.age ?? <None />,
    },
    {
      key: "gp",
      label: "GP",
      title: "Regular-season games played",
      group: "",
      cell: (s) => s.gamesPlayed,
    },
    {
      key: "rank",
      label: "Rank",
      title: `Place among every ${position} by season points`,
      group: "Fantasy",
      tone: (s) => finishTone(s.posRank),
      cell: (s) => <RankCell position={position} rank={s.posRank} />,
    },
    ...(mode === "total"
      ? [
          {
            key: "pts",
            label: "Pts",
            title: "Fantasy points under the selected scoring",
            group: "Fantasy",
            tone: (s: CareerSeason) => (scored ? finishTone(s.posRank) : undefined),
            cell: (s: CareerSeason) =>
              scored ? (
                <span className="font-semibold">{formatPoints(s.points)}</span>
              ) : (
                <None />
              ),
          },
        ]
      : []),
    {
      key: "ppg",
      label: "PPG",
      title: "Fantasy points per game",
      group: "Fantasy",
      tone: (s) => (scored ? finishTone(s.posRank) : undefined),
      cell: (s) =>
        scored ? (
          <span className={mode === "game" ? "font-semibold" : ""}>{formatPoints(s.pointsPerGame)}</span>
        ) : (
          <None />
        ),
    },
  ];

  return (
    <div className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
      <StatTable
        label="Career"
        caption={`Career: every regular season on record, scored under the selected ruleset${mode === "game" ? ", box score per game" : ""}`}
        lead={lead}
        groups={columnsFor(position, seasons)}
        rows={seasons}
        source={mode === "game" ? perGame : (s) => s}
        // Lit by the per-game rate in both views, so a short season's
        // totals are not marked down for the games it has not played yet.
        // Graded on the per-game figure as the per-game view prints it.
        shade={(key, value, s) =>
          leagueStep(HEAT_PER_GAME, position, key, printedCount(mode === "game" ? value : value / Math.max(1, s.gamesPlayed)))
        }
        rowKey={(s) => String(s.season)}
        rowProps={(s) =>
          s.season === selected
            ? {
                // The season the page is on: a lit edge on its pinned cell.
                className: "[&>td:first-child]:rounded-l-none [&>td:first-child]:shadow-[inset_3px_0_0_var(--lit)]",
                "aria-current": true,
              }
            : {}
        }
      />
    </div>
  );
}

/** "RB3", in the tile's own light, with it in words in the tooltip. */
export function RankCell({ position, rank }: { position: string; rank: number | null }) {
  if (rank === null) return <None />;
  return (
    <span title={`${ordinal(rank)} among ${positionPlural(position)}`} className="font-semibold">
      {position}
      {rank}
    </span>
  );
}
