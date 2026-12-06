"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { BUTTON_SECONDARY } from "@/components/ui/buttons";
import { Icon } from "@/components/ui/Icon";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { availabilityStamp } from "@/lib/kickoff";
import { nameMatches, searchKey } from "@/lib/nameSearch";
import { profileLabel } from "@/lib/profiles";
import { boardNotice, excludedLine, METHOD_IGNORES, typicalMiss } from "@/lib/projections";
import { useProfiles, useSelectedProfile, useWeekBoard } from "@/lib/queries";
import { currentSeason } from "@/lib/season";
import type { Position } from "@/lib/types";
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
  const rows = useMemo(
    () =>
      (data?.rows ?? [])
        .filter((r): r is RankedRow => r.rank !== null)
        // While another position loads, the last board stays up: show only what still applies.
        .filter((r) => position === null || r.position === position)
        .filter((r) => !needle || nameMatches(r.name, needle)),
    [data, position, needle],
  );

  const profile = profiles.data?.find((p) => p.id === profileId);
  const season = data?.season ?? currentSeason();
  const hrefFor = (playerId: number) => `/players/${playerId}?season=${season}&profileId=${profileId ?? ""}`;
  const miss = data ? typicalMiss(data.source) : null;
  const notice = data ? boardNotice(data.state, data.week, data.rowsWeek) : null;
  const left = data ? excludedLine(data.excluded) : null;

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
          <p role="alert" className="mb-2 rounded-control border border-danger/30 bg-danger/[0.06] px-3 py-2 text-[13px] text-ink">
            Couldn&apos;t refresh. This is the last board that loaded.{" "}
            <button type="button" className="underline" onClick={() => void board.refetch()}>
              Try again
            </button>
          </p>
        )}
        {notice && <p className="mb-2 rounded-control border border-line bg-surface px-3 py-2 text-[13px] text-ink">{notice}</p>}
        {rows.length > 0 ? (
          <WeekList rows={rows} hrefFor={hrefFor} fetching={board.isFetching} />
        ) : (
          <StatusMessage tone="info" title={`No player matches "${find.trim()}" this week.`} />
        )}
        {left && <p className="mt-2 text-[12px] text-mute">{left}</p>}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-2 pt-0 pb-8 sm:px-4 sm:pt-2">
      <h1 className="sr-only">This Week</h1>
      <WeekControls
        profiles={profiles.data}
        profileId={profileId}
        onProfile={onProfile}
        position={position}
        onPosition={setPosition}
        find={find}
        onFind={setFind}
      />
      <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-3 py-0.5 text-[12px] text-mute sm:min-h-7 sm:py-1">
        <p className="flex flex-wrap items-center gap-x-1">
          <span>{profile ? profileLabel(profile) : "Loading scoring"}</span>
          {data?.week != null && <span>· Week {data.week}</span>}
          {data && (
            <>
              <span aria-hidden>·</span>
              <button
                type="button"
                popoverTarget="week-method"
                className="inline-flex items-center gap-1 text-ink underline decoration-line-strong underline-offset-2"
              >
                {data.source.label}
                <Icon name="info" size={13} />
                <span className="sr-only">: how these projections are made</span>
              </button>
            </>
          )}
        </p>
        {/* How far to trust it and how fresh: two items, no separator, so a phone's wrap never
            starts a line with a dot. */}
        <p className="flex flex-wrap gap-x-3">
          {miss?.caption && <span>{miss.caption}</span>}
          {data && <span>{availabilityStamp(data.availabilityAsOf)}</span>}
        </p>
      </div>
      {body}
      {data && miss && (
        <div
          id="week-method"
          popover="auto"
          className="m-auto max-w-[min(28rem,calc(100vw-2rem))] rounded-panel border border-line bg-surface p-5 text-[13px] leading-relaxed text-mute shadow-float backdrop:bg-scrim"
        >
          <p className="text-[15px] font-semibold text-ink">{data.source.label}</p>
          <p className="mt-1">{data.source.summary}</p>
          {miss.figures.length > 0 && (
            <>
              <p className="mt-3 font-semibold text-ink">How far off it has been</p>
              <ul className="mt-1 space-y-2">
                {miss.figures.map((f) => (
                  <li key={f.text}>
                    {f.text}
                    <span className="block text-faint">Measured on {f.population}.</span>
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
          <button type="button" popoverTarget="week-method" popoverTargetAction="hide" className={`mt-4 ${BUTTON_SECONDARY}`}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

function WeekSkeleton() {
  return (
    <div role="status" aria-label="Loading this week's projections" className="divide-y divide-line">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="flex h-14 items-center gap-3 pr-2">
          <Skeleton className="ml-4 h-5 w-6" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <Skeleton className="h-4 w-10" />
        </div>
      ))}
    </div>
  );
}

/** What the route shows before the browser reads the URL (the page's Suspense boundary). */
export function WeekWorkspaceFallback() {
  return (
    <div className="mx-auto max-w-3xl px-2 pt-0 pb-8 sm:px-4 sm:pt-2">
      <h1 className="sr-only">This Week</h1>
      <div className="h-[84px] border-y border-line bg-surface sm:h-11" />
      <div className="h-6 sm:h-7" />
      <WeekSkeleton />
    </div>
  );
}
