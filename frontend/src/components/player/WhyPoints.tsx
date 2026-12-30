import { formatPoints } from "@/lib/board";
import { positionHue } from "@/lib/positions";
import type { ProjectionRow } from "@/lib/types";
import { COUNTED_FIRST, nothingNew, whyRows, type WhyRow } from "@/lib/weekChanges";
import { SECTION_HEADING } from "../ui/Section";

const COLOUR: Record<WhyRow["kind"], string> = { usual: "", gained: "text-lit", lost: "text-soft", none: "text-soft" };

/**
 * Why his number is what it is: what he usually scores, each thing about the week with its sign, and
 * the total they add up to. Every piece of a beam starts where the one above it ended, so the last one
 * ends at the total.
 */
export function WhyPoints({
  title,
  lead,
  row,
  counted,
  total,
  stale,
  children,
}: {
  /** "Why 9.8", unless they are the points of the man playing for him. */
  title?: string;
  /** Said before the figures. */
  lead?: React.ReactNode;
  row: ProjectionRow;
  /** Whether the week is in his points yet. */
  counted: boolean;
  /** What the total is: "If he plays", or the week. */
  total: string;
  /** Another ruleset is being scored, and these are the last one's figures. */
  stale: boolean;
  /** Under the total: what the points are scored by. */
  children: React.ReactNode;
}) {
  const rows = whyRows(row);
  const max = 1.12 * Math.max(1, ...rows.flatMap((r) => [r.from ?? 0, r.to ?? 0]));
  return (
    <section aria-labelledby="why" className="min-w-0">
      <h2 id="why" className={`mb-3.5 lap:mb-1.5 ${SECTION_HEADING}`}>
        {title ?? `Why ${formatPoints(row.points)}`}
      </h2>
      {lead}
      <dl className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
        {rows.map((r) => (
          <div
            key={r.key}
            className="grid grid-cols-[minmax(0,1fr)_56px] items-center gap-x-4 border-t border-line pt-3 pb-[15px] md:min-h-[72px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_56px] md:gap-x-7 md:py-[11px] lap:min-h-0 lap:py-1.5"
          >
            <dt className="col-start-1 row-start-1 min-w-0 max-md:contents">
              <span className="block text-[16.5px] leading-[23px] font-[560] md:text-[17px] lap:text-name lap:leading-[1.4]">{r.label}</span>
              <span className="block type-small text-soft max-md:col-span-2 max-md:row-start-2 md:leading-6 lap:leading-[1.4]">{r.reason}</span>
            </dt>
            {r.from !== null && r.to !== null && (
              <dd aria-hidden className="max-md:col-span-2 max-md:row-start-3 max-md:mt-[9px] md:col-start-2">
                <Piece row={r} from={r.from} to={r.to} max={max} hue={positionHue(row.position)} />
              </dd>
            )}
            <dd className={`col-start-2 row-start-1 text-right text-[16.5px] font-semibold md:col-start-3 md:text-[18px] lap:text-figure ${COLOUR[r.kind]}`}>{r.figure}</dd>
          </div>
        ))}
        {(!counted || nothingNew(row)) && (
          <div className="border-t border-line pt-3 pb-[15px] md:py-[11px] lap:py-1.5">
            <dt className="text-[16.5px] leading-[23px] font-[560] md:text-[17px] lap:text-name lap:leading-[1.4]">{counted ? "Nothing new" : "Not counted yet"}</dt>
            <dd className="type-small text-soft md:leading-6 lap:leading-[1.4]">
              {counted ? "Nothing about this week changes his number." : `${COUNTED_FIRST}.`}
            </dd>
          </div>
        )}
        <div className="flex items-baseline justify-between border-t border-line pt-3.5 lap:pt-1.5">
          <dt className="text-[17px] lap:text-name font-semibold">{total}</dt>
          <dd className="type-big text-[34px] leading-[44px] lap:text-sum lap:leading-8 text-lit">{formatPoints(row.points)}</dd>
        </div>
      </dl>
      <p className="mt-2 lap:mt-1 type-small text-mute">{children}</p>
    </section>
  );
}

/** One row's piece of the running total: his usual from zero, a gain in `hot`, a loss as an empty dashed end. */
function Piece({ row, from, to, max, hue }: { row: WhyRow; from: number; to: number; max: number; hue: string }) {
  const at = (points: number) => Math.min(100, Math.max(0, (100 * points) / max));
  const [left, right] = [at(Math.min(from, to)), at(Math.max(from, to))];
  const look = {
    usual: "rounded-full bg-[linear-gradient(90deg,color-mix(in_srgb,var(--hue)_33%,transparent),var(--hue))]",
    gained: "min-w-0.5 rounded-[4px] bg-hot",
    lost: "min-w-0.5 rounded-[4px] border-[1.5px] border-dashed border-dash",
    none: "",
  }[row.kind];
  return (
    <span className="relative block h-3.5 lap:h-2.5 overflow-hidden rounded-full bg-track" style={{ "--hue": hue } as React.CSSProperties}>
      <span className={`absolute inset-y-0 ${look}`} style={{ left: `${left}%`, width: `${right - left}%` }} />
    </span>
  );
}
