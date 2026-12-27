"use client";

import { useState } from "react";
import { StadiumMap, placeOf } from "@/components/map/StadiumMap";
import { Beam } from "@/components/ui/Beam";
import { BUTTON_ICON } from "@/components/ui/buttons";
import { Icon } from "@/components/ui/Icon";
import { FULL_TEAM, favorite, gameAt, gameSentence, gameTitle, isOver, stadiumLights, weatherOf, wholePoints } from "@/lib/games";
import { clockTime, kickoffDay } from "@/lib/kickoff";
import { teamNickname } from "@/lib/teams";
import type { GameWeek } from "@/lib/types";

/** The map's place in the hero from lg, shared by the picture and by what is written on it. */
const MAP_BOX = "absolute aspect-[2160/1350] lg:top-[calc(var(--hh)*-0.012)] lg:left-(--ml) lg:w-(--mw)";

/**
 * The hero: a real week on the map, what the page says over it, and a card that reads one game out.
 * Point at a stadium, press one, or step through with the card's arrows.
 *
 * From lg everything stands on the map, placed by the design's own arithmetic: the hero's height
 * follows the page's width, the map's width follows the height, and the card hangs under the
 * map's right side. On a window too narrow for the whole map it slides left, so the East Coast,
 * where the most stadiums are, stays in view. Miami's light is then 42px from the window's edge, and
 * below about 1095 the card would have its next arrow under it: it stops 455px from that edge instead
 * (372 of card, 12 the arrow hangs out, 63 to the light, 8 between). Below lg the map is a strip on top and the card a panel at the bottom.
 */
export function HeroMap({ week, captured, children }: {
  week: GameWeek;
  /** "December 24", the day the lines and forecasts were read. */
  captured: string;
  /** The headline, the line under it and the ask. */
  children: React.ReactNode;
}) {
  const { games } = week;
  // The first still to be played, for a capture made partway through its week.
  const [index, setIndex] = useState(() => Math.max(0, games.findIndex((g) => !isOver(g))));
  const game = games[index];
  const step = (by: number) => setIndex((index + by + games.length) % games.length);

  return (
    <section
      aria-labelledby="hero-title"
      // The country at night, whichever theme the rest of the page is in.
      data-theme="dark"
      className="relative bg-night lg:h-(--hh) lg:overflow-hidden lg:[--card:min(calc(53cqw-var(--hh)*0.72+var(--mw)*0.857-372px),calc(100cqw-455px))] lg:[--hh:clamp(840px,calc(560px+23.6cqw),1200px)] lg:[--lm:max(clamp(20px,4.45vw,64px),calc(50cqw-clamp(1312px,80cqw,1700px)/2))] lg:[--ml:min(calc(53cqw-var(--hh)*0.72),calc(100cqw-var(--mw)*0.985))] lg:[--mw:calc(var(--hh)*1.44)]"
    >
      <div className="relative h-[67cqw] overflow-hidden lg:static lg:h-auto lg:overflow-visible">
        <div className={`top-[7.7cqw] left-[-3.6cqw] w-[107cqw] ${MAP_BOX}`}>
          <StadiumMap
            lights={stadiumLights(games)}
            selected={game?.stadium?.id ?? null}
            ring="size-[34px] lg:size-[54px]"
            hover
            onPick={(stadium) => setIndex(games.findIndex((g) => g === gameAt(games, stadium, game?.id ?? null)))}
          />
        </div>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] bg-[linear-gradient(transparent,var(--night)_88%)] max-lg:hidden" />
      {/* The loud weather, written over the fade so all of it can be read. */}
      <div aria-hidden className={`pointer-events-none max-xl:hidden ${MAP_BOX}`}>
        {games.map((g) => {
          const at = placeOf(g.stadium?.id);
          const weather = weatherOf(g);
          if (!at || !weather?.loud) return null;
          // Into open ground: the Northeast is crowded on its left, the rest on its right.
          const right = at.u > 85 && at.v < 45;
          return (
            <span
              key={g.id}
              className={`absolute inline-flex items-center gap-[7px] text-[15px] leading-none whitespace-nowrap text-soft ${
                right ? "translate-x-[22px] translate-y-[14px]" : "translate-x-[calc(-100%-24px)] -translate-y-1/2"
              }`}
              style={{ left: `${at.u}%`, top: `${at.v}%` }}
            >
              <Icon name={weather.loud} size={17} />
              {weather.tag}
            </span>
          );
        })}
      </div>

      <div className="relative px-[clamp(20px,4.45vw,64px)] max-lg:pt-[18px] lg:absolute lg:bottom-[clamp(44px,4.2cqw,84px)] lg:left-(--lm) lg:w-[min(clamp(620px,46cqw,940px),calc(var(--card)-var(--lm)-24px))] lg:px-0">
        {children}
      </div>

      {game && (
        <div className="relative mt-9 bg-board px-[clamp(20px,4.45vw,64px)] pt-5 pb-4 lg:absolute lg:bottom-[clamp(40px,4cqw,80px)] lg:left-(--card) lg:mt-0 lg:w-[372px] lg:bg-transparent lg:p-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="type-row lg:whitespace-nowrap">{gameTitle(game)}</h2>
            <div className="-mr-3 flex">
              <button type="button" aria-label="Previous game" onClick={() => step(-1)} className={BUTTON_ICON}>
                <Icon name="chevronLeft" />
              </button>
              <button type="button" aria-label="Next game" onClick={() => step(1)} className={BUTTON_ICON}>
                <Icon name="chevronRight" />
              </button>
            </div>
          </div>
          <div aria-live="polite">
            <p className="sr-only">{gameTitle(game)}</p>
            <p className="text-[15.5px] leading-[22px] text-soft">
              {game.kickoff ? `${kickoffDay(game.kickoff)} ${clockTime(game.kickoff)} ET` : "Time to be decided"}
            </p>
            <p className="mt-1.5 min-h-12 text-[16.5px] leading-6">{gameSentence(game, games)}</p>
            <ul className="mt-2.5">
              {[game.away, game.home].map((side, i) => {
                const bright = favorite(game) !== (i === 0 ? "home" : "away");
                return (
                  <li key={side.team} className={`grid h-[52px] grid-cols-[108px_minmax(0,1fr)_28px] items-center gap-3 border-t border-line text-[16.5px] ${bright ? "" : "text-soft"}`}>
                    <span className="font-[580]">{teamNickname(side.team)}</span>
                    <Beam value={side.expected ?? 0} max={FULL_TEAM} hue="var(--beam)" className="h-2" />
                    <span className="text-right font-[620]">
                      {wholePoints(side) ?? "–"}
                      <span className="sr-only"> points expected</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="border-t border-line pt-2.5 text-[14px] leading-[19px] text-mute">
            Real lines and forecasts for Week {week.week}, read {captured}.
          </p>
        </div>
      )}
    </section>
  );
}
