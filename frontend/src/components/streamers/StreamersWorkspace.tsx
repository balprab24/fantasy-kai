"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { ApiError } from "@/lib/api";
import { leaguesOf } from "@/lib/injuries";
import { leagueListUnavailable, syncedAgo } from "@/lib/leagues";
import { useGameWeek, useInjuryWeek, useLeagues, useStreamers } from "@/lib/queries";
import { currentSeason } from "@/lib/season";
import {
  answersFor, firstRows, listed, parseStreamersParams, pickKey, pickName, scoringNote, streamersHeadline, streamersSearch,
  unmatchedNote, weekFor, type Pick, type Show, type StreamersState,
} from "@/lib/streamers";
import type { Game, InjuredPlayer, LeagueSummary, StreamerWeek } from "@/lib/types";
import { BUTTON_SECONDARY, LINK_QUIET } from "../ui/buttons";
import { PageHead } from "../ui/PageHead";
import { SECTION_HEADING } from "../ui/Section";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";
import { Skeleton, StatusMessage } from "../ui/StatusMessage";
import { PickReasons } from "./PickReasons";
import { DEFENSE_COLUMNS, PickRow } from "./PickRow";

const SHOWS = [
  { value: "free", label: "Free in my league" },
  { value: "everyone", label: "Everyone" },
];
/** The headline until there is an answer. */
const ASKING = "Who should you pick up?";

/**
 * Kickers and defenses: who to add this week, and the reasons behind each one's points
 * (docs/kai/design/source/Streamers.html). The filter and the league live in the URL.
 *
 * Against drafted defenses it gives both results, 2018 to 2025 and 2026, and never one alone. They are those
 * of `streamers-v1`, which picked from the defenses nobody drafted (docs/perf/streamers.md).
 */
export function StreamersWorkspace() {
  const params = useSearchParams();
  const pathname = usePathname();
  const state = parseStreamersParams(new URLSearchParams(params.toString()));
  const write = (change: Partial<StreamersState>) => {
    const now = parseStreamersParams(new URLSearchParams(window.location.search));
    const search = streamersSearch({ ...now, ...change });
    if (search !== window.location.search) window.history.replaceState(null, "", pathname + search);
  };

  const leagues = useLeagues(true);
  const { mine: choices, current } = leaguesOf(leagues.data ?? [], currentSeason(), state.league);
  // A list of leagues that failed takes away who is free, not the projections.
  const week = useStreamers(current?.id ?? null, !leagues.isPending);
  const data = week.data;
  const listFailed = leagues.isError && !leagues.data && !leagueListUnavailable(leagues.error instanceof ApiError ? leagues.error.status : undefined);

  if (week.isError && !data) {
    return (
      <div className="page-width">
        <PageHead title={ASKING} />
        <div className="mt-6 md:mt-11 lap:mt-4">
          <StatusMessage tone="error" title="The kickers and defenses didn’t load." action={{ label: "Try again", onClick: () => void week.refetch() }}>
            Check your connection, then try again.
          </StatusMessage>
        </div>
      </div>
    );
  }
  if (!data) return <StreamersFallback />;

  if (data.week === null || (data.defenses.length === 0 && data.kickers.length === 0)) {
    return (
      <div className="page-width">
        <PageHead title={data.week === null ? "See you next season." : "No picks yet."} />
        <div className="mt-6 md:mt-11 lap:mt-4">
          <StatusMessage
            tone="info"
            title={data.week === null ? "Kickers and defenses return with next season’s schedule." : `Nothing is projected for Week ${data.week} yet.`}
          >
            {data.week !== null && "Points come out each morning of the regular season. We don’t project the playoffs."}
          </StatusMessage>
        </div>
      </div>
    );
  }

  return (
    <Week
      data={data}
      week={data.week}
      now={week.dataUpdatedAt}
      league={current}
      choices={choices}
      show={current ? state.show : "everyone"}
      write={write}
      leaguesFailed={listFailed ? () => void leagues.refetch() : null}
      canImport={!leagues.isError}
    />
  );
}

