import { formatPoints } from "@/lib/board";
import { accuracyLines, goodToKnow, pickReasons, type Pick, type PickReason } from "@/lib/streamers";
import type { Game, InjuredPlayer } from "@/lib/types";

const FIGURE: Record<PickReason["kind"], string> = { average: "", gained: "", lost: "text-soft", rounding: "text-soft" };

/**
 * The reasons behind one pick's points, as a list that adds up: an average one, what each thing moved it
 * by, the total. Each piece of light starts where the one above it ended. Then what we know and don't count, if
 * there is any.
 *
 * It lays itself out by the room it is given, since it stands both in half a page and under a row.
 */
export function PickReasons({ pick, game, hurt, now, total, lead = false }: {
  pick: Pick;
  game: Game | undefined;
  hurt: readonly InjuredPlayer[];
  /** What was known before a game is not said after it has begun. */
  now: number;
  /** What the total is: "Saints defense this week". */
  total: string;
  /** It is what this part of the page is about, so its total is the big figure. */
  lead?: boolean;
}) {
  const rows = pickReasons(pick, game);
  const max = 1.05 * Math.max(1, ...rows.flatMap((r) => [r.from, r.to]));
  const facts = goodToKnow(pick, game, hurt, now);
  const kicks = accuracyLines(pick);
  return (
    <div className="@container min-w-0">
      <dl>
        {rows.map((r) => (
          <div
            key={r.key}
            className="grid grid-cols-[minmax(0,1fr)_52px] items-center gap-x-[26px] gap-y-2 border-t border-line pt-[11px] pb-3.5 @xl:min-h-[54px] @xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_52px] @xl:py-2 lap:gap-y-1 lap:pt-1.5 lap:pb-2 lap:@xl:min-h-[30px] lap:@xl:py-0.5"
          >
            <dt className="col-start-1 row-start-1 text-[16px] leading-[22px] text-balance @xl:text-[17px] lap:text-note lap:leading-[1.4]">{r.label}</dt>
            <dd aria-hidden className="col-span-2 row-start-2 @xl:col-span-1 @xl:col-start-2 @xl:row-start-1">
              <Piece row={r} max={max} />
            </dd>
            <dd className={`col-start-2 row-start-1 text-right text-[16px] font-semibold @xl:col-start-3 @xl:text-[17px] lap:text-figure ${FIGURE[r.kind]}`}>{r.figure}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3 lap:pt-1.5">
          <dt className="text-[17px] lap:text-name font-semibold">{total}</dt>
          <dd className={`type-big text-lit ${lead ? "text-[28px] leading-9 lap:text-sum lap:leading-8" : "text-[22px] leading-7 lap:text-title"}`}>{formatPoints(pick.points)}</dd>
        </div>
      </dl>
      {(facts.length > 0 || kicks.length > 0) && (
        <div className={lead ? "mt-7 lap:mt-3" : "mt-5 lap:mt-3"}>
          <h3 className="text-[16px] leading-6 font-semibold lap:text-note lap:leading-[1.4]">Good to know, not counted</h3>
          {facts.length > 0 && (
            <ul className="mt-1 text-[16px] leading-6 text-pretty text-soft lap:mt-0.5 lap:text-note lap:leading-[1.45]">
              {facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          )}
          {kicks.length > 0 && (
            <>
              <h4 className="mt-3 text-[16px] leading-6 text-soft lap:mt-2 lap:text-note lap:leading-[1.4]">Field goals he has made</h4>
              <dl className="mt-1.5 max-w-[34em] text-[15.5px] leading-[22px] text-soft lap:mt-1 lap:text-note lap:leading-[1.4]">
                {kicks.map(({ from, made }) => (
                  <div key={from} className="flex justify-between gap-4 border-t border-line py-1.5 lap:py-1">
                    <dt className="whitespace-nowrap">{from}</dt>
                    <dd className="text-right">{made}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** One reason's piece of the running total: an average one from zero, a gain lit, a loss an empty dashed end. */
function Piece({ row, max }: { row: PickReason; max: number }) {
  const at = (points: number) => Math.min(100, Math.max(0, (100 * points) / max));
  const [left, right] = [at(Math.min(row.from, row.to)), at(Math.max(row.from, row.to))];
  const look = {
    average: "rounded-full bg-mute",
    gained: "min-w-1 rounded-[4px] bg-fill",
    lost: "min-w-1 rounded-[4px] border-[1.5px] border-dashed border-dash",
    rounding: "min-w-0.5 bg-dash",
  }[row.kind];
  return (
    <span className="relative block h-3 lap:h-2.5 overflow-hidden rounded-full bg-track">
      <span className={`absolute inset-y-0 ${look}`} style={{ left: `${left}%`, width: `${right - left}%` }} />
    </span>
  );
}
