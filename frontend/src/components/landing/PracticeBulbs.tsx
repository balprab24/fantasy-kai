"use client";

import { useState } from "react";
import { Beam } from "@/components/ui/Beam";
import { Bulb } from "@/components/ui/Bulb";
import { formatPoints } from "@/lib/board";
import { NEXT_BACK, PRACTICE_RATES } from "@/lib/injuryRates";

const BULBS = [
  { after: "full", label: "Full practice" },
  { after: "limited", label: "Limited practice" },
  { after: "none", label: "No practice" },
] as const;

/** The points that reach the end of the two beams. */
const REACH = 16;

/**
 * Three bulbs, one for each kind of last practice, each as bright as the share of players who then
 * played. Pick an injury and they change to its own. Under them, what the next man scores.
 *
 * Every number is out of `lib/injuryRates.ts`, which a test holds to the frozen rates.
 * The rates are for anyone on the injury report. "Questionable" is a status with rates of its own
 * (49% play after no practice, not 11%), so the heading does not say it, though the design's does.
 */
export function PracticeBulbs() {
  const [key, setKey] = useState(PRACTICE_RATES[0].key);
  const row = PRACTICE_RATES.find((r) => r.key === key)!;
  return (
    <section aria-labelledby="bulbs-title" className="landing-width pt-[72px] lg:pt-[120px]">
      <div className="grid grid-cols-[minmax(0,1fr)] items-center lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[1fr_auto_auto_auto_1fr] lg:gap-x-[72px]">
        <h2 id="bulbs-title" className="type-section lg:row-start-2">
          He&rsquo;s hurt. <span className="whitespace-nowrap">So is he playing?</span>
        </h2>
        <p className="mt-3.5 max-w-[34em] text-[17px] leading-[26px] text-soft lg:row-start-3 lg:mt-5 lg:text-[19px] lg:leading-[29px]">
          His last practice of the week tells you most of it. We counted {row.cases.toLocaleString("en-US")} cases since 2015.
        </p>
        {/* Light, on the dark: on a light page it is a panel of its own. */}
        <div
          data-theme="dark"
          className="mt-[74px] in-data-[theme=light]:mt-7 in-data-[theme=light]:overflow-hidden in-data-[theme=light]:rounded-panel in-data-[theme=light]:bg-night in-data-[theme=light]:pt-[74px] in-data-[theme=light]:pb-7 lg:col-start-2 lg:row-span-5 lg:row-start-1 lg:mt-0 lg:pt-[60px] in-data-[theme=light]:lg:mt-0 in-data-[theme=light]:lg:pt-[92px] in-data-[theme=light]:lg:pb-9"
        >
          <div role="group" aria-label="Chance he plays, by his last practice" className="flex">
            {BULBS.map(({ after, label }) => (
              <div key={after} className="flex min-w-0 flex-1 flex-col items-center">
                <Bulb
                  chance={row[after] / 100}
                  lazy
                  className="relative text-[56px] lg:text-[92px]"
                  cord="h-[58px] w-[2.6px] bg-[linear-gradient(transparent,var(--cord))] lg:h-[110px]"
                />
                <p className="type-big mt-2.5 text-[34px] lg:mt-5 lg:text-[64px]">
                  {row[after]}
                  <span className="ml-[.06em] text-[.5em]">%</span>
                </p>
                <p className="mt-2 text-center text-[14px] leading-6 text-soft lg:text-[18px]">{label}</p>
              </div>
            ))}
          </div>
        </div>
        <div role="group" aria-label="Injury" className="mt-[26px] flex flex-wrap gap-2 lg:row-start-4 lg:mt-7 lg:gap-2.5">
          {PRACTICE_RATES.map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={r.key === key}
              onClick={() => setKey(r.key)}
              className={`min-h-11 cursor-pointer rounded-full border px-3.5 text-[16px] whitespace-nowrap hover:transition-colors lg:px-4 ${
                r.key === key ? "border-fill bg-fill font-semibold text-on-fill" : "border-edge text-soft hover:border-soft hover:text-text"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="sr-only">
          {row.label}: {row.full}% played after a full practice, {row.limited}% after a limited one, {row.none}% after none.
        </p>
      </div>

      <div className="mt-9 grid items-center gap-x-[72px] gap-y-4 lg:mt-[72px] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:border-t lg:border-line lg:pt-[34px]">
        <p className="text-[18px] leading-[27px] lg:text-[21px] lg:leading-[31px]">
          <b className="font-semibold">And if he sits?</b> When a starting running back missed a game in {NEXT_BACK.season}, the
          next one scored almost twice his usual. That is {NEXT_BACK.cases} games, in Half PPR.
        </p>
        <div className="grid gap-2.5 text-[16px] lg:text-[16.5px]">
          <NextBack label="Usually" points={NEXT_BACK.usual} />
          <NextBack label="As the starter" points={NEXT_BACK.scored} usual={NEXT_BACK.usual} />
        </div>
      </div>
    </section>
  );
}

function NextBack({ label, points, usual = null }: { label: string; points: number; usual?: number | null }) {
  const plain = usual === null;
  return (
    <p className={`grid grid-cols-[104px_minmax(0,1fr)_40px] items-center gap-3 lg:grid-cols-[120px_minmax(0,1fr)_54px] lg:gap-4 ${plain ? "text-soft" : ""}`}>
      <span className="whitespace-nowrap">{label}</span>
      <Beam
        value={points}
        max={REACH}
        usual={usual}
        hue={plain ? "color-mix(in srgb, var(--pos-rb) 51%, var(--night))" : "var(--pos-rb)"}
        className="h-[11px] lg:h-3"
      />
      <b className={`text-right ${plain ? "font-[560]" : "font-semibold"}`}>
        {formatPoints(points)}
        <span className="sr-only"> points</span>
      </b>
    </p>
  );
}
