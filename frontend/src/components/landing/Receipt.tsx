"use client";

import { useState } from "react";
import { formatPoints } from "@/lib/board";
import { formatRate } from "@/lib/mixer";
import { positionHue } from "@/lib/positions";
import { STAT_NAMES, presetRates, priceLine } from "@/lib/receipt";
import { matchup } from "@/lib/teams";
import { Beam } from "../ui/Beam";
import { Segmented } from "../ui/Segmented";
import { FOLLOWED, RECEIPT_GAME, type CatchRate } from "./heroData";

const RATES: CatchRate[] = [0, 0.5, 1];
const PRESET: Record<CatchRate, string> = { 0: "0 PPR", 0.5: "Half PPR", 1: "PPR" };

/** A count for a receipt line: thousands separated, one decimal where it has one. */
function count(n: number) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/**
 * One real game taken apart: the followed player's most catches this season,
 * every stat it recorded, its rate under the chosen preset, and what that is
 * worth -- adding up to the total the API returned for that game under that
 * preset. `lib/receipt.ts` prices the lines; `tests/lib.test.ts` holds every
 * total to the API's own figure, so the receipt can never disagree with the
 * engine. Below it, the three totals as beams.
 */
export function Receipt() {
  const [rate, setRate] = useState<CatchRate>(0.5);
  const { lines } = priceLine(RECEIPT_GAME.stats, presetRates(rate));
  const total = RECEIPT_GAME.points[rate];
  const max = Math.max(...RATES.map((r) => RECEIPT_GAME.points[r]));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-4">
        <p className="text-soft">
          <span className="font-semibold text-text">{FOLLOWED.name}</span>, Week {RECEIPT_GAME.week}{" "}
          {matchup(RECEIPT_GAME.opponent, RECEIPT_GAME.home)}
        </p>
        <div className="flex items-center gap-3.5">
          <span aria-hidden className="text-[15px] text-soft">
            Per catch
          </span>
          <Segmented
            legend="Your league pays per catch"
            fill={false}
            options={RATES.map((r) => ({ value: String(r), label: formatRate(r) }))}
            value={String(rate)}
            onChange={(v) => setRate(Number(v) as CatchRate)}
          />
        </div>
      </div>

      <table className="w-full border-separate border-spacing-0">
        <caption className="sr-only">
          {FOLLOWED.name}&rsquo;s week {RECEIPT_GAME.week} stat line priced under {PRESET[rate]}
        </caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Stat</th>
            <th scope="col">Count</th>
            <th scope="col">Points each</th>
            <th scope="col">Points</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.stat} className="[&>*]:h-14 [&>*]:border-t [&>*]:border-line">
              <th scope="row" className="type-name text-left">
                {STAT_NAMES[l.stat]}
              </th>
              <td className="text-right text-soft">{count(l.count)}</td>
              <td className="w-24 text-right text-soft sm:w-32">
                <span aria-hidden>&times; </span>
                <span className={l.stat === "rec" ? "font-semibold text-lit" : ""}>{l.rate}</span>
              </td>
              <td className="w-20 text-right text-[18px] font-semibold sm:w-32">{formatPoints(l.points)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="[&>*]:border-t [&>*]:border-line">
            <th scope="row" className="py-5 text-left font-normal text-soft">
              Fantasy points, {PRESET[rate]}
            </th>
            <td colSpan={3} className="py-5 text-right">
              <span className="type-big text-[44px] text-lit">{formatPoints(total)}</span>
            </td>
          </tr>
        </tfoot>
      </table>

      {/* The same game under all three, so the one rate's whole effect is in view. */}
      <ul aria-label="The same game under each preset">
        {RATES.map((r) => {
          const chosen = r === rate;
          return (
            <li key={r} className={`grid h-11 grid-cols-[84px_minmax(0,1fr)_56px] items-center gap-4 ${chosen ? "" : "text-soft"}`}>
              <span className={chosen ? "font-semibold" : ""}>{PRESET[r]}</span>
              <Beam value={RECEIPT_GAME.points[r]} max={max} hue={chosen ? positionHue(FOLLOWED.position) : "var(--color-dim)"} className="h-3" />
              <span className="text-right text-[17px] font-semibold">{formatPoints(RECEIPT_GAME.points[r])}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
