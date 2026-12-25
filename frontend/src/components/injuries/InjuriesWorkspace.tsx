"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { LINK_QUIET } from "@/components/ui/buttons";
import { PageHead } from "@/components/ui/PageHead";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { ApiError } from "@/lib/api";
import {
  backupsToAdd, groupByDay, injuriesSearch, isOut, leaguesOf, matchupOf, oddsLabel, oddsOf, openPlayer, outWords,
  parseInjuriesParams, splitOut, updatedWords, type InjuriesState, type Matchup, type Show,
} from "@/lib/injuries";
import { ALL_CASES, MIN_USUAL } from "@/lib/injuryRates";
import { leagueListUnavailable, syncedAgo } from "@/lib/leagues";
import { profileLabel } from "@/lib/profiles";
import {
  useInjuryWeek, useLeague, useLeagues, usePlayerProjection, useProfiles, useSelectedProfile, useWeekBoard,
} from "@/lib/queries";
import { teamNickname } from "@/lib/teams";
import type { InjuredPlayer, InjuryWeek } from "@/lib/types";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { settleNextMen } from "@/lib/weekChanges";
import { rememberedProfile } from "@/lib/weekProfile";
import { InjuryDetail, type HisWeek } from "./InjuryDetail";
import { INJURY_COLUMNS, InjuryRow } from "./InjuryRow";

const words = (long: string, short: string) => (
  <>
    <span className="max-md:hidden">{long}</span>
    <span className="md:hidden">{short}</span>
  </>
);
const SHOWS = [
  { value: "everyone", label: "Everyone" },
  { value: "matchup", label: words("My matchup", "Matchup") },
  { value: "backups", label: words("Backups to add", "Backups") },
];

/** Who the API lists (`InjuryCallJob`), so an empty list never says more than it knows. */
const WHO = `This lists hurt players who usually score ${MIN_USUAL} or more points in Half PPR, and anyone else on at least half of Sleeper’s teams.`;

/** Where the open player's detail stands beside the list (Tailwind's `xl`). Under it, below his row. */
const BESIDE = "(width >= 80rem)";

/**
 * Injuries: who is hurt, the odds each one plays, and who gets his work (docs/kai/prompts.md, prompt
 * 6). The filter, the open player and the league live in the URL, so a refresh or a shared link
 * opens on the same view. Nothing on this page opens the player overlay, so the address is written
 * with `history.replaceState`; it is written only when it changes (docs/development.md).
 */
export function InjuriesWorkspace() {
  const params = useSearchParams();
  const pathname = usePathname();
  const state = parseInjuriesParams(new URLSearchParams(params.toString()));
  const write = (change: Partial<InjuriesState>) => {
    // Onto the address itself: what this render read off it can be one press behind.
    const now = parseInjuriesParams(new URLSearchParams(window.location.search));
    const search = injuriesSearch({ ...now, ...change });
    if (search !== window.location.search) window.history.replaceState(null, "", pathname + search);
  };

  // Points by the ruleset /week was last set to, so the two pages agree.
  const [stored] = useState(() => (typeof window === "undefined" ? null : rememberedProfile()));
  const own = useProfiles().data?.find((p) => !p.preset)?.id ?? null;
  const { profiles, profileId } = useSelectedProfile(stored ?? own);
  const week = useInjuryWeek(profileId, profiles.data !== undefined || profiles.isError);
  const data = week.data;
  const ruleset = profiles.data?.find((p) => p.id === profileId);

  return (
    <div className="page-width">
      <PageHead
        title="Who’s playing?"
        aside={
          <Segmented legend="Show" options={SHOWS} value={state.show} onChange={(show) => write({ show: show as Show })} />
        }
      >
        {data?.updatedAt && `${updatedWords(data.updatedAt)}. `}
        Odds come from {ALL_CASES.toLocaleString("en-US")} cases since 2015.
      </PageHead>
      {data ? (
        <Week
          data={data}
          state={state}
          write={write}
          profileId={profileId}
          scoring={ruleset ? profileLabel(ruleset) : "Half PPR"}
        />
      ) : week.isError ? (
        <div className="mt-6 md:mt-[34px]">
          <StatusMessage tone="error" title="The injuries didn’t load." action={{ label: "Try again", onClick: () => void week.refetch() }}>
            Check your connection, then try again.
          </StatusMessage>
        </div>
      ) : (
        <InjuriesSkeleton />
      )}
    </div>
  );
}

