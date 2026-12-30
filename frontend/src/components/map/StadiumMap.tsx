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
  /** A phone or a tablet draws this instead of the word. */
  icon?: "rain" | "wind" | null;
  /** The temperature there, after the word when there is one: "47°". */
  temp?: string | null;
}

/**
 * Where a stadium's tag goes: on a phone, then on anything wider. Under it when it isn't listed. Worked out against the
 * stadiums of every regular-season week of 2025 and 2026, for a figure, a temperature and a word at each, so that no two
 * tags touch and as few as possible lie on another stadium's light: some do, in the crowded East. On a phone, rain at two
 * close neighbours can still put their tags a hair over each other. The one with the ring is `--gap` further off.
 */
type Spot = "under" | "underWest" | "underEast" | "over" | "overWest" | "overEast" | "west" | "east";
const PHONE: Record<Spot, string> = {
  under: "max-md:top-[calc(100%+var(--gap))] max-md:left-1/2 max-md:-translate-x-1/2",
  underWest: "max-md:top-[calc(100%+var(--gap))] max-md:left-1/2 max-md:-translate-x-4/5",
  underEast: "max-md:top-[calc(100%+var(--gap))] max-md:left-1/2 max-md:-translate-x-1/5",
  over: "max-md:bottom-[calc(100%+var(--gap))] max-md:left-1/2 max-md:-translate-x-1/2",
  overWest: "max-md:bottom-[calc(100%+var(--gap))] max-md:left-1/2 max-md:-translate-x-4/5",
  overEast: "max-md:bottom-[calc(100%+var(--gap))] max-md:left-1/2 max-md:-translate-x-1/5",
  west: "max-md:top-1/2 max-md:right-[calc(100%+var(--gap)+3px)] max-md:-translate-y-1/2",
  east: "max-md:top-1/2 max-md:left-[calc(100%+var(--gap)+3px)] max-md:-translate-y-1/2",
};
const WIDER: Record<Spot, string> = {
  under: "md:top-[calc(100%+var(--gap))] md:left-1/2 md:-translate-x-1/2",
  underWest: "md:top-[calc(100%+var(--gap))] md:left-1/2 md:-translate-x-4/5",
  underEast: "md:top-[calc(100%+var(--gap))] md:left-1/2 md:-translate-x-1/5",
  over: "md:bottom-[calc(100%+var(--gap))] md:left-1/2 md:-translate-x-1/2",
  overWest: "md:bottom-[calc(100%+var(--gap))] md:left-1/2 md:-translate-x-4/5",
  overEast: "md:bottom-[calc(100%+var(--gap))] md:left-1/2 md:-translate-x-1/5",
  west: "md:top-1/2 md:right-[calc(100%+var(--gap)+4px)] md:-translate-y-1/2",
  east: "md:top-1/2 md:left-[calc(100%+var(--gap)+4px)] md:-translate-y-1/2",
};
const SPOTS: Record<string, readonly [phone: Spot, wider: Spot]> = {
  BAL00: ["east", "underEast"],
  BOS00: ["overEast", "over"],
  BUF00: ["overWest", "overEast"],
  CAR00: ["underWest", "underEast"],
  CHI98: ["west", "west"],
  CIN00: ["west", "underWest"],
  CLE00: ["west", "overWest"],
  DAL00: ["over", "over"],
  DEN00: ["over", "under"],
  DET00: ["over", "underWest"],
  GNB00: ["over", "over"],
  IND00: ["underEast", "west"],
  JAX00: ["east", "east"],
  MIN01: ["over", "over"],
  NAS00: ["underWest", "underWest"],
  NYC01: ["overWest", "east"],
  PHI00: ["west", "west"],
  PIT00: ["underWest", "under"],
  SFO01: ["over", "over"],
  TAM00: ["west", "under"],
  VEG00: ["over", "over"],
  WAS00: ["underEast", "east"],
};
const spotOf = (stadium: string) => {
  const [phone, wider] = SPOTS[stadium] ?? ["under", "under"];
  return `${PHONE[phone]} ${WIDER[wider]}`;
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
      {lights.map(({ stadium, tag, unit, icon, temp }) => {
        const at = placeOf(stadium);
        return (
          at && (tag || temp) && (
            <span key={stadium} className="pointer-events-none absolute size-0" style={{ left: `${at.u}%`, top: `${at.v}%` }}>
              <span
                data-tag={stadium}
                className={`absolute text-[12px] leading-none font-[650] whitespace-nowrap [text-shadow:0_0_6px_var(--night),0_0_3px_var(--night)] md:text-[14px] lap:text-note ${stadium === selected ? "[--gap:20px] md:[--gap:26px]" : "[--gap:8px] md:[--gap:16px]"} ${spotOf(stadium)}`}
              >
                {icon && <Icon name={icon} size={14} className="inline wide:hidden" />}
                {tag && <span className={icon ? "max-wide:hidden" : ""}>{tag}</span>}
                {unit && <span className="max-md:hidden"> {unit}</span>}
                {temp && `${tag ? " " : ""}${temp}`}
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
