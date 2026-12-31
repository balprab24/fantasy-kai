"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  STARTERS, assignTiers, boardFigures, figureLabels, formatPoints, gamesLabel, toMemberOrLegacyRows,
  type BoardRow as Row, type Metric, type TierLetter,
} from "@/lib/board";
import { compactRowName } from "@/lib/compactRow";
import { biggestMovers, type Mover } from "@/lib/movers";
import { nameMatches, searchKey } from "@/lib/nameSearch";
import { FIRST_SEASON } from "@/lib/season";
import { teamNickname } from "@/lib/teams";
import type { MemberBoardRow, Scope } from "@/lib/types";
import { signed } from "@/lib/weekChanges";
import { Movement } from "../Movement";
import { QUALITY_TEXT, QUALITY_WORDS } from "../quality";
import { Icon } from "../ui/Icon";
import { PosLabel } from "../ui/PosLabel";
import { StatusMessage } from "../ui/StatusMessage";
import { BoardLabels, BoardRow, NoFigure, type Column } from "./BoardRow";
import { ShowMore } from "./ShowMore";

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
function usePreviousRanks(rows: MemberBoardRow[], key: string, board: string, stale: boolean) {
  const [previous, setPrevious] = useState<{ ranks: Map<number, number>; key: string } | null>(null);
  const lastKey = useRef<string | null>(null);
  const lastBoard = useRef<string | null>(null);
  const lastRanks = useRef<Map<number, number> | null>(null);

  useEffect(() => {
    if (stale) return;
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

const BASE: Column[] = [
  { key: "recent", label: "Last 4", title: "Points a game over the last four weeks", width: "56px" },
  { key: "form", label: "Form", title: "His last four weeks against his season, in points a game", width: "56px" },
];
const USAGE: Column[] = [
  { key: "passAtt", label: "Pass att", title: "Pass attempts", width: "64px" },
  { key: "rushAtt", label: "Carries", width: "60px" },
  { key: "targets", label: "Targets", width: "60px" },
];

function columnsOf(rows: readonly Row[], metric: Metric, view: "overview" | "usage"): Column[] {
  const weeks = rows.find((r) => r.recentWeeks?.length)?.recentWeeks ?? [];
  return [
    { key: "secondary", label: figureLabels(metric).secondary, width: "62px" },
    ...BASE,
    ...(view === "usage"
      ? USAGE
      : weeks.map((w) => ({ key: `week-${w.week}`, label: `Wk ${w.week}`, title: `Points in Week ${w.week}`, width: "46px" }))),
  ];
}

const plain = (value: number | null | undefined) => (value == null ? <NoFigure title="No recorded value" /> : value);
const points = (value: number | null | undefined) => (value == null ? <NoFigure title="No recorded value" /> : formatPoints(value));

/**
 * Points per game, as bright as where it stands among players at the same
 * position (`lib/board.ts` `Quality`). The words travel with the light, as a
 * tooltip and in the row's own words; a figure too thin to judge stays plain.
 */
function PerGame({ row }: { row: Row }) {
  const q = row.quality;
  return (
    <span
      className={q ? QUALITY_TEXT[q] : "text-soft"}
      title={
        q && row.ppgPosRank !== null
          ? `${row.position} ${row.ppgPosRank} by points per game: ${QUALITY_WORDS[q]} (a 12-team league starts ${STARTERS[row.position]})`
          : "Per-game rank unavailable or too few games to qualify"
      }
    >
      {formatPoints(row.pointsPerGame)}
    </span>
  );
}

function figuresOf(row: Row, metric: Metric, view: "overview" | "usage") {
  const figures = [
    metric === "points" ? <PerGame key="g" row={row} /> : formatPoints(row.points),
    points(row.recentPpg),
    row.form == null ? <NoFigure key="f" title="No recorded value" /> : <span key="f" className={row.form > 0 ? "text-lit" : ""}>{signed(row.form)}</span>,
  ];
  return view === "usage"
    ? [...figures, plain(row.usage?.passAtt), plain(row.usage?.rushAtt), plain(row.usage?.targets)]
    : [...figures, ...(row.recentWeeks ?? []).map((w) => points(w.points))];
}

/** What the figures' columns say, for the row's name to a screen reader. */
function spoken(row: Row, view: "overview" | "usage"): string[] {
  const out: string[] = [];
  if (row.quality) out.push(QUALITY_WORDS[row.quality]);
  if (row.recentPpg != null) out.push(`${formatPoints(row.recentPpg)} a game over the last four weeks`);
  if (view === "usage") {
    if (row.usage) out.push(`${row.usage.passAtt} pass attempts, ${row.usage.rushAtt} carries, ${row.usage.targets} targets`);
  } else {
    for (const w of row.recentWeeks ?? []) out.push(`Week ${w.week} ${w.points === null ? "no game" : formatPoints(w.points)}`);
  }
  return out;
}

/** A tier's name. */
const tierLabel = (letter: TierLetter | null) => (letter ? `Tier ${letter}` : "Remaining players");

/** A tier's size and range, beside its name: "4 players, 340.1 to 322.0 points". */
function tierRange(count: number, high: number, low: number, perGame: boolean) {
  const span = count === 1 ? formatPoints(high) : `${formatPoints(high)} to ${formatPoints(low)}`;
  return `${count} ${count === 1 ? "player" : "players"}, ${span} ${perGame ? "points a game" : "points"}`;
}

/**
 * The season's board: what every player has scored, on the same rows as the week's. Tiers by natural
 * breaks, the last four weeks or the usage behind the points, and, once the ruleset has been changed,
 * how far everyone moved.
 */
export function SeasonBoard({
  rows,
  total,
  season,
  scope,
  view,
  tiers: showTiers,
  boardKey,
  comparisonKey,
  labelFor,
  find,
  shown,
  onMore,
  hasNextPage,
  loadingMore,
  onLoadMore,
  stale,
  fetching,
  hrefFor,
  onOpen,
  openPlayerId,
  onSeason,
  onClear,
}: {
  rows: MemberBoardRow[];
  /** Everyone on the board, loaded or not. */
  total: number;
  season: number;
  scope: Scope;
  view: "overview" | "usage";
  tiers: boolean;
  /** Identifies the board apart from its ruleset: season, position, window. */
  boardKey: string;
  /** Changes whenever the thing being compared changes: the ruleset. */
  comparisonKey: string;
  /** A comparison key as a ruleset's name, for the movers line. */
  labelFor: (key: string) => string | undefined;
  find: string;
  shown: number;
  onMore: () => void;
  hasNextPage: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  /** `rows` are the previous board, kept on screen while the next one loads. */
  stale: boolean;
  fetching: boolean;
  hrefFor: (playerId: number) => string;
  onOpen: (playerId: number, sequence: { playerId: number; name: string; rank: number }[]) => void;
  openPlayerId: number | null;
  onSeason: (season: number) => void;
  onClear: () => void;
}) {
  const metric: Metric = scope === "per_game" ? "pointsPerGame" : "points";
  const prior = usePreviousRanks(rows, comparisonKey, boardKey, stale);
  const previous = prior?.ranks ?? null;
  const board = useMemo(() => toMemberOrLegacyRows(rows, metric), [rows, metric]);
  const { tiers, rest } = useMemo(() => assignTiers(board), [board]);
  const movers = useMemo(() => (previous && !stale ? biggestMovers(board, previous) : null), [previous, board, stale]);
  const needle = searchKey(find);

  if (rows.length === 0) {
    return (
      // Every position is scored in every played week, so an empty board is a
      // season with no regular-season games yet -- typically the current one,
      // between March and kickoff. Say so; never swap last year in silently.
      <StatusMessage
        tone="info"
        title={`No ${season} games have been scored yet.`}
        action={season > FIRST_SEASON ? { label: `View ${season - 1}`, onClick: () => onSeason(season - 1) } : undefined}
      >
        This board fills in once the first regular-season week has been played.
      </StatusMessage>
    );
  }

  const matching = needle ? board.filter((r) => nameMatches(r.name, needle)) : board;
  const visible = new Set(matching.slice(0, shown).map((r) => r.playerId));
  const groups = (showTiers
    ? [...tiers.map((t) => ({ letter: t.letter as TierLetter | null, rows: t.rows })), ...(rest.length ? [{ letter: null, rows: rest }] : [])]
    : [{ letter: null, rows: board }]
  )
    .map((g) => ({ ...g, high: g.rows[0].value, low: g.rows[g.rows.length - 1].value, shown: g.rows.filter((r) => visible.has(r.playerId)) }))
    .filter((g) => g.shown.length > 0);

  // The order a member sees, search applied: what "next player" means in the player view.
  const open = (playerId: number) =>
    onOpen(playerId, matching.map((r) => ({ playerId: r.playerId, name: r.name, rank: r.rank })));
  const columns = columnsOf(board, metric, view);
  const perGame = metric === "pointsPerGame";
  const move = (row: Row) => {
    if (!previous) return null;
    const was = previous.get(row.playerId);
    return { delta: was === undefined ? null : was - row.rank, baseline: previous.size };
  };

  return (
    // The rows of the board before this one, dimmed until this one is scored.
    <div aria-busy={fetching} className={`transition-opacity duration-200 ${stale ? "opacity-60" : ""}`}>
      {movers && prior && (movers.up.length > 0 || movers.down.length > 0) && (
        <MoversStrip from={labelFor(prior.key)} to={labelFor(comparisonKey)} movers={movers} hrefFor={hrefFor} onOpen={open} />
      )}

      {matching.length === 0 ? (
        <StatusMessage
          tone="info"
          title={`Nobody called “${find.trim()}” in the ${rows.length} players loaded.`}
          action={hasNextPage ? { label: loadingMore ? "Loading…" : "Look further down", onClick: onLoadMore } : { label: "Clear position and search", onClick: onClear }}
        />
      ) : (
        <>
          <BoardLabels columns={columns} total={figureLabels(metric).primary} busy={fetching} />
          {groups.map((group) => (
            <div key={group.letter ?? "rest"}>
              {showTiers && (
                <div className="flex flex-wrap items-baseline gap-x-3 border-t border-line pt-7 pb-2.5">
                  <h2 className="text-[19px] leading-6 font-semibold tracking-[-0.015em] [font-stretch:118%]">{tierLabel(group.letter)}</h2>
                  <p className="type-small text-mute">{tierRange(group.rows.length, group.high, group.low, perGame)}</p>
                </div>
              )}
              <ol>
                {group.shown.map((row) => {
                  const { primary, secondary } = boardFigures(row, metric);
                  const moved = move(row);
                  const team = row.team === null ? null : teamNickname(row.team);
                  return (
                    <BoardRow
                      key={row.playerId}
                      place={row.rank}
                      name={row.name}
                      position={row.position}
                      posRank={row.posRank}
                      team={row.team}
                      join=", "
                      line={
                        <>
                          {gamesLabel(row.gamesPlayed)}
                          {moved && moved.delta !== 0 && (
                            <span className="ml-2.5">
                              <Movement delta={moved.delta} baseline={moved.baseline} size="sm" />
                            </span>
                          )}
                        </>
                      }
                      words={compactRowName({
                        rank: row.rank, name: row.name, position: row.position, posRank: row.posRank, team,
                        primary, secondary, move: moved, extra: [gamesLabel(row.gamesPlayed), ...spoken(row, view)],
                      })}
                      href={hrefFor(row.playerId)}
                      onOpen={() => open(row.playerId)}
                      open={row.playerId === openPlayerId}
                      beam={{ value: row.share, max: 1 }}
                      columns={columns}
                      figures={figuresOf(row, metric, view)}
                      aside={metric === "points" ? <PerGame row={row} /> : secondary.value}
                      total={primary.value}
                    />
                  );
                })}
              </ol>
            </div>
          ))}
          <ShowMore
            shown={Math.min(shown, matching.length)}
            // A search covers what is loaded, so it can only count that far.
            total={needle ? matching.length : total}
            busy={loadingMore}
            onMore={() => {
              if (!needle && shown + 30 > rows.length && hasNextPage) onLoadMore();
              onMore();
            }}
          />
        </>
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
    <details aria-label="Biggest moves" className="group/moves mb-4 border-y border-line">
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