/** The loaded week under the chosen filter: whom to list, or why there is nobody. */
function Week({ data, state, write, profileId, scoring }: {
  data: InjuryWeek;
  state: InjuriesState;
  write: (change: Partial<InjuriesState>) => void;
  profileId: number | null;
  scoring: string;
}) {
  const mine = state.show !== "everyone";
  const leagues = useLeagues(mine);
  const { mine: choices, current } = leaguesOf(leagues.data ?? [], data.season, state.league);
  const league = useLeague(mine ? (current?.id ?? null) : null);
  // A backup whose starter is out already has a number for the week, and it is the board's.
  const board = useWeekBoard(state.show === "backups" ? profileId : null, null);

  if (data.week === null) return <Notice title="Injuries return with next season’s schedule." />;
  if (data.updatedAt === null) {
    return (
      <Notice title="No odds yet this week.">
        They are worked out after each injury report we read. The first of the week usually comes on Wednesday.
      </Notice>
    );
  }

  let list = data.players;
  const picker = choices.length > 1 && (
    <Select label="League" value={current?.id} onChange={(e) => write({ league: Number(e.target.value) })} className="max-w-60">
      {choices.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </Select>
  );
  let note: React.ReactNode = null;
  let empty = "Nobody is hurt this week.";
  let matchup: Matchup | null = null;

  if (mine) {
    // The page's own data is here; the league behind the filter may still be coming, or may not come.
    if (leagues.isPending || (current && league.isPending)) return <InjuriesSkeleton />;
    const unavailable = leagueListUnavailable(leagues.error instanceof ApiError ? leagues.error.status : undefined);
    const failed = (leagues.isError && !unavailable) || league.isError;
    const retry = () => void (leagues.isError ? leagues.refetch() : league.refetch());

    if (state.show === "matchup") {
      if (failed) {
        return (
          <Notice error title="Your league didn’t load." action={{ label: "Try again", onClick: retry }} above={picker}>
            The injuries are here under Everyone.
          </Notice>
        );
      }
      if (unavailable) return <Notice title="League import is coming to your account shortly." />;
      if (!current || !league.data) {
        return (
          <Notice title="Which players are yours?">
            Connect your league on{" "}
            <Link href="/teams" className={`text-text ${LINK_QUIET}`}>
              My Teams
            </Link>{" "}
            and this shows only your roster and the one you are up against.
          </Notice>
        );
      }
      const against = matchupOf(league.data, data.week);
      if (against.team === null) {
        return (
          <Notice title={`We can’t tell which team is yours in ${current.name}.`} above={picker}>
            <Link href={`/teams/${current.id}`} className={`text-text ${LINK_QUIET}`}>
              Open the league
            </Link>{" "}
            to see what came in with it.
          </Notice>
        );
      }
      matchup = against;
      list = list.filter((p) => against.sideOf(p.player.id) !== null);
      note = `${against.team} ${against.opponent ? `against ${against.opponent}` : `has no opponent in Week ${data.week}`}. Rosters synced ${syncedAgo(league.data.syncedAt)}.`;
      empty = against.opponent
        ? "Nobody is hurt on either team."
        : "Nobody is hurt on your team.";
    } else {
      if (board.isLoading) return <InjuriesSkeleton />;
      const rows = board.data?.season === data.season && board.data.rowsWeek === data.week ? board.data.rows : null;
      list = backupsToAdd(rows ? settleNextMen(list, rows) : list, league.data ?? null);
      note = league.data
        ? `Nobody in ${league.data.name} has these backups, and each scores more if the starter sits. Rosters synced ${syncedAgo(league.data.syncedAt)}.`
        : `Backups on fewer than half of Sleeper’s teams who score more if the starter sits.${failed ? " Your own league didn’t load." : unavailable ? "" : " Connect your league to see who is free in it."}`;
      empty = "No backup to add this week.";
    }
  }

  const { listed, out } = state.show === "backups" ? { listed: list, out: [] } : splitOut(list);
  return (
    <>
      {note && (
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 md:mt-6">
          <p className="max-w-[60em] text-[15.5px] leading-[22px] text-soft">{note}</p>
          {picker}
        </div>
      )}
      <Players
        players={listed}
        empty={listed.length === 0 && out.length > 0 ? "Nobody else is in doubt." : empty}
        chosen={state.player}
        sideOf={matchup?.sideOf ?? null}
        backups={state.show === "backups"}
        week={data.week}
        profileId={profileId}
        onChoose={(player) => write({ player })}
      />
      {out.length > 0 && <AlreadyOut players={out} />}
      {(listed.length > 0 || out.length > 0) && (
        <p className="mt-8 max-w-[66em] type-small text-mute">
          {WHO} Odds come from {ALL_CASES.toLocaleString("en-US")} cases, rest days not counted. Points use {scoring}. Times are Eastern. Practice is by the day we read the report, which can run a day behind.
        </p>
      )}
    </>
  );
}

function Players({ players, empty, chosen, sideOf, backups, week, profileId, onChoose }: {
  players: readonly InjuredPlayer[];
  empty: string;
  chosen: InjuriesState["player"];
  sideOf: Matchup["sideOf"] | null;
  backups: boolean;
  week: number;
  profileId: number | null;
  onChoose: (player: number | "none") => void;
}) {
  const beside = useMediaQuery(BESIDE, true);
  // Beside the list somebody is always open: "closed" is only for a detail that is in the way.
  const open = openPlayer(players, beside && chosen === "none" ? null : chosen);
  const openId = open?.player.id ?? null;
  const hisWeek = useHisWeek(open, week, profileId);

  // Opening a player under his row closes the one above it, and the row just pressed would jump up by
  // the height of that detail, off a phone's screen. Put it back where the finger is.
  const pressed = useRef<{ row: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const from = pressed.current;
    pressed.current = null;
    if (from?.row.isConnected) window.scrollBy(0, from.row.getBoundingClientRect().top - from.top);
  }, [openId]);

  if (players.length === 0) {
    return (
      <div className="mt-6 md:mt-[34px]">
        <StatusMessage tone="info" title={empty}>{WHO}</StatusMessage>
      </div>
    );
  }
  const odds = open && oddsOf(open);
  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start [overflow-anchor:none] md:mt-[34px] xl:grid-cols-[minmax(0,1fr)_clamp(400px,30.6vw,440px)] xl:gap-x-[clamp(40px,3.9vw,56px)]">
      <div className="min-w-0">
        {groupByDay(players).map((group) => (
          <section key={group.title} aria-label={group.title} className="mb-7 md:mb-[34px]">
            <div className={`mb-2 flex items-baseline justify-between gap-4 md:mb-2.5 ${INJURY_COLUMNS} lg:items-baseline`}>
              <h2 className="type-row text-[19px] whitespace-nowrap lg:col-span-2">{group.title}</h2>
              {/* Wider than its two columns: it reaches left, over the empty end of the name's. */}
              <span aria-hidden className="text-[14px] leading-[18px] whitespace-nowrap text-mute lg:col-span-2 lg:flex lg:justify-end">
                {oddsLabel(group.players)}
              </span>
            </div>
            <ul>
              {group.players.map((p) => {
                const isOpen = p.player.id === openId;
                return (
                  <InjuryRow
                    key={p.player.id}
                    player={p}
                    open={isOpen}
                    beside={beside}
                    side={sideOf?.(p.player.id) ?? null}
                    backup={backups}
                    onOpen={(row) => {
                      if (!beside) pressed.current = { row, top: row.getBoundingClientRect().top };
                      onChoose(isOpen && !beside ? "none" : p.player.id);
                    }}
                  >
                    {isOpen && !beside && <InjuryDetail player={p} week={hisWeek} named={false} />}
                  </InjuryRow>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {beside && open && (
        <>
          <InjuryDetail player={open} week={hisWeek} named />
          {/* The panel is off to the side of the row that was pressed: say in a few words that it changed. */}
          <p aria-live="polite" className="sr-only">
            {open.player.name}: {odds?.kind === "chance" ? `${odds.percent}% ${odds.words}` : odds?.words}
          </p>
        </>
      )}
    </div>
  );
}

/** The open player's line for this week. A ruled out one has no use for it. */
function useHisWeek(open: InjuredPlayer | null, week: number, profileId: number | null): HisWeek {
  const answer = usePlayerProjection(open?.player.id ?? 0, profileId, open !== null && open.ifHePlays !== null && !isOut(open));
  if (answer.isLoading || answer.isPlaceholderData) return "loading";
  const row = answer.data?.projection;
  return row?.week === week ? row : null;
}

function AlreadyOut({ players }: { players: readonly InjuredPlayer[] }) {
  return (
    <section aria-labelledby="already-out" className="mt-9">
      <h2 id="already-out" className="type-row mb-3 text-[22px] md:mb-3.5 md:text-[24px]">
        Already out
      </h2>
      <ul className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-2 md:gap-x-10 xl:grid-cols-3">
        {players.map((p) => (
          <li key={p.player.id} className="flex items-baseline justify-between gap-2.5 border-t border-line py-[11px]">
            <span className="truncate text-[16px] font-[560]">
              {p.player.name}
              <span className="ml-2 text-[14px] font-[420] text-mute">
                {p.player.position}, {teamNickname(p.player.team)}
              </span>
            </span>
            <span className="text-[15px] whitespace-nowrap text-soft">
              <span className="max-[89.99rem]:hidden">{outWords(p)}</span>
              <span className="min-[90rem]:hidden">{outWords(p, true)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Notice({ title, error = false, action, above, children }: {
  title: string;
  error?: boolean;
  action?: { label: string; onClick: () => void };
  /** The choice of league, for when it is this one that has nothing to show. */
  above?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mt-6 md:mt-[34px]">
      {above && <div className="mb-5">{above}</div>}
      <StatusMessage tone={error ? "error" : "info"} title={title} action={action}>
        {children}
      </StatusMessage>
    </div>
  );
}

function InjuriesSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading this week's injuries"
      className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start md:mt-[34px] xl:grid-cols-[minmax(0,1fr)_clamp(400px,30.6vw,440px)] xl:gap-x-[clamp(40px,3.9vw,56px)]"
    >
      <div>
        <Skeleton className="mb-2.5 h-5 w-28" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-[73px] items-center gap-4 border-t border-line md:h-16">
            <Skeleton className="size-[22px] rounded-full" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="mt-2 h-3 w-24" />
            </div>
            <Skeleton className="h-5 w-11" />
            <Skeleton className="h-4 w-44 max-md:hidden" />
          </div>
        ))}
      </div>
      <Skeleton className="h-[640px] rounded-panel max-xl:hidden" />
    </div>
  );
}

/** What the route shows before the browser reads the URL (the page's Suspense boundary). */
export function InjuriesFallback() {
  return (
    <div className="page-width">
      <PageHead title="Who’s playing?">Odds come from {ALL_CASES.toLocaleString("en-US")} cases since 2015.</PageHead>
      <InjuriesSkeleton />
    </div>
  );
}
