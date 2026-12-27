import Link from "next/link";
import { Skeleton } from "@/components/ui/StatusMessage";
import { BUTTON_SECONDARY } from "@/components/ui/buttons";
import { formatPoints } from "@/lib/board";
import { pointsCount, teamPlayers, wholePoints } from "@/lib/games";
import { availabilityBadge } from "@/lib/projections";
import { teamNickname } from "@/lib/teams";
import type { Game, GameSide, ProjectionRow } from "@/lib/types";

/** Players shown for each team: the ones a fantasy manager could be starting. */
const SHOWN = 5;

/** What the open game shows, by what the week's projections are up to. */
export type PlayersState =
  | { kind: "loading" }
  | { kind: "failed"; retry: () => void }
  /** The rows are for another week, or for none: they say nothing about this game. */
  | { kind: "none" }
  /** `weekCounted`: the points take in the week, not only his usual games (`ProjectionBoard.signalsAsOf`). */
  | { kind: "ready"; rows: readonly ProjectionRow[]; ruleset: string; weekCounted: boolean; hrefFor: (playerId: number) => string };

/** Under an open game: who is projected to score in it, a column for each team, its quarterback always among them. */
export function GamePlayers({ game, players }: { game: Game; players: PlayersState }) {
  return (
    <div className="pt-2 pb-[26px] md:pt-3.5 md:pb-7">
      <div className="grid gap-x-14 gap-y-[26px] md:grid-cols-2">
        <Team side={game.away} players={players} />
        <Team side={game.home} players={players} />
      </div>
      {players.kind === "ready" && (
        <p className="mt-5 max-w-[60em] type-small text-mute">
          Projected points under {players.ruleset}. {pointsCount(game, players.weekCounted)}
        </p>
      )}
      {players.kind === "none" && <p className="mt-4 type-small text-mute">Player projections for this week aren&rsquo;t out yet.</p>}
      {players.kind === "failed" && (
        <div role="alert" className="mt-4">
          <p className="text-soft">The player projections didn&rsquo;t load.</p>
          <button type="button" onClick={players.retry} className={`mt-3 ${BUTTON_SECONDARY}`}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

function Team({ side, players }: { side: GameSide; players: PlayersState }) {
  const points = wholePoints(side);
  const rows = players.kind === "ready" ? teamPlayers(players.rows, side, SHOWN) : [];
  return (
    <section className="min-w-0">
      <div className="flex items-baseline justify-between gap-4 pb-2.5">
        <h3 className="type-row text-[18px]">{teamNickname(side.team)}</h3>
        <p className="text-[15px] text-soft">{points === null ? "No line yet" : `${points} points expected`}</p>
      </div>
      {players.kind === "loading" &&
        Array.from({ length: SHOWN }, (_, i) => (
          <div key={i} className="flex h-[47px] items-center border-t border-seam">
            <Skeleton className="h-4 w-40 bg-raise" />
          </div>
        ))}
      {players.kind === "ready" && rows.length === 0 && (
        <p className="border-t border-seam py-3 text-soft">Nobody is projected here.</p>
      )}
      {rows.length > 0 && (
        <ul>
          {rows.map(({ playerId, name, position, row, returning }) => {
            const badge = row && availabilityBadge(row.availability.status, row.outOnSleeper);
            return (
              <li key={playerId} className="relative grid min-h-[47px] grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-t border-seam py-2 hover:text-lit">
                <span className="min-w-0">
                  <Link href={players.kind === "ready" ? players.hrefFor(playerId) : "#"} scroll={false} className="covers-row text-[16px] leading-[21px] font-[540]">
                    {name}
                  </Link>{" "}
                  <span className="ml-0.5 text-[14px] text-mute">{position}</span>
                  {!row && <span className="block text-[14px] leading-[19px] text-soft">No projection yet</span>}
                  {badge && <span className="block text-[14px] leading-[19px] text-soft">{badge.note ? `${badge.label}, ${badge.note}` : badge.label}</span>}
                  {returning && side.score === null && (
                    <span className="block text-[14px] leading-[19px] text-soft">Either quarterback could start</span>
                  )}
                </span>
                <span className="text-right text-[17px] font-[580]">
                  {row ? (
                    <>
                      {formatPoints(row.points)}
                      <span className="sr-only"> projected points</span>
                    </>
                  ) : (
                    <span aria-hidden className="font-[420] text-mute">
                      –
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
