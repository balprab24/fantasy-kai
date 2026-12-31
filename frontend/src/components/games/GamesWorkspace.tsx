"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ListSources } from "@/components/Attribution";
import { StadiumMap } from "@/components/map/StadiumMap";
import { AboutButton } from "@/components/ui/About";
import { BUTTON_SECONDARY, LINK_QUIET } from "@/components/ui/buttons";
import { PageBar } from "@/components/ui/PageBar";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { PANEL } from "@/components/ui/SidePanel";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { gameMark, layerSay, mapLights, myPlayers, type Layer } from "@/lib/gameLayers";
import { gameAt, gameTitle, groupGames, isOver, teamSay, type GameSort } from "@/lib/games";
import { profileLabel } from "@/lib/profiles";
import { useGameWeek, useInjuryWeek, usePointBands, useSelectedProfile, useWeekBoard } from "@/lib/queries";
import type { Game } from "@/lib/types";
import { useMyLeague } from "@/lib/useMyLeague";
import { GamePanel, type PlayersState } from "./GamePanel";
import { GameStrip } from "./GameStrip";

const LAYER_OPTIONS: { value: Layer; label: string }[] = [
  { value: "points", label: "Points" },
  { value: "weather", label: "Weather" },
  { value: "hurt", label: "Hurt" },
  { value: "stars", label: "Stars" },
  { value: "mine", label: "My team" },
];
const SORTS = [
  { value: "kickoff", label: "By kickoff" },
  { value: "points", label: "By points" },
];
/** The whole week, among the days. */
const ALL = "";

/** How long "Play the week" stays on a day. */
const DAY_MS = 1500;

/** Beside the panel the page is one screen; under that width it is a column that scrolls. */
const FRAME = "app-width flex flex-col pb-4 wide:h-[calc(100dvh-57px)] wide:min-h-[600px] lap:pb-3 lap:wide:h-[calc(100dvh-var(--spacing-top)-1px)] lap:wide:min-h-[500px]";
const COLUMNS = "min-h-0 flex-1 wide:grid wide:grid-cols-[minmax(0,1fr)_380px] wide:gap-[18px] full:grid-cols-[minmax(0,1fr)_420px] lap:wide:gap-gap lap:wide:grid-cols-[minmax(0,1fr)_var(--spacing-panel-small)] lap:full:grid-cols-[minmax(0,1fr)_var(--spacing-panel-game)]";

/**
 * Games: the week on a map of the country, lit by whatever is asked of it, every game in a strip under it, and a panel
 * about the open one. One game is always open: the next to be played, until another is chosen in the strip, on the map
 * or by "Play the week", which goes through the days one by one when it is pressed.
 *
 * The players are scored by the member's last ruleset, as on every other page. The panel says whether their points
 * count the line and the forecast, instead of leaving it to be assumed: they do once the week's signals have been
 * worked out (`signalsAsOf`). Who is hurt and whose team is whose are extras: the page is whole without them.
 */