function Week({ data, week, now, league, choices, show, write, leaguesFailed, canImport }: {
  data: StreamerWeek;
  week: number;
  /** When the answer came in: a game has started or not as of then. */
  now: number;
  league: LeagueSummary | null;
  choices: readonly LeagueSummary[];
  show: Show;
  write: (change: Partial<StreamersState>) => void;
  /** Asks for the leagues again; null when they came. */
  leaguesFailed: (() => void) | null;
  canImport: boolean;
}) {
  // Both only add to a row, so the page doesn't wait for them and does without them.
  const games = useGameWeek().data;
  const injuries = useInjuryWeek(null, true).data;
  const hurt = injuries?.season === data.season && injuries.week === week ? injuries.players : [];
  const gameOf = (pick: Pick) =>
    games?.season === data.season && games.week === week
      ? games.games.find((g) => g.home.team === pick.team || g.away.team === pick.team)
      : undefined;

  const answers = answersFor(data, league?.myTeamName ?? null, now);
  // Something to explain even once every game has begun.
  const defense = answers.defense.pick ?? data.defenses[0];
  const kicker = answers.kicker.pick ?? data.kickers[0];
  const lists = { show, inLeague: league !== null, now, hurt, gameOf };
  const unmatched = data.league && unmatchedNote(data.league.unmatched);

  return (
    <div className="page-width">
      <PageHead
        title={<span className="block max-w-[12em] lap:max-w-none">{streamersHeadline(answers)}</span>}
        aside={league && <Segmented legend="Show" options={SHOWS} value={show} onChange={(value) => write({ show: value as Show })} />}
      >
        {weekFor(week, league)} Press a name to see why.
        {!league && !leaguesFailed && canImport && (
          <>
            {" "}Connect your league on{" "}
            <Link href="/teams" className={`text-text ${LINK_QUIET}`}>
              My Teams
            </Link>{" "}
            to see who is free in it.
          </>
        )}
      </PageHead>
      {choices.length > 1 && (
        <Select label="League" value={league?.id} onChange={(e) => write({ league: Number(e.target.value) })} className="mt-5 max-w-60 lap:mt-2.5">
          {choices.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
      )}
      {leaguesFailed && (
        <div className="mt-6 lap:mt-3">
          <StatusMessage tone="error" title="Your leagues didn’t load." action={{ label: "Try again", onClick: leaguesFailed }}>
            Everyone is listed, without who is free.
          </StatusMessage>
        </div>
      )}

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-y-10 md:mt-11 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:gap-x-[clamp(48px,5vw,72px)] lap:mt-4 lap:gap-y-6 lap:wide:grid-cols-2 lap:wide:gap-x-8">
        <PickList title="Defenses" picks={data.defenses} {...lists}>
          <p className="mt-1 mb-3 text-[14.5px] leading-[21px] text-mute md:hidden">What each opponent should score, and gives up a game</p>
          <div aria-hidden className={`-mt-1.5 pt-2.5 pb-[9px] text-right text-[14px] leading-[17px] text-mute lap:mt-0 lap:pt-0 lap:pb-1 lap:text-fine lap:leading-[14px] max-md:hidden ${DEFENSE_COLUMNS}`}>
            <span className="col-start-2">Opp. points</span>
            <span>Sacks allowed</span>
            <span>Picks thrown</span>
          </div>
        </PickList>
        <PickList title="Kickers" picks={data.kickers} {...lists}>
          <div className="h-3 xl:h-[47px] lap:h-0 lap:wide:h-8" />
        </PickList>
      </div>

      <p className="mt-8 lap:mt-4 max-w-[66em] type-small text-mute">
        {scoringNote(data.league, league?.name ?? null)} Times are Eastern.
        {league && ` Rosters synced ${syncedAgo(league.syncedAt, new Date(now))}.`}
        {unmatched && ` ${unmatched}`}
      </p>

      {defense && (
        <section aria-labelledby="opponent" className="mt-[72px] grid grid-cols-[minmax(0,1fr)] items-center gap-x-[72px] gap-y-6 md:mt-[110px] lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lap:mt-8 lap:gap-x-10 lap:gap-y-3">
          <div>
            <h2 id="opponent" className="type-section">Pick the opponent, not the defense.</h2>
            <p className="mt-4 max-w-[30em] text-[17px] leading-[26px] text-soft md:text-[18px] md:leading-7 lap:mt-2 lap:max-w-[44em] lap:text-body lap:leading-[1.45]">
              What a defense has scored so far barely tells you what it will score next. Who it plays tells you more.
            </p>
            <p className="mt-4 max-w-[30em] text-[17px] leading-[26px] text-soft md:text-[18px] md:leading-7 lap:mt-2 lap:max-w-[44em] lap:text-body lap:leading-[1.45]">
              From 2018 to 2025, an earlier version’s top undrafted pick beat the average drafted defense by 1.9 points a week.
              In 2026, through Week 15, it trailed by 1.5. Next season is the real test, against the betting line alone.
            </p>
          </div>
          <PickReasons pick={defense} game={gameOf(defense)} hurt={hurt} now={now} total={`${pickName(defense)} defense this week`} lead />
        </section>
      )}

      {kicker && (
        <section aria-labelledby="coin-flip" className="mt-[72px] grid grid-cols-[minmax(0,1fr)] items-center gap-x-[72px] gap-y-6 md:mt-[120px] lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lap:mt-8 lap:gap-x-10 lap:gap-y-3">
          <div className="lg:order-2">
            <h2 id="coin-flip" className="type-section">Kickers are close to a coin flip.</h2>
            <p className="mt-4 max-w-[30em] text-[17px] leading-[26px] text-soft md:text-[18px] md:leading-7 lap:mt-2 lap:max-w-[44em] lap:text-body lap:leading-[1.45]">
              In 2026 our order told you little more than a kicker’s recent points did. Take one who plays indoors for a team
              that scores, and never spend a real move on it.
            </p>
          </div>
          <PickReasons pick={kicker} game={gameOf(kicker)} hurt={hurt} now={now} total={`${pickName(kicker)} this week`} lead />
        </section>
      )}

      <p className="mt-12 lap:mt-6 max-w-[66em] type-small text-mute">
        “Good to know” covers what we tested on 2018 to 2025 and left out of the points, because it didn’t make them more accurate in
        enough seasons. For a defense, that is a backup quarterback on the other team. For a kicker, it is how often his team goes
        for it on fourth down, his accuracy, rain, cold and thin air. Field goal range is the other team’s 37-yard line or closer.
        Accuracy is over his last 100 games, and normal is what kickers make from there.
      </p>
    </div>
  );
}

/** One list: its first ten, and the rest when asked. */
function PickList<T extends Pick>({ title, picks, show, inLeague, now, hurt, gameOf, children }: {
  title: string;
  picks: readonly T[];
  show: Show;
  inLeague: boolean;
  now: number;
  hurt: readonly InjuredPlayer[];
  gameOf: (pick: Pick) => Game | undefined;
  /** Between the heading and the rows. */
  children: React.ReactNode;
}) {
  const id = useId();
  const [all, setAll] = useState(false);
  const list = listed(picks as readonly Pick[], show, now);
  const rows = all ? list : firstRows(list);
  const max = Math.max(...picks.map((p) => p.points), 0);
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className={SECTION_HEADING}>
        {title}
      </h2>
      {children}
      {rows.length === 0 ? (
        <StatusMessage tone="info" title={`No ${title.toLowerCase()} to add.`}>
          {show === "free" ? "Everyone left this week is taken, or has kicked off." : "None are projected this week."}
        </StatusMessage>
      ) : (
        <ul>
          {rows.map((pick) => (
            <PickRow key={pickKey(pick)} pick={pick} game={gameOf(pick)} hurt={hurt} inLeague={inLeague} max={max} now={now} />
          ))}
        </ul>
      )}
      {list.length > firstRows(list).length && (
        <div className="border-t border-line pt-4 lap:pt-2.5">
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`${BUTTON_SECONDARY} max-md:w-full`}>
            {all ? "Show fewer" : `Show all ${list.length}`}
          </button>
        </div>
      )}
    </section>
  );
}

/** What the route shows before the browser reads the URL, and while the answer is on its way. */
export function StreamersFallback() {
  return (
    <div className="page-width">
      <PageHead title={ASKING}>Points, and the reasons behind them.</PageHead>
      <div
        role="status"
        aria-label="Loading this week's kickers and defenses"
        className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-y-10 md:mt-11 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:gap-x-[clamp(48px,5vw,72px)] lap:mt-4 lap:gap-y-6 lap:wide:grid-cols-2 lap:wide:gap-x-8"
      >
        {["w-28", "w-24"].map((width) => (
          <div key={width}>
            <Skeleton className={`mb-12 h-6 lap:mb-7 lap:h-5 ${width}`} />
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="flex h-16 lap:h-row items-center gap-5 border-t border-line">
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="mt-2 h-3 w-40 max-w-full lap:hidden" />
                </div>
                <Skeleton className="h-[9px] w-1/4" />
                <Skeleton className="h-5 w-10" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
