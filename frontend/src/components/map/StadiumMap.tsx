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

export interface StadiumLight {
  stadium: string;
  level: LightLevel;
}

/**
 * The country at night, a stadium lit for every game: the more points expected, the brighter. The
 * light is a picture laid over the dark map and added to it (docs/kai/assets/map), so two close
 * together brighten the ground between them.
 *
 * A drawing of what is written beside it, so it is hidden from a screen reader and holds nothing a
 * keyboard has to pass through. `onPick` is a shortcut for a pointer (the ringed stadium can be pressed
 * again, for its other game), and the list or the card
 * beside the map does the same for everyone. The caller's box is `position: relative` with the
 * map's own shape, 2160 by 1350.
 */
export function StadiumMap({
  lights,
  selected,
  ring,
  onPick,
  hover = false,
}: {
  lights: readonly StadiumLight[];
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
      {lights.map(({ stadium, level }) => {
        const at = placeOf(stadium);
        return (
          at && (
            // eslint-disable-next-line @next/next/no-img-element -- as above
            <img
              key={stadium}
              src={`/map/st-${stadium}-${level}.webp`}
              alt=""
              draggable={false}
              className="pointer-events-none absolute mix-blend-plus-lighter"
              style={{ left: `${at.x}%`, top: `${at.y}%`, width: `${at.w}%`, height: `${at.h}%` }}
            />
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
