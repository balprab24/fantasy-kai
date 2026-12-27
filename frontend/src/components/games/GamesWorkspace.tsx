"use client";

import { useState } from "react";
import { StadiumMap } from "@/components/map/StadiumMap";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { gameAt, gamesHead, groupGames, isOver, stadiumLights, type GameSort } from "@/lib/games";
import { profileLabel } from "@/lib/profiles";
import { useGameWeek, useSelectedProfile, useWeekBoard } from "@/lib/queries";
import type { Game } from "@/lib/types";
import { GamePlayers, type PlayersState } from "./GamePlayers";
import { GAME_COLUMNS, GameRow } from "./GameRow";

const SORTS = [
  { value: "kickoff", label: "Kickoff" },
  { value: "points", label: "Points" },
];

/**
 * Games: how many the weather touches, the country with a light for every stadium, and the week game
 * by game with what the line expects of each team. One game is open at a time and it is the one the
 * ring is round, whether it was chosen in the list or on the map.
 *
 * The players under an open game are scored by the member's last ruleset, as on every other page. The
 * page says whether their points count the line and the forecast, instead of leaving it to be assumed:
 * they do once the week's signals have been worked out (`signalsAsOf`).
 */
export function GamesWorkspace() {
  const week = useGameWeek();
  const [sort, setSort] = useState<GameSort>("kickoff");
  // Undefined until the member chooses: the week opens on its next game. Null is "all closed".
  const [chosen, setChosen] = useState<number | null | undefined>(undefined);
  const { profiles, profileId } = useSelectedProfile(null);
  const board = useWeekBoard(profileId, null);

  const data = week.data;
  const games = data?.games ?? [];
  const openId = chosen === undefined ? ((games.find((g) => !isOver(g)) ?? games[0])?.id ?? null) : chosen;
  const openGame = games.find((g) => g.id === openId) ?? null;

  const ruleset = profiles.data?.find((p) => p.id === profileId);
  let players: PlayersState = { kind: "loading" };
  if (profiles.isError || (board.isError && !board.data)) {
    players = { kind: "failed", retry: () => void (profiles.isError ? profiles.refetch() : board.refetch()) };
  } else if (board.data && data && ruleset) {
    players =
      board.data.rowsWeek === data.week && board.data.season === data.season && board.data.rows.length > 0
        ? {
            kind: "ready",
            rows: board.data.rows,
            ruleset: profileLabel(ruleset),
            weekCounted: board.data.signalsAsOf != null,
            hrefFor: (id) => `/players/${id}?season=${data.season}&profileId=${ruleset.id}`,
          }
        : { kind: "none" };
  }

  const lights = stadiumLights(games);
  const head = data ? gamesHead(games) : { title: week.isError ? "The games didn’t load." : "Checking the weather.", rest: null };

  return (
    <div className="overflow-x-clip">
      {/* The country at night, on a light page too: its foot is cut there, where the ground stops being its own. */}
      <div data-theme="dark" className="bg-night in-data-[theme=light]:mb-10 in-data-[theme=light]:overflow-clip in-data-[theme=light]:max-md:mb-0 in-data-[theme=light]:max-md:pb-5">
        <div className="relative page-width md:h-[clamp(500px,37vw,640px)]">
          <div className="pointer-events-none relative z-10 pt-3.5 md:w-[clamp(340px,33vw,600px)] md:pt-13">
            <h1 className="type-title md:max-w-[7.6em]">{head.title}</h1>
            <p className="mt-2.5 max-w-[23em] text-[16px] leading-6 text-soft md:mt-4 md:text-[17px] md:leading-[26px]">
              {head.rest && <span className="max-md:sr-only">{head.rest} </span>}
              {lights.length > 0 && "The brighter a stadium, the more points are expected there."}
            </p>
          </div>
          <div className="relative -mx-5 mt-3.5 mb-1.5 h-[60.5vw] max-h-[420px] overflow-hidden md:absolute md:-top-2 md:right-5 md:m-0 md:h-auto md:max-h-none md:w-[clamp(440px,62vw,1130px)] md:overflow-visible">
            <div className="relative aspect-[2160/1350] w-full">
              <StadiumMap
                lights={lights}
                selected={openGame?.stadium?.id ?? null}
                ring="size-[34px] md:size-[46px]"
                onPick={(stadium) => setChosen(gameAt(games, stadium, openId)?.id ?? null)}
              />
            </div>
          </div>
          {games.length > 0 && (
            <Segmented
              legend="Order the games by"
              options={SORTS}
              value={sort}
              onChange={(v) => setSort(v as GameSort)}
              className="z-10 md:absolute md:bottom-[34px]"
            />
          )}
        </div>
      </div>
      {/* Positioned, so it is over the map, whose corner reaches past its own block. */}
      <div className="relative page-width">
        {data ? (
          <GameList
            games={games}
            sort={sort}
            openId={openId}
            onToggle={(id) => setChosen(id === openId ? null : id)}
            players={players}
          />
        ) : week.isError ? (
          <StatusMessage tone="error" title="This week’s games didn’t load." action={{ label: "Try again", onClick: () => void week.refetch() }}>
            Check your connection, then try again.
          </StatusMessage>
        ) : (
          <GamesSkeleton />
        )}
      </div>
    </div>
  );
}

function GameList({
  games,
  sort,
  openId,
  onToggle,
  players,
}: {
  games: readonly Game[];
  sort: GameSort;
  openId: number | null;
  onToggle: (id: number) => void;
  players: PlayersState;
}) {
  if (games.length === 0) {
    return <StatusMessage tone="info" title="Games return with next season’s schedule." />;
  }
  return (
    <>
      <div aria-hidden className={`mb-8 hidden text-[14px] leading-[18px] text-mute ${GAME_COLUMNS}`}>
        <span />
        <span>Points each team should score</span>
        <span>Total</span>
        <span>Weather</span>
      </div>
      {groupGames(games, sort).map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="mt-[26px] mb-2 type-row text-[19px] md:mt-[22px] md:mb-2.5">{group.title}</h2>
          <ul>
            {group.games.map((game) => (
              <GameRow key={game.id} game={game} open={game.id === openId} onToggle={() => onToggle(game.id)} withDay={sort === "points"}>
                <GamePlayers game={game} players={players} />
              </GameRow>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-6 type-small text-mute">Times are Eastern.</p>
    </>
  );
}

function GamesSkeleton() {
  return (
    <div role="status" aria-label="Loading this week's games" className="pt-6">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex h-[110px] items-center gap-8 border-t border-line md:h-[78px]">
          <Skeleton className="h-4 w-16 max-md:hidden" />
          <div className="flex-1">
            <Skeleton className="h-4 max-w-[420px]" />
            <Skeleton className="mt-2 h-4 max-w-[360px]" />
          </div>
        </div>
      ))}
    </div>
  );
}
