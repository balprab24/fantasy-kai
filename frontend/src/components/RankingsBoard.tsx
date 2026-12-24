"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { assignTiers, toMemberOrLegacyRows, type BoardRow, type Metric } from "@/lib/board";
import { ApiError } from "@/lib/api";
import { saveBoardSequence } from "@/lib/boardSequence";
import { nameMatches, searchKey } from "@/lib/nameSearch";
import { biggestMovers, type Mover } from "@/lib/movers";
import { FIRST_SEASON } from "@/lib/season";
import type { MemberBoardRow, Scope } from "@/lib/types";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { Movement } from "./Movement";
import { CompactList } from "./rankings/CompactList";
import { PlayerRow } from "./rankings/PlayerRow";
import { ColumnHeaders, TierHeader } from "./rankings/TierHeader";
import { BoardColumns, boardTableClass } from "./rankings/BoardColumns";
import { Icon } from "./ui/Icon";
import { PosLabel } from "./ui/PosLabel";
import { Skeleton, StatusMessage } from "./ui/StatusMessage";

/**
 * Where the board becomes a table: Tailwind's md, in Tailwind's own unit, so it switches at
 * the same width as every `md:` class on the page (tests/compact-row.test.ts holds the two
 * together). Below it a phone gets compact rows; at it and above, the table, unchanged.
 */
export const BOARD_TABLE_QUERY = "(min-width: 48rem)";

/**
 * Remembers where every player stood under the previously selected ruleset, so
 * the next one can say how far they moved. Deliberately client-side and
 * deliberately not persisted: the comparison is "against what I was just
 * looking at", which is a property of this session and of nothing else.
 *
 * Movement is only meaningful between two rulesets on the *same* board. When
 * the board itself changes -- another season, position or window -- the
 * baseline is dropped. Without that, switching to QBs compared QB-only ranks
 * with the overall board and called every quarterback "up one".
 *
 * `stale` rows -- the previous board, kept on screen while the next is scored --
 * are never recorded as a baseline: they belong to a board the keys no longer
 * describe, and recording them would bring that same bug back over a slow link.
 */
function usePreviousRanks(
  rows: MemberBoardRow[] | undefined,
  key: string,
  board: string,
  stale: boolean,
) {
  const [previous, setPrevious] = useState<{ ranks: Map<number, number>; key: string } | null>(null);
  const lastKey = useRef<string | null>(null);
  const lastBoard = useRef<string | null>(null);
  const lastRanks = useRef<Map<number, number> | null>(null);

  useEffect(() => {
    if (!rows || stale) return;
    if (lastBoard.current !== null && lastBoard.current !== board) {
      setPrevious(null);
    } else if (lastKey.current !== null && lastKey.current !== key && lastRanks.current) {
      setPrevious({ ranks: lastRanks.current, key: lastKey.current });
    }
    lastKey.current = key;
    lastBoard.current = board;
    lastRanks.current = new Map(rows.map((row) => [row.playerId, row.rank]));
  }, [rows, key, board, stale]);

  return previous;
}

