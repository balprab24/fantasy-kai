"use client";

import { useMemo, useState } from "react";
import { formatPoints, toBoardRows, type BoardRow } from "@/lib/board";
import { CATCH_RATES, PASS_TDS, castOf, describeMix, formatRate, mixKey, slotOn, type Catch, type PassTouchdown } from "@/lib/mixer";
import { biggestMovers } from "@/lib/movers";
import { ordinal, positionHue } from "@/lib/positions";
import { Movement } from "../Movement";
import { Beam } from "../ui/Beam";
import { PosLabel } from "../ui/PosLabel";
import { Segmented } from "../ui/Segmented";
import { HERO_SEASON, HERO_THROUGH_WEEK, MIXER_BOARDS, type MixKey } from "./heroData";

/** Rows on the board: ten from md, eight on a phone (the last two step back). */
const TOP = 10;
const PHONE_TOP = 8;

/** Every board's rows with positional ranks derived, once, at module load. */
const BOARDS = Object.fromEntries(
  Object.entries(MIXER_BOARDS).map(([key, rows]) => [key, toBoardRows(rows)]),
) as Record<MixKey, BoardRow[]>;
const CAST = castOf(Object.values(BOARDS), TOP);
const BY_ID = Object.fromEntries(
  Object.entries(BOARDS).map(([key, rows]) => [key, new Map(rows.map((r) => [r.playerId, r]))]),
) as Record<MixKey, Map<number, BoardRow>>;

/**
 * The hero: the real rankings board of the season being played, with two of
 * a league's settings as dials -- what a catch is worth, and what a passing
 * touchdown is worth. Six combinations, every one captured from the real
 * engine (`heroData.ts`, `scripts/capture-landing.mjs`); turning a dial sorts
 * the board to that capture, and the rows travel to their new places, so the
 * re-order explains itself. Nothing is scored here.
 *
 * It moves only when a visitor turns a dial (DESIGN.md: only in answer to the
 * person). The visible rows are drawn for the eye (`aria-hidden`); a screen
 * reader gets the same board as an ordered list, and a change is announced.
 */
export function RuleMixer() {
  const [rec, setRec] = useState<Catch>(0.5);
  const [passTd, setPassTd] = useState<PassTouchdown>(4);
  const [previous, setPrevious] = useState<MixKey | null>(null);
  const [announced, setAnnounced] = useState("");

  const key = mixKey(rec, passTd);
  const board = BOARDS[key];
  const prevMap = useMemo(
    () => (previous ? new Map(BOARDS[previous].map((r) => [r.playerId, r.rank])) : null),
    [previous],
  );
  const spotlight = useMemo(() => {
    if (!prevMap) return null;
    const { up, down } = biggestMovers(board, prevMap, { window: TOP, count: 1 });
    const best = [up[0], down[0]].filter(Boolean).sort((a, b) => Math.abs(b!.delta) - Math.abs(a!.delta))[0];
    return best ?? null;
  }, [board, prevMap]);

  const change = (nextRec: Catch, nextTd: PassTouchdown) => {
    const next = mixKey(nextRec, nextTd);
    if (next === key) return;
    setPrevious(key);
    setRec(nextRec);
    setPassTd(nextTd);
    const top3 = BOARDS[next]
      .slice(0, 3)
      .map((r) => `${r.rank} ${r.name}`)
      .join(", ");
    setAnnounced(`Under ${describeMix(nextRec, nextTd)}: ${top3}.`);
  };

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="type-row">Rankings</h2>
        <p className="type-small text-mute">
          {HERO_SEASON} season, through Week {HERO_THROUGH_WEEK}
        </p>
      </div>

      {/* The two dials: a league's settings, one rate each. */}
      <div className="mt-3 flex flex-wrap gap-x-8 gap-y-2.5">
        <Dial
          legend="Points per catch"
          options={CATCH_RATES}
          value={rec}
          onChange={(v) => change(v as Catch, passTd)}
        />
        <Dial
          legend="Passing touchdown"
          options={PASS_TDS}
          value={passTd}
          onChange={(v) => change(rec, v as PassTouchdown)}
        />
      </div>

      <p className="sr-only" aria-live="polite">
        {announced}
      </p>
      {/* The board for assistive tech, in rank order. */}
      <ol className="sr-only" aria-label={`Top ${TOP} under ${describeMix(rec, passTd)}`}>
        {board.slice(0, TOP).map((r) => (
          <li key={r.playerId}>
            {r.rank}, {r.name}, {r.position}
            {r.posRank}, {formatPoints(r.points)} points
          </li>
        ))}
      </ol>

      <div
        aria-hidden
        className="relative mt-4 h-[calc(var(--rows)*var(--row))] overflow-hidden select-none [--row:4rem] [--rows:8] md:[--row:3.25rem] md:[--rows:10]"
      >
        {CAST.map((id) => {
          const slot = slotOn(board, id, TOP);
          const row = BY_ID[key].get(id) ?? (previous ? BY_ID[previous].get(id) : undefined);
          if (!row) return null;
          const shown = slot < TOP;
          const was = prevMap?.get(id);
          const delta = shown && prevMap ? (was === undefined ? null : was - row.rank) : 0;
          return (
            <div
              key={id}
              className={`absolute inset-x-0 top-0 grid h-[var(--row)] grid-cols-[26px_minmax(0,1fr)_auto] content-center items-center gap-x-2.5 gap-y-1.5 border-t border-line transition-[transform,opacity] duration-300 ease-[var(--ease-out)] md:grid-cols-[26px_300px_minmax(0,1fr)_3.5rem] md:gap-x-4 ${
                shown ? "opacity-100" : "opacity-0"
              } ${slot >= PHONE_TOP ? "max-md:opacity-0" : ""}`}
              style={{ transform: `translateY(calc(${slot} * var(--row)))` }}
            >
              <span className="text-[15px] text-mute">{shown ? row.rank : ""}</span>
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="type-name min-w-0 truncate">{row.name}</span>
                <PosLabel position={row.position} rank={row.posRank} className="max-md:hidden" />
                <PosLabel position={row.position} className="md:hidden" />
                {prevMap && shown && <Movement delta={delta} baseline={60} size="sm" />}
              </span>
              <Beam value={row.share} max={1} hue={positionHue(row.position)} className="h-2.5 max-md:order-last max-md:col-span-2 max-md:col-start-2" />
              <span className="text-right text-[18px] font-semibold">{formatPoints(row.points)}</span>
            </div>
          );
        })}
      </div>

      <div className="flex min-h-[4.25rem] flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line py-3 text-[15px] text-soft">
        <p>
          Scored as <span className="font-semibold text-text">{describeMix(rec, passTd)}</span>
        </p>
        {spotlight && (
          <p>
            Biggest move: <span className="font-semibold text-text">{spotlight.name}</span>, {ordinal(spotlight.previous)}{" "}
            to {ordinal(spotlight.rank)}
          </p>
        )}
      </div>
    </div>
  );
}

/** One of a league's settings: which rate it is, and its values in segments. */
function Dial({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly number[];
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center gap-3.5 max-md:w-full max-md:justify-between">
      <span aria-hidden className="text-[15px] text-soft">
        {legend}
      </span>
      <Segmented
        legend={legend}
        fill={false}
        options={options.map((o) => ({ value: String(o), label: formatRate(o) }))}
        value={String(value)}
        onChange={(v) => onChange(Number(v))}
      />
    </div>
  );
}