export function GamesWorkspace() {
  const week = useGameWeek();
  const data = week.data;
  const games = useMemo(() => data?.games ?? [], [data]);
  const days = useMemo(() => groupGames(games, "kickoff").map((g) => g.title), [games]);

  const [layer, setLayer] = useState<Layer>("points");
  const [sort, setSort] = useState<GameSort>("kickoff");
  const [day, setDay] = useState<string>(ALL);
  const [chosen, setChosen] = useState<number | null>(null);
  const [leagueId, setLeagueId] = useState<number | null>(null);
  // Which day the week being played is on; null when it isn't being played.
  const [playing, setPlaying] = useState<number | null>(null);

  const { profiles, profileId } = useSelectedProfile(null);
  const board = useWeekBoard(profileId, null);
  const bands = usePointBands(profileId);
  const injuries = useInjuryWeek(profileId, profiles.data !== undefined || profiles.isError);
  const my = useMyLeague(data?.season ?? null, leagueId);

  const open = games.find((g) => g.id === chosen) ?? games.find((g) => !isOver(g)) ?? games[0] ?? null;
  const onDay = (which: string) => (which === ALL ? games : (groupGames(games, "kickoff").find((g) => g.title === which)?.games ?? []));
  const shown = groupGames(onDay(day), sort).flatMap((g) => g.games);

  const show = (which: string) => {
    setDay(which);
    const here = onDay(which);
    if (open && !here.includes(open) && here.length > 0) setChosen(here[0].id);
  };
  const stop = () => setPlaying(null);
  const choose = (game: Game | null) => {
    stop();
    if (game) setChosen(game.id);
  };
  useEffect(() => {
    if (playing === null) return;
    const timer = setTimeout(() => {
      const next = playing + 1;
      setPlaying(next < days.length ? next : null);
      show(days[next] ?? ALL);
    }, DAY_MS);
    return () => clearTimeout(timer);
  });

  const ruleset = profiles.data?.find((p) => p.id === profileId);
  const scoring = ruleset ? profileLabel(ruleset) : null;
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
            bands,
            weekCounted: board.data.signalsAsOf != null,
            hrefFor: (id) => `/players/${id}?season=${data.season}&profileId=${ruleset.id}`,
          }
        : { kind: "none" };
  }
  // Another week's odds say nothing about this one's games.
  const hurt = injuries.data && data && injuries.data.season === data.season && injuries.data.week === data.week && injuries.data.updatedAt !== null ? injuries.data.players : null;
  const mine = myPlayers(my.league);
  const people = { rows: players.kind === "ready" ? players.rows : null, hurt, mine };

  /** What the lights mean, or why they are out. */
  function say(): ReactNode {
    const again = (what: string, retry: () => void) => (
      <>
        {what}{" "}
        <button type="button" onClick={retry} className={`relative cursor-pointer text-text after:absolute after:-inset-x-2 after:-inset-y-3 ${LINK_QUIET}`}>
          Try again
        </button>
      </>
    );
    if (layer === "hurt" && !hurt) {
      if (injuries.isError) return again("The injuries didn’t load.", () => void injuries.refetch());
      return injuries.data ? "No injury report has come in for this week yet." : "Reading the injury reports.";
    }
    if (layer === "stars") {
      if (players.kind === "failed") return again("The player projections didn’t load.", players.retry);
      if (players.kind === "none") return "Player projections for this week aren’t out yet.";
      if (players.kind === "loading") return "Adding up the projections.";
    }
    if (layer === "mine" && !mine) {
      if (my.failed) return again("Your league didn’t load.", my.retry);
      if (my.unavailable) return "League import is coming to your account shortly.";
      if (my.pending) return "Looking up your team.";
      return (
        <>
          {my.current ? `We can’t tell which team is yours in ${my.current.name}. See it on ` : "Connect your league and this lights up where your starters play. It’s on "}
          <Link href={my.current ? `/teams/${my.current.id}` : "/teams"} className={`relative text-text after:absolute after:-inset-x-2 after:-inset-y-3 ${LINK_QUIET}`}>
            My Teams
          </Link>
          .
        </>
      );
    }
    return layerSay(layer, games, scoring);
  }

  const title = open ? gameTitle(open) : "";
  return (
    <div className={FRAME}>
      <PageBar title="Games">
        {games.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => {
                if (playing !== null) return stop();
                setPlaying(0);
                show(days[0]);
              }}
              className={`${BUTTON_SECONDARY} max-md:-order-2 md:h-10 touch:h-11 lap:h-control`}
            >
              {playing === null ? "Play the week" : "Stop"}
            </button>
            <Segmented
              legend="Day"
              options={[{ value: ALL, label: "All week" }, ...days.map((d) => ({ value: d, label: d.startsWith("Day") ? "TBD" : d.slice(0, 3), title: d }))]}
              value={day}
              onChange={(d) => {
                stop();
                show(d);
              }}
            />
            <Segmented legend="What the lights show" options={LAYER_OPTIONS} value={layer} onChange={(l) => setLayer(l as Layer)} />
            {/* A phone has room for it beside the first button only. */}
            <AboutButton className="max-md:-order-1" />
          </>
        )}
      </PageBar>
      {data && games.length === 0 ? (
        <StatusMessage tone="info" title="Games return with next season’s schedule." />
      ) : !data && week.isError ? (
        <StatusMessage tone="error" title="This week’s games didn’t load." action={{ label: "Try again", onClick: () => void week.refetch() }}>
          Check your connection, then try again.
        </StatusMessage>
      ) : (
        // Marked while it loads too, or the page would scroll until the panel and its link are in.
        <div data-sources={open ? undefined : "wide"} className={COLUMNS}>
          {/* The country at night, on a light page too: there it has corners of its own. */}
          <div data-theme="dark" className="flex min-h-0 min-w-0 flex-col gap-3 lap:gap-4 bg-night text-text in-data-[theme=light]:rounded-list in-data-[theme=light]:p-3">
            {/* As big as fits. Centered by the grid: moved by a transform, its edge could land between two pixels and show. */}
            <div className="grid place-items-center [container-type:size] max-wide:aspect-[1.6] max-wide:max-h-[560px] wide:min-h-0 wide:flex-1">
              <div className="relative aspect-[2160/1350] w-[min(100cqw,160cqh)] cursor-pointer">
                <StadiumMap
                  lights={mapLights(games, layer, people, (g) => day === ALL || shown.includes(g))}
                  selected={open?.stadium?.id ?? null}
                  ring="size-8 md:size-11"
                  onPick={(stadium) => choose(gameAt(shown, stadium, open?.id ?? null))}
                />
              </div>
            </div>
            {open ? (
              <>
                <div className="flex flex-none flex-wrap items-center justify-between gap-x-6 gap-y-2.5 lap:gap-x-4 lap:gap-y-1.5">
                  <p className="min-w-0 flex-1 basis-[22em] text-[15px] leading-5 text-soft lap:text-note lap:leading-[1.4]">{say()}</p>
                  {layer === "mine" && my.choices.length > 1 && (
                    <Select label="League" value={my.current?.id} onChange={(e) => setLeagueId(Number(e.target.value))} className="max-w-60">
                      {my.choices.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </Select>
                  )}
                  <Segmented legend="Order the games" fill={false} options={SORTS} value={sort} onChange={(v) => setSort(v as GameSort)} />
                </div>
                <GameStrip games={shown} openId={open.id} markOf={(g) => gameMark(g, layer, people)} onOpen={(id) => choose(games.find((g) => g.id === id) ?? null)} />
                {/* On a laptop this wide it is under the map, so the panel is only as long as the game. */}
                <div className="hidden lap:full:block">
                  <ListSources from="wide" />
                </div>
              </>
            ) : (
              <div role="status" aria-label="Loading this week's games" className="flex h-[134px] lap:h-[108px] flex-none items-end gap-2 overflow-hidden">
                {Array.from({ length: 14 }, (_, i) => (
                  <Skeleton key={i} className="h-[77px] lap:h-[66px] w-[92px] flex-none rounded-[10px]" />
                ))}
              </div>
            )}
          </div>
          {open ? (
            <>
              <aside key={open.id} aria-label={`About ${title}`} className={`${PANEL} max-wide:mt-3.5`}>
                <GamePanel game={open} players={players} hurt={hurt} mine={mine} />
                <div className="px-5 lap:px-inset lap:full:hidden">
                  <ListSources from="wide" />
                </div>
              </aside>
              {/* The panel is off to the side of what was pressed: say in a few words that it changed. */}
              <p aria-live="polite" className="sr-only">
                {title}. {teamSay(open.away)}, {teamSay(open.home)}.
              </p>
            </>
          ) : (
            <Skeleton className="rounded-list max-wide:mt-3.5 max-wide:h-[420px]" />
          )}
        </div>
      )}
    </div>
  );
}
