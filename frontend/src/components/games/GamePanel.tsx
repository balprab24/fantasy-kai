import Link from "next/link";
import type { ReactNode } from "react";
import { About, AboutPart } from "@/components/ui/About";
import { Skeleton } from "@/components/ui/StatusMessage";
import { BUTTON_SECONDARY, LINK_QUIET } from "@/components/ui/buttons";
import { PosTag } from "@/components/ui/PosTag";
import { StadiumPhoto } from "@/components/ui/StadiumPhoto";
import { StatBox } from "@/components/ui/StatBox";
import { pointsTone, type PointBands } from "@/lib/bands";
import { formatPoints } from "@/lib/board";
import { hurtIn, mineIn, type MyPlayers } from "@/lib/gameLayers";
import { favoriteText, gameTitle, isOver, pointsCount, teamPlayers, teamSay, weatherOf, weatherSay, type TeamPlayer } from "@/lib/games";
import { oddsOf } from "@/lib/injuries";
import { easternTime } from "@/lib/kickoff";
import { spotName } from "@/lib/leagues";
import { availabilityBadge } from "@/lib/projections";
import { stadiumPhoto } from "@/lib/stadiumPhotos";
import type { Game, GameSide, InjuredPlayer, ProjectionRow } from "@/lib/types";

/** Players shown for each team: the ones a fantasy manager could be starting. */
const SHOWN = 5;

/** What the panel has of its players, by what the week's projections are up to. */
export type PlayersState =
  | { kind: "loading" }
  | { kind: "failed"; retry: () => void }
  /** The rows are for another week, or for none: they say nothing about this game. */
  | { kind: "none" }
  /**
   * `weekCounted`: the points take in the week, not only his usual games (`ProjectionBoard.signalsAsOf`). `bands`: what
   * they are judged by under this ruleset, null until that is known.
   */
  | { kind: "ready"; rows: readonly ProjectionRow[]; ruleset: string; bands: PointBands | null; weekCounted: boolean; hrefFor: (playerId: number) => string };

/**
 * One game: where it is played, what the line and the forecast say, whose players are in it, and what each team's
 * best should score. Everything the strip and the map say with a figure is here in words.
 */
export function GamePanel({ game, players, hurt, mine }: {
  game: Game;
  players: PlayersState;
  /** This week's injury list; null until it comes, and then nothing is said about who is hurt. */
  hurt: readonly InjuredPlayer[] | null;
  mine: MyPlayers | null;
}) {
  const weather = weatherOf(game);
  const counted = players.kind === "ready" && players.weekCounted;
  const say = weatherSay(game, counted ? players.rows : null);
  return (
    <>
      <StadiumPhoto stadium={game.stadium?.id} height="h-[210px] lap:h-[144px]">
        <h2 className="text-[24px] lap:text-about leading-[1.1] font-[620] tracking-[-0.02em] text-balance [font-stretch:118%]">{gameTitle(game)}</h2>
        <p className="mt-[3px]">
          {game.kickoff === null ? "Time to be decided" : easternTime(game.kickoff)}
          {isOver(game) && `. Final ${game.away.score}–${game.home.score}`}
        </p>
      </StadiumPhoto>
      {game.stadium && !stadiumPhoto(game.stadium.id) && <p className="mt-[7px] lap:mt-[5px] px-5 lap:px-inset text-[12px] leading-[17px] text-mute">{game.stadium.name}</p>}
      <div className="px-5 lap:px-inset">
        <dl className="mt-3 lap:mt-4 grid grid-cols-[1fr_1.2fr_1.3fr] gap-2.5 lap:grid-cols-[max-content_minmax(0,1.1fr)_minmax(0,1.25fr)]">
          <Fact label="Points expected">{game.totalLine === null ? "–" : formatPoints(game.totalLine)}</Fact>
          <Fact label="Line">{favoriteText(game)?.replace("by ", "by\u00a0") ?? "No line yet"}</Fact>
          {weather && (
            <Fact label="Weather" note={weather.detail}>
              {weather.text}
            </Fact>
          )}
        </dl>
        {say && <p className="mt-3.5 text-[16px] leading-[1.45] lap:mt-4 lap:text-body lap:leading-[1.4]">{say}</p>}
        <Yours game={game} mine={mine} />
        <Doubt game={game} hurt={hurt} />
        <div className="grid gap-x-10 md:max-wide:grid-cols-2">
          <Team side={game.away} players={players} />
          <Team side={game.home} players={players} />
        </div>
        {players.kind === "ready" && !players.weekCounted && (
          <p className="mt-4 text-[14px] leading-[19px] text-mute lap:mt-4 lap:text-note lap:leading-[1.4]">{pointsCount(game, false)}</p>
        )}
        {players.kind === "none" && <p className="mt-4 type-small text-mute">Player projections for this week aren’t out yet.</p>}
        {players.kind === "failed" && (
          <div role="alert" className="mt-4">
            <p className="text-soft">The player projections didn’t load.</p>
            <button type="button" onClick={players.retry} className={`mt-3 ${BUTTON_SECONDARY}`}>
              Try again
            </button>
          </div>
        )}
      </div>
      <About title="About Games">
        <p>Points expected are the betting line&rsquo;s, for the game and for each team. Times are Eastern.</p>
        {players.kind === "ready" && (
          <p>
            Projected points under {players.ruleset}. {players.weekCounted && pointsCount(game, true)}
          </p>
        )}
        {players.kind === "ready" && players.bands && (
          <AboutPart>
            <p>
              Boxes are green from {players.bands[1]} points, amber from {players.bands[2]} and red under that. From {players.bands[0]} the green is brighter.
            </p>
          </AboutPart>
        )}
      </About>
    </>
  );
}

