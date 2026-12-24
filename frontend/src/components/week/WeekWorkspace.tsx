"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { BUTTON_SECONDARY, LINK_QUIET } from "@/components/ui/buttons";
import { Icon } from "@/components/ui/Icon";
import { PageHead } from "@/components/ui/PageHead";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { formatPoints } from "@/lib/board";
import { weekHeadline } from "@/lib/headlines";
import { availabilityStamp } from "@/lib/kickoff";
import { nameMatches, searchKey } from "@/lib/nameSearch";
import { profileLabel } from "@/lib/profiles";
import { boardNotice, excludedLine, METHOD_IGNORES, typicalMiss } from "@/lib/projections";
import { useProfiles, useSelectedProfile, useWeekBoard } from "@/lib/queries";
import { currentSeason } from "@/lib/season";
import type { Position } from "@/lib/types";
import { useSettled } from "@/lib/useSettled";
import { WeekControls } from "./WeekControls";
import { WeekList, type RankedRow } from "./WeekList";

/** The ruleset last chosen here, so /week opens on the member's league next time. */
const REMEMBERED = "fk_week_profile";

function rememberedProfile(): number | null {
  try {
    const id = Number(window.localStorage.getItem(REMEMBERED));
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null; // storage blocked: the default stands
  }
}

function rememberProfile(id: number) {
  try {
    window.localStorage.setItem(REMEMBERED, String(id));
  } catch {
    // storage blocked: the choice lasts this visit
  }
}

/**
 * "This Week" -- docs/frontend-rescope.md step 2: on a phone on Sunday, who to start under your
 * league's scoring. The week's projection board under a ruleset, every row loaded so the name
 * search is instant, the position tabs the API's (its "not ranked" counts follow them).
 *
 * Which ruleset: the one a link names, else the one last chosen here, else the member's own first
 * ruleset, else Half PPR (`useSelectedProfile`'s fallback) -- a member who made a ruleset made it
 * to use it, and the page exists to answer under it.
 *
 * Position and search live in this component, not the URL. A player opened from a row shows over
 * the page on its own URL (the intercepted `/players/[id]`) while this stays mounted underneath, so
 * state survives the overlay and nothing here re-reads the player's URL. The link's `profileId` is
 * read once, as an entry point.
 */
