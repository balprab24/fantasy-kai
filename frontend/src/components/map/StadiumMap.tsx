import { Icon } from "@/components/ui/Icon";
import type { LightLevel } from "@/lib/games";
import layers from "./layers.json";

interface Layer {
  /** The stadium's own point, percent of the map. */
  u: number;
  v: number;
  /** Its picture's box, percent of the map. */
  x: number;
  y: number;
  w: number;
  h: number;
}

const LAYERS: Record<string, Layer> = layers;

/** Where a stadium stands on the map; null for one that is not on it (a game abroad). */
export function placeOf(stadium: string | null | undefined): Layer | null {
  return stadium && Object.hasOwn(LAYERS, stadium) ? LAYERS[stadium] : null;
}

export interface MapLight {
  stadium: string;
  level: LightLevel;
  /** How much of it is on, 0 to 1. All of it when left out. */
  glow?: number;
  /** Written by it: a figure, or a word. */
  tag?: string | null;
  /** What the figure counts: "hurt". A phone has no room for it, and the sentence by the map has it. */
  unit?: string | null;
  /** A phone draws this instead of the word. */
  icon?: "rain" | "wind" | null;
}

/**
 * Where a stadium's tag goes. Under it, unless its neighbours are too close for that. These were worked out with all
 * thirty stadiums on the map at once, at four of its sizes, so that no two tags touch in any week but New York's
 * and Boston's on a phone. The one with the ring is `--gap` further off, outside it.
 */
const UNDER = "top-[calc(100%+var(--gap))] left-1/2 -translate-x-1/2";
const BESIDE = {
  right: "top-1/2 left-[calc(100%+18px)] -translate-y-1/2 md:left-[calc(100%+32px)]",
  left: "top-1/2 right-[calc(100%+18px)] -translate-y-1/2 md:right-[calc(100%+32px)]",
  over: "bottom-[calc(100%+var(--gap))] left-1/2 -translate-x-1/2",
};
const SIDE: Record<string, string> = {
  // Baltimore's leans west, or a word there runs onto New York's light.
  BAL00: "bottom-[calc(100%+var(--gap))] left-1/2 -translate-x-4/5",
  BOS00: BESIDE.over, BUF00: BESIDE.over, DET00: BESIDE.over, GNB00: BESIDE.over, NYC01: BESIDE.over,
  CHI98: BESIDE.left, CLE00: BESIDE.left, IND00: BESIDE.left, MIN01: BESIDE.left,
  JAX00: BESIDE.right, PHI00: BESIDE.right,
};

/**
 * The country at night, a stadium lit for every game: the more points expected, the brighter, and as much of that as
 * the caller leaves on. The light is a picture laid over the dark map and added to it (docs/kai/assets/map), so two
 * close together brighten the ground between them.
 *
 * A drawing of what is written beside it, so it is hidden from a screen reader and holds nothing a keyboard has to
 * pass through. `onPick` is a shortcut for a pointer (the ringed stadium can be pressed again, for its other game),
 * and the list or the card beside the map does the same for everyone. The caller's box is `position: relative` with
 * the map's own shape, 2160 by 1350.
 */
export function StadiumMap({
  lights,
  selected,
  ring,
  onPick,
  hover = false,
}: {
  lights: readonly MapLight[];
  /** The stadium the ring is round. */
  selected: string | null;
  /** The ring's size, as classes. */
  ring: string;
  onPick?: (stadium: string) => void;
  /** Pick by pointing, too. */
  hover?: boolean;
}) {
  const place = placeOf(selected);

  /** The lit stadium nearest the pointer, within `reach` pixels of it. */
  function nearest(event: React.MouseEvent<HTMLElement>, reach: number): string | null {
    const box = event.currentTarget.getBoundingClientRect();
    let best: { stadium: string; away: number } | null = null;
    for (const { stadium } of lights) {
      const at = placeOf(stadium);
      if (!at) continue;
      const away = Math.hypot(
        box.left + (at.u / 100) * box.width - event.clientX,
        box.top + (at.v / 100) * box.height - event.clientY,
      );
      if (away <= reach && (!best || away < best.away)) best = { stadium, away };
    }
    return best?.stadium ?? null;
  }
  const press = (event: React.MouseEvent<HTMLElement>) => {
    const stadium = nearest(event, 48);
    if (stadium) onPick?.(stadium);
  };
  const point = (event: React.PointerEvent<HTMLElement>) => {
    const stadium = event.pointerType === "touch" ? null : nearest(event, 26);
    if (stadium && stadium !== selected) onPick?.(stadium);
  };

  return (
    <div
      aria-hidden
      className="absolute inset-0 select-none"
      onClick={onPick && press}
      onPointerMove={onPick && hover ? point : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- our own file, already sized and compressed */}
      <img src="/map/us.webp" alt="" width={2160} height={1350} fetchPriority="high" draggable={false} className="absolute inset-0 size-full" />
      {lights.map(({ stadium, level, glow = 1 }) => {
        const at = placeOf(stadium);
        return (
          at && (
            // eslint-disable-next-line @next/next/no-img-element -- as above
            <img
              key={stadium}
              src={`/map/st-${stadium}-${level}.webp`}
              alt=""
              draggable={false}
              className="pointer-events-none absolute mix-blend-plus-lighter transition-opacity duration-250"
              style={{ left: `${at.x}%`, top: `${at.y}%`, width: `${at.w}%`, height: `${at.h}%`, opacity: glow }}
            />
          )
        );
      })}
      {lights.map(({ stadium, tag, unit, icon }) => {
        const at = placeOf(stadium);
        return (
          at && tag && (
            <span key={stadium} className="pointer-events-none absolute size-0" style={{ left: `${at.u}%`, top: `${at.v}%` }}>
              <span
                data-tag={stadium}
                className={`absolute text-[12px] leading-none font-[650] whitespace-nowrap [text-shadow:0_0_6px_var(--night),0_0_3px_var(--night)] md:text-[14px] ${stadium === selected ? "[--gap:20px] md:[--gap:26px]" : "[--gap:9px] md:[--gap:16px]"} ${SIDE[stadium] ?? UNDER}`}
              >
                {icon && <Icon name={icon} size={14} className="md:hidden" />}
                <span className={icon ? "max-md:hidden" : ""}>{tag}</span>
                {unit && <span className="max-md:hidden"> {unit}</span>}
              </span>
            </span>
          )
        );
      })}
      {place && (
        <span
          className={`pointer-events-none absolute -translate-1/2 rounded-full border-2 border-text transition-[left,top] duration-350 ${ring}`}
          style={{ left: `${place.u}%`, top: `${place.v}%` }}
        />
      )}
    </div>
  );
}
