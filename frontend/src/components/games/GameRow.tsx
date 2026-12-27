import { Beam } from "@/components/ui/Beam";
import { Icon } from "@/components/ui/Icon";
import { FULL_TEAM, favorite, favoriteText, gameWords, isOver, weatherOf, wholePoints } from "@/lib/games";
import { clockTime, kickoffLabel } from "@/lib/kickoff";
import { teamNickname } from "@/lib/teams";
import type { Game, GameSide } from "@/lib/types";

/** The columns, shared by the rows and the labels over them. */
export const GAME_COLUMNS =
  "md:grid md:grid-cols-[92px_minmax(0,1.5fr)_118px_minmax(0,1fr)_20px] md:gap-x-[clamp(16px,2.1vw,30px)]";

/**
 * One game. The whole row is the button that opens it, and it is read as a sentence (`gameWords`);
 * what is drawn is hidden from a screen reader, because its columns mean nothing without their
 * labels.
 */
export function GameRow({
  game,
  open,
  onToggle,
  withDay,
  children,
}: {
  game: Game;
  open: boolean;
  onToggle: () => void;
  /** Say the day beside the time: the list is not grouped by day. */
  withDay: boolean;
  /** What is under the row once it is open. */
  children?: React.ReactNode;
}) {
  const weather = weatherOf(game);
  const line = favoriteText(game);
  const panel = `game-${game.id}`;
  return (
    <li className={`-mx-5 border-t border-line px-5 md:rounded-[14px] md:border-0 ${open ? "bg-board" : ""}`}>
      <button
        type="button"
        id={`${panel}-row`}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        aria-label={gameWords(game)}
        onClick={onToggle}
        className={`group block w-full cursor-pointer py-3 text-left focus-visible:-outline-offset-2 max-md:-mx-3 max-md:w-[calc(100%+24px)] max-md:px-3 md:min-h-[78px] md:items-center md:border-t md:border-line ${GAME_COLUMNS}`}
      >
        <span aria-hidden className="flex items-baseline justify-between text-[14.5px] leading-5 text-soft max-md:mb-1 md:block md:text-[15.5px]">
          <span>{game.kickoff !== null && !withDay ? clockTime(game.kickoff) : kickoffLabel(game.kickoff)}</span>
          <span className="md:hidden">
            {isOver(game) && `Final ${game.away.score}–${game.home.score}. `}
            {line === null ? "No line yet" : `${line}, ${game.totalLine} total`}
          </span>
          {isOver(game) && (
            <span className="block text-[14px] text-mute max-md:hidden">
              Final {game.away.score}–{game.home.score}
            </span>
          )}
        </span>
        <span aria-hidden className="block min-w-0">
          <TeamLine side={game.away} favored={favorite(game) !== "home"} />
          <TeamLine side={game.home} favored={favorite(game) !== "away"} />
        </span>
        <span aria-hidden className="max-md:hidden">
          <span className="block text-[19px] leading-[23px] font-semibold">{game.totalLine ?? "–"}</span>
          <span className="block text-[14px] leading-[19px] whitespace-nowrap text-mute">{line ?? "No line yet"}</span>
        </span>
        {weather && (
          <span aria-hidden className="flex items-center gap-3 text-[15px] leading-5 max-md:mt-2 max-md:gap-2.5 md:text-[16px] md:leading-[21px]">
            {weather.loud && <Icon name={weather.loud} size={18} className="text-soft" />}
            <span className={weather.loud ? "" : "text-mute"}>
              {weather.text}
              {weather.detail && <span className="block text-[14px] leading-[19px] text-mute max-md:hidden">{weather.detail}</span>}
            </span>
          </span>
        )}
        {/* Its own column, so that it stays there when there is no weather beside it. */}
        <Icon name="chevronDown" size={18} className={`text-mute group-hover:text-lit max-md:hidden md:col-start-5 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id={panel} role="group" aria-labelledby={`${panel}-row`}>
          {children}
        </div>
      )}
    </li>
  );
}

/** A team, its light and its number. The favourite is brighter; neither is, in a pick'em. */
function TeamLine({ side, favored }: { side: GameSide; favored: boolean }) {
  const points = wholePoints(side);
  return (
    <span className={`grid grid-cols-[108px_minmax(0,1fr)_28px] items-center gap-3 text-[16px] leading-6 md:grid-cols-[114px_minmax(0,1fr)_28px] md:text-[16.5px] ${favored ? "" : "text-soft"}`}>
      <span className="truncate font-[580]">{teamNickname(side.team)}</span>
      <Beam value={side.expected ?? 0} max={FULL_TEAM} hue="var(--color-beam)" className="h-2" />
      <span className={`text-right ${favored ? "font-[620]" : "font-[560]"}`}>{points ?? "–"}</span>
    </span>
  );
}