export function WeekWorkspace() {
  const params = useSearchParams();
  const [linked] = useState(() => {
    const id = Number(params.get("profileId"));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [stored] = useState(() => (typeof window === "undefined" ? null : rememberedProfile()));
  const [chosen, setChosen] = useState<number | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [find, setFind] = useState("");

  const profilesQuery = useProfiles();
  const ownRuleset = profilesQuery.data?.find((p) => !p.preset)?.id ?? null;
  const { profiles, profileId } = useSelectedProfile(chosen ?? linked ?? stored ?? ownRuleset);
  const board = useWeekBoard(profileId, position);

  const needle = searchKey(find);
  const data = board.data;
  const ranked = useMemo(
    () =>
      (data?.rows ?? [])
        .filter((r): r is RankedRow => r.rank !== null)
        // While another position loads, the last board stays up: show only what still applies.
        .filter((r) => position === null || r.position === position),
    [data, position],
  );
  const rows = useMemo(() => (needle ? ranked.filter((r) => nameMatches(r.name, needle)) : ranked), [ranked, needle]);

  const profile = profiles.data?.find((p) => p.id === profileId);
  const season = data?.season ?? currentSeason();
  const hrefFor = (playerId: number) => `/players/${playerId}?season=${season}&profileId=${profileId ?? ""}`;
  const miss = data ? typicalMiss(data.source) : null;
  const notice = data ? boardNotice(data.state, data.week, data.rowsWeek) : null;
  const left = data ? excludedLine(data.excluded) : null;
  const failed = profilesQuery.isError || (board.isError && (!data || board.isPlaceholderData));
  const leader = ranked[0];
  const head = useSettled(
    {
      title: failed
        ? "This week didn’t load."
        : data
          ? weekHeadline({
              state: data.state, week: data.week, rowsWeek: data.rowsWeek,
              leader: leader?.name ?? null, position,
            })
          : "Working out this week.",
      points: leader ? formatPoints(leader.points) : null,
      ruleset: profile ? profileLabel(profile) : null,
    },
    board.isPlaceholderData && !failed,
  );

  const onProfile = (id: number) => {
    setChosen(id);
    rememberProfile(id);
  };

  let body: React.ReactNode;
  if (profilesQuery.isError) {
    body = (
      <StatusMessage
        tone="error"
        title="Your scoring rulesets didn't load."
        action={{ label: "Try again", onClick: () => void profilesQuery.refetch() }}
      >
        Projections are scored under a ruleset, so there is nothing to show without one.
      </StatusMessage>
    );
  } else if (board.isError && (!data || board.isPlaceholderData)) {
    // Nothing loaded for this ruleset and position: the board on screen, if any, is another one's.
    body = (
      <StatusMessage
        tone="error"
        title="This week's projections didn't load."
        action={{ label: "Try again", onClick: () => void board.refetch() }}
      >
        Check your connection, then try again.
      </StatusMessage>
    );
  } else if (!data || (board.isPlaceholderData && rows.length === 0)) {
    // First load, or another position loading with nothing of the last board left to show.
    body = <WeekSkeleton />;
  } else if (data.rows.length === 0) {
    // UNAVAILABLE, NO_UPCOMING_WEEK, or a READY board that ranks nobody at this position.
    body = <StatusMessage tone="info" title={notice ?? "No player is projected at this position this week."} />;
  } else {
    body = (
      <>
        {board.isError && (
          // A refresh failed; what is on screen is the last board that loaded, and it says so.
          <div role="alert" className="mb-3 flex flex-wrap items-center gap-x-3">
            <Icon name="alert" size={20} className="text-lit" />
            <p>Couldn&apos;t refresh. This is the last board that loaded.</p>
            <button type="button" className={`min-h-11 ${LINK_QUIET}`} onClick={() => void board.refetch()}>
              Try again
            </button>
          </div>
        )}
        {notice && <p className="mb-3">{notice}</p>}
        {rows.length > 0 ? (
          <WeekList rows={rows} best={Math.max(0, ...ranked.map((r) => r.points))} hrefFor={hrefFor} fetching={board.isFetching} />
        ) : (
          <StatusMessage tone="info" title={`No player matches "${find.trim()}" this week.`} />
        )}
        {left && <p className="mt-5 type-small text-mute">{left}</p>}
      </>
    );
  }

  return (
    <div className="page-width">
      <PageHead title={head.title}>
        {head.points && `${head.points} projected points. `}
        {head.ruleset ?? "Loading scoring"}
        {data?.week != null && `, Week ${data.week}`}
        {data && (
          <>
            , from{" "}
            <button
              type="button"
              popoverTarget="week-method"
              // A line of text tall to the eye, and a thumb's 44px on a phone.
              className={`relative inline-flex items-baseline gap-1.5 text-text max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-3 ${LINK_QUIET}`}
            >
              {data.source.label}
              <Icon name="info" size={15} className="translate-y-0.5" />
              <span className="sr-only">: how these projections are made</span>
            </button>
          </>
        )}
        .
        {/* How far to trust it and how fresh. */}
        {data && (
          <span className="mt-1.5 block type-small text-mute">
            {[miss?.caption, availabilityStamp(data.availabilityAsOf)].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}.
          </span>
        )}
      </PageHead>
      <div className="mt-5 mb-3 md:mt-[30px] md:mb-6">
        <WeekControls
          profiles={profiles.data}
          profileId={profileId}
          onProfile={onProfile}
          position={position}
          onPosition={setPosition}
          find={find}
          onFind={setFind}
        />
      </div>
      {body}
      {data && miss && (
        <div
          id="week-method"
          popover="auto"
          className="m-auto max-w-[min(30rem,calc(100vw-2.5rem))] rounded-panel bg-board p-6 text-soft shadow-float backdrop:bg-night/75 md:p-8"
        >
          <p className="type-row text-text">{data.source.label}</p>
          <p className="mt-2">{data.source.summary}</p>
          {miss.figures.length > 0 && (
            <>
              <p className="mt-4 font-semibold text-text">How far off it has been</p>
              <ul className="mt-1.5 space-y-2">
                {miss.figures.map((f) => (
                  <li key={f.text}>
                    {f.text}
                    <span className="block type-small text-mute">Measured on {f.population}.</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-3">{METHOD_IGNORES}</p>
          <p className="mt-3">
            Questionable (Q) and Doubtful (D) players are projected as if they play. In 2025, none of the 11
            Doubtful players our backtest followed played.
          </p>
          {data.dataThrough && (
            <p className="mt-3">
              Built from games through Week {data.dataThrough.week}, {data.dataThrough.season}.
            </p>
          )}
          <button type="button" popoverTarget="week-method" popoverTargetAction="hide" className={`mt-5 ${BUTTON_SECONDARY}`}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

function WeekSkeleton() {
  return (
    <div role="status" aria-label="Loading this week's projections">
      <div className="h-9 border-b border-line md:h-10" />
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="grid h-[85px] grid-cols-[26px_minmax(0,1fr)_48px] content-center gap-x-2.5 border-b border-line md:h-[63px] md:grid-cols-[26px_340px_minmax(0,1fr)_48px] md:items-center md:gap-x-6">
          <Skeleton className="h-4 w-3" />
          <div>
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="mt-2 h-3.5 w-52 max-w-full" />
          </div>
          <Skeleton className="h-2.5 max-md:hidden" />
          <Skeleton className="h-4" />
        </div>
      ))}
    </div>
  );
}

/** What the route shows before the browser reads the URL (the page's Suspense boundary). */
export function WeekWorkspaceFallback() {
  return (
    <div className="page-width">
      <PageHead title="Working out this week.">Loading scoring.</PageHead>
      <Skeleton className="mt-5 mb-3 h-[102px] md:mt-[30px] md:mb-6 md:h-11" />
      <WeekSkeleton />
    </div>
  );
}