function Fact({ label, note, children }: { label: string; note?: string | null; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] leading-[18px] text-mute lap:text-fine">{label}</dt>
      <dd className="text-[17px] leading-[1.25] font-[620] lap:text-group">
        {children}
        {note && <span className="block text-[14px] font-[420] text-soft lap:text-note">{note}</span>}
      </dd>
    </div>
  );
}

const NOTE = "mt-3.5 rounded-control bg-raise px-3.5 py-[11px] leading-[1.4] lap:mt-2.5 lap:px-3 lap:py-2 lap:text-note";

/** The member's own in this game: who starts, then who is on the bench. */
function Yours({ game, mine }: { game: Game; mine: MyPlayers | null }) {
  if (!mine) return null;
  const names = (spots: MyPlayers["bench"]) => mineIn(game, spots).map((spot) => spotName(spot, mine.platform)).join(", ");
  const [starters, bench] = [names(mine.starters), names(mine.bench)];
  if (!starters && !bench) return null;
  return (
    <p className={`${NOTE} font-[560] text-lit`}>
      {starters && `Yours here: ${starters}. `}
      {bench && <span className="font-[420] text-soft">On your bench: {bench}.</span>}
    </p>
  );
}

/** Who might not play, each a way to his odds. Once it is over they aren't a question any more. */
function Doubt({ game, hurt }: { game: Game; hurt: readonly InjuredPlayer[] | null }) {
  const doubt = isOver(game) ? [] : hurtIn(game, hurt ?? []);
  if (doubt.length === 0) return null;
  return (
    <p className={`${NOTE} text-soft`}>
      Hurt here:{" "}
      {doubt.map((p, i) => {
        const odds = oddsOf(p);
        return (
          <span key={p.player.id}>
            {i > 0 && ", "}
            <Link href={`/injuries?player=${p.player.id}`} className={`relative text-text after:absolute after:-inset-x-1 after:-inset-y-3 ${LINK_QUIET}`}>
              {p.player.name}
            </Link>{" "}
            {odds.kind === "chance" ? `${odds.percent}% to play` : odds.kind === "out" ? "out" : "no odds yet"}
          </span>
        );
      })}
      .
    </p>
  );
}

function Team({ side, players }: { side: GameSide; players: PlayersState }) {
  const rows = players.kind === "ready" ? teamPlayers(players.rows, side, SHOWN) : [];
  return (
    <section className="min-w-0">
      <h3 className="mt-4 mb-[7px] text-[14px] font-medium text-mute lap:mt-5 lap:mb-2 lap:text-note">{teamSay(side)}</h3>
      {players.kind === "loading" &&
        Array.from({ length: SHOWN }, (_, i) => (
          <div key={i} className="flex h-11 lap:h-control items-center border-t border-seam">
            <Skeleton className="h-4 w-40 bg-raise" />
          </div>
        ))}
      {players.kind === "ready" && rows.length === 0 && <p className="border-t border-seam py-3 text-soft">Nobody is projected here.</p>}
      {players.kind === "ready" && rows.length > 0 && (
        <ul>
          {rows.map((player) => (
            <Line key={player.playerId} player={player} href={players.hrefFor(player.playerId)} bands={players.bands} over={side.score !== null} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Line({ player: { name, position, row, returning }, href, bands, over }: { player: TeamPlayer; href: string; bands: PointBands | null; over: boolean }) {
  const badge = row && availabilityBadge(row.availability.status, row.outOnSleeper);
  return (
    <li className="relative flex min-h-11 items-center justify-between gap-2.5 border-t border-seam py-[5px] hover:text-lit lap:min-h-control lap:py-px">
      <span className="min-w-0">
        <Link href={href} scroll={false} className="covers-row">
          {name}
        </Link>{" "}
        <PosTag position={position} />{" "}
        {!row && <span className="block text-[14px] leading-[19px] text-soft lap:inline lap:text-fine">No projection yet</span>}
        {badge && <span className="block text-[14px] leading-[19px] text-soft lap:inline lap:text-fine">{badge.note ? `${badge.label}, ${badge.note}` : badge.label}</span>}
        {returning && !over && <span className="block text-[14px] leading-[19px] text-soft lap:inline lap:text-fine">Either quarterback could start</span>}
      </span>
      {/* A game that has begun is no longer a choice, so its figures aren't graded, as on Rankings. */}
      <StatBox tone={row && !row.locked ? pointsTone(row.points, bands) : "none"} className="h-[34px] min-w-[58px] flex-none lap:h-boxlet lap:min-w-[52px] lap:text-figure">
        {row ? (
          <>
            {formatPoints(row.points)}
            <span className="sr-only"> projected points</span>
          </>
        ) : (
          <span aria-hidden>–</span>
        )}
      </StatBox>
    </li>
  );
}
