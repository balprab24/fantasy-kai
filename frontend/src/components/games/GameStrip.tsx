import { useLayoutEffect, useRef } from "react";
import type { GameMark } from "@/lib/gameLayers";
import { gameWords, isOver, wholePoints } from "@/lib/games";
import { kickoffShort } from "@/lib/kickoff";
import type { Game, GameSide } from "@/lib/types";

/**
 * Every game in a row, to choose from: the two teams with the points the line expects of each, or the score once it is
 * over, and under them what the map is showing. The map is a picture, so this is the way to a game with a keyboard
 * or a screen reader, which hears the whole game (`gameWords`).
 */
export function GameStrip({ games, openId, markOf, onOpen }: {
  games: readonly Game[];
  openId: number | null;
  markOf: (game: Game) => GameMark;
  onOpen: (id: number) => void;
}) {
  const strip = useRef<HTMLUListElement>(null);
  // The open game can be chosen on the map, or by the clock. The strip alone moves, never the page.
  useLayoutEffect(() => {
    const [list, item] = [strip.current, strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement];
    if (!list || !item) return;
    const [left, right] = [item.offsetLeft, item.offsetLeft + item.offsetWidth];
    if (left < list.scrollLeft || right > list.scrollLeft + list.clientWidth) list.scrollLeft = (left + right - list.clientWidth) / 2;
  }, [openId, games]);
  return (
    <ul ref={strip} aria-label="Games" className="relative flex flex-none [scrollbar-width:thin] gap-2 lap:gap-1.5 overflow-x-auto pb-1">
      {games.map((game) => {
        const { note } = markOf(game);
        const words = gameWords(game);
        // The short time is in the words already, in full.
        const said = note === kickoffShort(game.kickoff) || words.toLowerCase().includes(note.toLowerCase());
        return (
          <li key={game.id} className="flex-none">
            <button
              type="button"
              aria-pressed={game.id === openId}
              aria-label={said ? words : `${words}, ${note}`}
              onClick={() => onOpen(game.id)}
              className="group h-full min-w-[92px] cursor-pointer rounded-[10px] bg-board px-3.5 py-2 text-left leading-[1.35] lap:min-w-[84px] lap:rounded-control lap:px-2.5 lap:py-1.5 lap:text-note hover:bg-raise focus-visible:-outline-offset-2 aria-pressed:bg-chosen in-data-[theme=light]:bg-tray"
            >
              <span aria-hidden className="block font-semibold">
                <Side side={game.away} over={isOver(game)} />
                <Side side={game.home} over={isOver(game)} />
              </span>
              <span aria-hidden className="block text-[13.5px] lap:text-fine whitespace-nowrap text-mute group-aria-pressed:text-soft">
                {note}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Side({ side, over }: { side: GameSide; over: boolean }) {
  return (
    <span className="block whitespace-nowrap">
      {side.team} {over ? side.score : (wholePoints(side) ?? "–")}
    </span>
  );
}
