import type { CSSProperties } from "react";
import { formatPoints } from "@/lib/board";
import { fullLight, lampLight, type LampWeek } from "@/lib/light";

const WORDS = { out: "Out", bye: "Bye", none: "No game" } as const;

/**
 * A season as a row of lamps: one a week, brighter and bigger for more points, a ring for a week he
 * did not play and a speck for the bye. The figure is under every lamp, so the light is never the
 * only cue.
 *
 * On a narrow screen the row scrolls sideways inside itself rather than shrinking, and it is a Tab
 * stop there: a row of figures holds nothing else a keyboard could scroll it by.
 */
export function WeekLamps({ weeks, hue, label }: { weeks: readonly LampWeek[]; hue: string; label: string }) {
  const full = fullLight(weeks.flatMap((w) => (w.state === "played" ? [w.points] : [])));
  return (
    <div role="region" aria-label={`${label}, scroll sideways for more weeks`} tabIndex={0} className="relative -mx-5 overflow-x-auto focus-visible:-outline-offset-2 px-3.5 md:mx-0 md:px-0 lap:text-note">
      <ol aria-label={label} className="flex min-w-full" style={{ "--hue": hue } as CSSProperties}>
        {weeks.map((w) => (
          <li
            key={w.week}
            data-week={w.state}
            className="grid min-w-[46px] flex-1 justify-items-center gap-1.5 py-1 whitespace-nowrap"
          >
            <span className="text-[13.5px] lap:text-fine leading-[17px] text-mute">
              <span className="sr-only">Week </span>
              {w.week}
            </span>
            <span aria-hidden className="grid h-[42px] lap:h-8 place-items-center">
              <Lamp week={w} full={full} />
            </span>
            {w.state === "played" ? (
              <>
                <span className="leading-5 font-[580]">
                  {formatPoints(w.points)}
                  <span className="sr-only"> points</span>
                </span>
                {w.note && <span className="text-[14px] lap:text-fine leading-[18px] text-soft">{w.note}</span>}
              </>
            ) : (
              <span className={`text-center leading-5 whitespace-normal text-mute ${w.state === "none" ? "text-[14px] lap:text-fine" : "font-[580]"}`}>{WORDS[w.state]}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Lamp({ week, full }: { week: LampWeek; full: number }) {
  if (week.state === "bye") return <span className="lamp size-[5px] bg-speck" />;
  if (week.state !== "played") return <span className="lamp lamp-ring size-[25px]" />;
  const { size, rim, core, glow } = lampLight(week.points, full);
  const dim = "color-mix(in srgb, var(--hue) 41%, var(--night))";
  return (
    <span
      className="lamp"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle, color-mix(in srgb, var(--hot) ${core}%, ${dim}) 28%, color-mix(in srgb, var(--hue) ${rim}%, var(--night)) 80%)`,
        boxShadow: glow ? `0 0 ${glow}px color-mix(in srgb, var(--hue) 40%, transparent)` : undefined,
      }}
    />
  );
}