export function RankingsBoard({
  rows,
  comparisonKey,
  boardKey = "",
  season,
  profileId,
  loading,
  scope = "season",
  stale = false,
  fetching = false,
  error = null,
  onRetry,
  onSeason,
  find = "",
  onOpenPlayer,
  openPlayerId = null,
  labelFor,
  view = "overview",
  showTiers = true,
}: {
  rows: MemberBoardRow[] | undefined;
  view?: "overview" | "usage";
  showTiers?: boolean;
  /** Changes whenever the thing being compared changes (the ruleset). */
  comparisonKey: string;
  /** Identifies the board apart from its ruleset: season, position, window. */
  boardKey?: string;
  season: number;
  profileId: number | null;
  loading?: boolean;
  /** Decides which number the board is sorted by, and so which one it shows. */
  scope?: Scope;
  /** `rows` are the previous board, kept on screen while the next one loads. */
  stale?: boolean;
  /** A newer answer is being computed while this one stays on screen. */
  fetching?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** Offered when this season has nothing scored yet, to step back a year. */
  onSeason?: (season: number) => void;
  /** Narrows the rows already loaded. Tiers are decided before it applies. */
  find?: string;
  /** A player row's link is being followed. */
  onOpenPlayer?: (href: string) => void;
  /** The player whose view is open over the board, if any. */
  openPlayerId?: number | null;
  /** A comparison key (a profile id) as a ruleset's name, for the movers line. */
  labelFor?: (key: string) => string | undefined;
}) {
  const metric: Metric = scope === "per_game" ? "pointsPerGame" : "points";
  const prior = usePreviousRanks(rows, comparisonKey, boardKey, stale);
  const previous = prior?.ranks ?? null;
  const board = useMemo(() => toMemberOrLegacyRows(rows ?? [], metric), [rows, metric]);
  const { tiers, rest } = useMemo(() => assignTiers(board), [board]);
  const needle = searchKey(find);
  const labels = useRef<HTMLDivElement>(null);
  // One or the other, never both: a phone does not build a hidden 200-row table. Rows only
  // exist in the browser (the board renders under RequireAccount, from a client query), so the
  // server's answer -- the table -- never reaches a phone as rows.
  const wide = useMediaQuery(BOARD_TABLE_QUERY, true);

  const hrefFor = (playerId: number) => `/players/${playerId}?season=${season}&profileId=${profileId ?? ""}`;
  const movers = useMemo(
    () => (previous && rows && !stale ? biggestMovers(toMemberOrLegacyRows(rows, metric), previous) : null),
    [previous, rows, stale, metric],
  );

  const failure = error ? (
    <StatusMessage
      tone="error"
      title="The board could not be scored."
      action={onRetry ? { label: "Try again", onClick: onRetry } : undefined}
    >
      {error instanceof ApiError ? error.message : "The API did not answer. Check that it is running."}
    </StatusMessage>
  ) : null;

  if (!rows) {
    // No rows and no error means the answer is still on its way -- including
    // while the ruleset list itself loads. It never means "pick a ruleset":
    // one is always chosen by default.
    return (
      failure ?? (
        <div role="status" aria-label={loading ? "Scoring every game" : "Loading"}>
          <BoardSkeleton />
        </div>
      )
    );
  }

  if (rows.length === 0) {
    return (
      // Every position is scored in every played week, so an empty board is a
      // season with no regular-season games yet -- typically the current one,
      // between March and kickoff. Say so; never swap last year in silently.
      <StatusMessage
        tone="info"
        title={`No ${season} games have been scored yet.`}
        action={
          onSeason && season > FIRST_SEASON
            ? { label: `View ${season - 1}`, onClick: () => onSeason(season - 1) }
            : undefined
        }
      >
        Rankings appear here once the first regular-season week has been played and pulled in.
      </StatusMessage>
    );
  }

  const groups = (showTiers ? [
    ...tiers.map((t) => ({ key: t.letter, letter: t.letter, rows: t.rows })),
    ...(rest.length ? [{ key: "rest", letter: null, rows: rest }] : []),
  ]
    : [{ key: "all", letter: null, rows: board }])
    .map((g) => ({
      ...g,
      high: g.rows[0].value,
      low: g.rows[g.rows.length - 1].value,
      shown: needle ? g.rows.filter((r) => nameMatches(r.name, needle)) : g.rows,
    }))
    .filter((g) => g.shown.length > 0);

  // The order a member sees, filters and search applied: what "next player"
  // means in the player view.
  const sequence = groups.flatMap((g) => g.shown.map((r) => ({ playerId: r.playerId, name: r.name, rank: r.rank })));
  const open = (playerId: number) => {
    saveBoardSequence(sequence, playerId, `?season=${season}&profileId=${profileId ?? ""}`);
    onOpenPlayer?.(hrefFor(playerId));
  };

  const perGame = metric === "pointsPerGame";
  const delta = (row: BoardRow) => {
    if (!previous) return 0;
    const was = previous.get(row.playerId);
    return was === undefined ? null : was - row.rank;
  };

  return (
    // The rows of the board before this one, dimmed until this one is scored.
    <div className={`transition-opacity duration-200 ${stale ? "opacity-60" : ""}`}>
      {failure && <div className="mb-6">{failure}</div>}

      {movers && (movers.up.length > 0 || movers.down.length > 0) && prior && (
        <MoversStrip
          from={labelFor?.(prior.key)}
          to={labelFor?.(comparisonKey)}
          movers={movers}
          hrefFor={hrefFor}
          onOpen={open}
        />
      )}

      {groups.length === 0 ? (
        <StatusMessage tone="info" title={`No player matching “${find.trim()}” on this board.`}>
          The search covers the {rows.length} players loaded so far, not the whole league. Try part of a
          surname, or load more of the board below.
        </StatusMessage>
      ) : !wide ? (
        <CompactList
          groups={groups}
          showTiers={showTiers}
          metric={metric}
          showMove={previous !== null}
          baseline={previous?.size ?? 0}
          delta={delta}
          hrefFor={hrefFor}
          onOpen={open}
          openPlayerId={openPlayerId}
          fetching={fetching}
        />
      ) : (
        <div>
          {/* Outside the horizontal scroller: otherwise overflow-x captures vertical sticky.
              The body's hidden thead retains native column labels for assistive technology. */}
          <div ref={labels} aria-hidden className="sticky top-0 z-10 overflow-hidden border-b border-line bg-night">
            <table className={boardTableClass(view, previous !== null)}>
              <BoardColumns view={view} showMove={previous !== null} />
              <thead>
                <ColumnHeaders perGame={perGame} showMove={previous !== null} view={view} busy={fetching} />
              </thead>
            </table>
          </div>
          <div
            role="region"
            aria-label="Player rankings, scroll horizontally for more columns"
            tabIndex={0}
            // The 8px either side is for the ring of a focused row, clear of its first and last figures.
            className="relative -mx-2 overflow-x-auto px-2 focus-visible:-outline-offset-2"
            onScroll={(event) => {
              if (labels.current) labels.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
          >
            <table aria-busy={fetching} className={boardTableClass(view, previous !== null)}>
              <caption className="sr-only">
                Player rankings for the {season} season under the selected scoring ruleset, grouped
                into tiers
              </caption>
              <BoardColumns view={view} showMove={previous !== null} />
              <thead className="sr-only">
                <ColumnHeaders perGame={perGame} showMove={previous !== null} view={view} />
              </thead>
              {groups.map((g) => (
                <tbody key={g.key}>
                  {showTiers && <TierHeader
                    letter={g.letter}
                    count={g.rows.length}
                    high={g.high}
                    low={g.low}
                    perGame={perGame}
                    showMove={previous !== null}
                    view={view}
                  />}
                  {g.shown.map((row) => (
                    <PlayerRow
                      key={row.playerId}
                      row={row}
                      view={view}
                      delta={delta(row)}
                      baseline={previous?.size ?? 0}
                      metric={metric}
                      href={hrefFor(row.playerId)}
                      onOpen={() => open(row.playerId)}
                      open={row.playerId === openPlayerId}
                      showMove={previous !== null}
                    />
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * After a switch, the moves worth knowing about, said in a line: the biggest
 * gains and losses inside the tiered top of the board, each a link to the
 * player. Derived from the two boards' ranks (`lib/movers.ts`), nothing else.
 */
function MoversStrip({
  from,
  to,
  movers,
  hrefFor,
  onOpen,
}: {
  from: string | undefined;
  to: string | undefined;
  movers: { up: Mover[]; down: Mover[] };
  hrefFor: (playerId: number) => string;
  onOpen: (playerId: number) => void;
}) {
  const line = (m: Mover) => (
    <li key={m.playerId}>
      <Link
        href={hrefFor(m.playerId)}
        scroll={false}
        onClick={() => onOpen(m.playerId)}
        className="flex min-h-11 min-w-0 items-center gap-3 hover:transition-colors hover:text-lit"
      >
        <span className="w-12 shrink-0">
          <Movement delta={m.delta} baseline={0} />
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="type-name min-w-0 truncate">{m.name}</span>
          <PosLabel position={m.position} />
        </span>
        <span className="ml-auto shrink-0 text-[15px] text-soft">
          {m.previous} to {m.rank}
        </span>
      </Link>
    </li>
  );
  return (
    <details aria-label="Biggest moves" className="group/moves mb-6 border-y border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-[15.5px] text-soft hover:transition-colors hover:text-lit [&::-webkit-details-marker]:hidden">
        <Icon name="chevronDown" size={14} className="transition-transform group-open/moves:rotate-180" />
        The scoring changed. See who moved most
      </summary>
      <p className="max-w-[44em] text-soft">
        {from && to ? (
          <>
            From <span className="font-semibold text-text">{from}</span> to{" "}
            <span className="font-semibold text-text">{to}</span>, the biggest moves in the top 60.
          </>
        ) : (
          <>The biggest moves in the top 60 since the last ruleset.</>
        )}
      </p>
      <div className="mt-2 grid gap-x-14 pb-3 md:grid-cols-2">
        <ul aria-label="Up the board">{movers.up.map(line)}</ul>
        <ul aria-label="Down the board">{movers.down.map(line)}</ul>
      </div>
    </details>
  );
}

/**
 * The board's shape before it has rows: the column-label band, a tier's
 * heading and row lines at the real heights, so the answer lands without
 * moving anything. The workspace's Suspense fallback draws the same thing.
 * Below md that shape is the compact list's -- its band and two-line rows --
 * and it is switched in CSS, not by `useMediaQuery`, because this also renders
 * on the server.
 */
export function BoardSkeleton() {
  return (
    <>
      <div aria-hidden className="md:hidden">
        <div className="h-9 border-b border-line" />
        <div className="border-b border-line pt-6 pb-2.5">
          <Skeleton className="h-6 w-24" />
        </div>
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="grid h-[85px] grid-cols-[26px_minmax(0,1fr)_auto] content-center gap-x-2.5 border-b border-line">
            <Skeleton className="h-4 w-3" />
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="col-start-2 mt-2 h-3.5 w-24" />
            <Skeleton className="col-start-2 -col-end-1 mt-3 h-2.5" />
          </div>
        ))}
      </div>
      <TableSkeleton />
    </>
  );
}

function TableSkeleton() {
  return (
    <div aria-hidden className="max-md:hidden">
      <div className="h-[41px] border-b border-line" />
      <div className="pt-7 pb-2.5">
        <Skeleton className="h-6 w-28" />
      </div>
      {Array.from({ length: 14 }, (_, i) => (
        <div key={i} className="flex h-14 items-center gap-6 border-t border-line">
          <Skeleton className="h-4 w-4" />
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-2.5 flex-1 max-xl:invisible" />
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-44" />
        </div>
      ))}
    </div>
  );
}
