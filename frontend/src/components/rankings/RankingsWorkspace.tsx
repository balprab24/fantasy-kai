"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { PageHead } from "@/components/ui/PageHead";
import { ScoringLink } from "@/components/ui/ScoringLink";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { ApiError } from "@/lib/api";
import { boardSearch, parseBoardParams, type BoardState } from "@/lib/boardParams";
import { clearBoardReturn, readBoardReturn, saveBoardReturn } from "@/lib/boardReturn";
import { saveBoardSequence, type SequenceEntry } from "@/lib/boardSequence";
import { boardHeadline, boardLead, changesHeadline } from "@/lib/headlines";
import { availabilityStamp } from "@/lib/kickoff";
import { profileLabel, profileSentence } from "@/lib/profiles";
import { boardNotice, excludedLine } from "@/lib/projections";
import { useInjuryWeek, useRankingsBoard, useSelectedProfile, useWeekBoard } from "@/lib/queries";
import { FIRST_SEASON, currentSeason } from "@/lib/season";
import { useSettled } from "@/lib/useSettled";
import { sortWeek } from "@/lib/weekChanges";
import { rememberProfile } from "@/lib/weekProfile";
import { BoardControls } from "./BoardControls";
import { BoardSkeleton } from "./BoardRow";
import { SeasonBoard } from "./SeasonBoard";
import { STEP } from "./ShowMore";
import { WeekChanges } from "./WeekChanges";

/** How long typing in the search box waits before the URL catches up. */
const FIND_DEBOUNCE_MS = 300;

/**
 * Rankings: what `/rankings` shows, and where a member lands. It opens on this week -- what each
 * player usually scores, and what the betting line, the weather and injuries did to it -- and the same
 * page holds every season since 2020 (`BoardState.board`), on the same rows.
 *
 * Every filter lives in the URL and is read back from it on each render --
 * never copied into state, which would be a second source of truth. That is
 * what lets a board survive a trip to a player page and back, a refresh, or
 * being sent to someone. A filter change replaces the URL rather than adding
 * a history entry, so back from a player lands on the board you left rather
 * than walking through every filter you tried on the way.
 *
 * Writes go through `router.replace`, not `history.replaceState`. Next 16
 * follows a bare replaceState by moving the URL but keeping the route tree it
 * rendered for the old query, and a player opened from that board then fails
 * the overlay's interception twice and falls back to a full page load
 * (measured: after any filter or scoring change, never on a fresh load). A
 * router write keeps the tree and the URL in step. It waits on the server for
 * the new query, so the controls answer from an optimistic copy of the URL
 * until it lands, and nothing on screen waits for the round trip.
 */
export function RankingsWorkspace() {
  const router = useRouter();
  const liveParams = useSearchParams();
  const pathname = usePathname();
  const now = currentSeason();
  const [, startTransition] = useTransition();

  // A player opened from the board shows over it on its own URL
  // (/players/[id], an intercepted route), and while it does, the search
  // params are the player view's -- not the board's. The board keeps the last
  // ones it saw on its own route, so the rows underneath never re-sort to
  // whatever the player view's URL says. Adjusted during render, the way React
  // documents state derived from a changing input.
  // Compared as text, so a fresh params object for the same URL is no change.
  const onBoard = pathname === "/rankings";
  // What the URL says, or is about to say: a write shows at once, and gives
  // way to the real URL when the router has caught up.
  const [live, showWrite] = useOptimistic(liveParams.toString());
  const [frozen, setFrozen] = useState(live);
  if (onBoard && live !== frozen) setFrozen(live);
  const params = onBoard ? live : frozen;
  const openPlayerId = onBoard ? null : Number(/^\/players\/([1-9][0-9]{0,14})$/.exec(pathname)?.[1] ?? 0) || null;
  const state = useMemo(
    () =>
      parseBoardParams(new URLSearchParams(params), {
        first: FIRST_SEASON,
        current: now,
      }),
    [params, now],
  );
  const { season, position, scope } = state;
  const onWeek = state.board === "week";
  const [showTiers, setShowTiers] = useState(true);
  // Coming back to a board that had been opened further down: as many rows as it had.
  const [shown, setShown] = useState(() => {
    const saved = readBoardReturn();
    return saved && saved.board === `/rankings${params ? `?${params}` : ""}` ? Math.max(STEP, saved.rows) : STEP;
  });
  const { profiles, profileId } = useSelectedProfile(state.profileId);

  // Merged into the newest write, not what this render saw: a debounced search
  // can land after a filter click whose navigation has not committed yet (the
  // address bar still shows the old query until it does), and a stale copy
  // would quietly undo that click.
  const latest = useRef<string | null>(null);
  const committed = liveParams.toString();
  useEffect(() => {
    if (latest.current === committed) latest.current = null;
  }, [committed]);
  const currentQuery = useCallback(() => latest.current ?? window.location.search.replace(/^\?/, ""), []);
  const write = useCallback(
    (change: Partial<BoardState>) => {
      const base = currentQuery();
      const current = parseBoardParams(new URLSearchParams(base), { first: FIRST_SEASON, current: now });
      const search = boardSearch({ ...current, ...change });
      const query = search.replace(/^\?/, "");
      latest.current = query;
      // Another list starts at its top. Another ruleset is the same list, re-scored.
      if (Object.keys(change).some((key) => key !== "profileId" && key !== "view")) setShown(STEP);
      startTransition(() => {
        showWrite(query);
        router.replace(pathname + search, { scroll: false });
      });
    },
    [pathname, now, router, showWrite, currentQuery],
  );

  // The box answers every keystroke; the URL follows a moment later. Safari
  // throttles replaceState at 100 calls in 10 seconds, and each write
  // re-renders the router.
  const [find, setFind] = useState(state.q);
  const pendingFind = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The box follows the URL when the URL's search changes to something this
  // board did not write -- the nav's Rankings link, back and forward --
  // and ignores the echo of its own debounced writes, which it is already
  // ahead of. Adjusted during render, the way React documents for state
  // derived from a changing input, rather than in an effect.
  const [written, setWritten] = useState(state.q);
  const [seenQ, setSeenQ] = useState(state.q);
  if (state.q !== seenQ) {
    setSeenQ(state.q);
    if (state.q !== written) setFind(state.q);
  }

  const onFind = (value: string) => {
    setFind(value);
    if (pendingFind.current) clearTimeout(pendingFind.current);
    pendingFind.current = setTimeout(() => {
      pendingFind.current = null;
      setWritten(value);
      write({ q: value });
    }, FIND_DEBOUNCE_MS);
  };
  useEffect(() => () => {
    if (pendingFind.current) clearTimeout(pendingFind.current);
  }, []);

  // Both boards' questions, and only the one on screen is asked.
  const seasonBoard = useRankingsBoard({ profileId: onWeek ? null : profileId, season, position, scope });
  const weekBoard = useWeekBoard(onWeek ? profileId : null, position);
  const injuries = useInjuryWeek(profileId, onWeek && profileId !== null);
  const board = onWeek ? weekBoard : seasonBoard;
  const profile = profiles.data?.find((p) => p.id === profileId);
  const failure = profiles.error ?? board.error;
  // Memoized: a fresh array on every render would re-run the tiering on every
  // keystroke in the search box.
  const pages = onWeek ? undefined : seasonBoard.data?.pages;
  const seasonRows = useMemo(() => pages?.flatMap((p) => p.content), [pages]);
  const total = pages?.[0]?.total;

  const week = onWeek ? weekBoard.data : undefined;
  const weekRows = useMemo(
    () =>
      week &&
      sortWeek(
        // While another position loads, the last board stays up: show only what still applies.
        week.rows.filter((r) => r.rank !== null && (position === null || r.position === position)),
        state.sort,
      ),
    [week, position, state.sort],
  );
  const hurt = useMemo(() => {
    const list = injuries.data;
    // Another week's odds say nothing about this one's.
    const same = list && week && list.season === week.season && list.week === week.rowsWeek;
    return new Map(same ? list.players.map((p) => [p.player.id, p]) : []);
  }, [injuries.data, week]);
  const counted = week?.signalsAsOf != null;
  const rowsLoaded = Math.min(shown, (onWeek ? weekRows : seasonRows)?.length ?? 0);

  const top = seasonRows?.[0];
  const seasonHead = useSettled({
    title: seasonRows
      ? boardHeadline({ leader: top?.name ?? null, season, current: now, position, scope })
      : failure
        ? "The board didn’t load."
        : "Adding up every game.",
    lead:
      top && total !== undefined
        ? boardLead({
            top, scope, season, total,
            ruleset: profile ? profileLabel(profile) : null,
            through: top.dataThrough,
          })
        : `Every ${season} game, scored the way you choose.`,
    // dataThrough is null only on the legacy fallback (lib/queries.ts), whose rows carry
    // no recent form or usage: say so, rather than promise it.
    legacy: top?.dataThrough === null,
  }, seasonBoard.isPlaceholderData);
  const weekTitle = week
    ? changesHeadline({ state: week.state, week: week.week, rowsWeek: week.rowsWeek, counted })
    : failure
      ? "This week didn’t load."
      : "Adding up this week.";
  const notice = week ? boardNotice(week.state, week.week, week.rowsWeek) : null;

  // Leaving for a player: make the URL current (a search still waiting on its
  // debounce would otherwise be lost) and note where on the board we were.
  const hrefFor = (playerId: number) =>
    `/players/${playerId}?season=${(onWeek ? week?.season : null) ?? season}&profileId=${profileId ?? ""}`;
  const onOpenPlayer = (playerId: number, sequence: SequenceEntry[]) => {
    const href = hrefFor(playerId);
    saveBoardSequence(sequence, playerId, href.slice(href.indexOf("?")));
    if (pendingFind.current) {
      clearTimeout(pendingFind.current);
      pendingFind.current = null;
      setWritten(find);
      write({ q: find });
    }
    const query = currentQuery();
    saveBoardReturn({
      board: window.location.pathname + (query ? `?${query}` : ""),
      player: href.split("?")[0],
      scrollY: window.scrollY,
      rows: rowsLoaded,
    });
  };

  // Coming back: once the rows are on screen, go back to where we were --
  // but only to this exact board, and only if as many rows are loaded as
  // there were (the cache can have been evicted), or the offset means nothing.
  useLayoutEffect(() => {
    if (!rowsLoaded) return;
    const saved = readBoardReturn();
    if (!saved) return;
    if (saved.board === window.location.pathname + window.location.search) {
      if (rowsLoaded >= saved.rows) window.scrollTo(0, saved.scrollY);
      clearBoardReturn();
    }
  }, [rowsLoaded]);

  const labelFor = (key: string) => {
    const p = profiles.data?.find((x) => String(x.id) === key);
    return p ? profileLabel(p) : undefined;
  };
  const clear = () => {
    onFind("");
    write({ position: null, q: "" });
  };
  const shared = { find, shown, onMore: () => setShown(shown + STEP), onClear: clear, hrefFor, onOpen: onOpenPlayer, openPlayerId };
  const onProfile = (id: number) => {
    rememberProfile(id);
    write({ profileId: id });
  };
  const scoring = <ScoringLink profiles={profiles.data} profileId={profileId} onProfile={onProfile} />;

  let body: React.ReactNode;
  if (failure && !(onWeek ? weekRows : seasonRows)) {
    body = (
      <StatusMessage
        tone="error"
        title={profiles.error ? "Your scoring rulesets didn’t load." : "The board could not be scored."}
        action={{ label: "Try again", onClick: () => void (profiles.error ? profiles.refetch() : board.refetch()) }}
      >
        {failure instanceof ApiError ? failure.message : "The API did not answer. Check your connection, then try again."}
      </StatusMessage>
    );
  } else if (onWeek) {
    if (!week || !weekRows || (weekBoard.isPlaceholderData && weekRows.length === 0)) body = <BoardSkeleton />;
    else if (week.rows.length === 0 && (week.state === "UNAVAILABLE" || week.state === "NO_UPCOMING_WEEK")) {
      body = (
        <StatusMessage
          tone="info"
          title={notice ?? "Nobody is projected this week."}
          action={{ label: `See the ${now} season`, onClick: () => write({ board: "season", season: now }) }}
        >
          Every season since {FIRST_SEASON} is here too.
        </StatusMessage>
      );
    } else {
      body = (
        <WeekChanges
          {...shared}
          rows={weekRows}
          week={week.rowsWeek}
          hurt={hurt}
          stale={weekBoard.isPlaceholderData}
          fetching={weekBoard.isFetching}
        />
      );
    }
  } else if (!seasonRows || total === undefined) body = <BoardSkeleton />;
  else {
    body = (
      <SeasonBoard
        {...shared}
        rows={seasonRows}
        total={total}
        season={season}
        scope={scope}
        view={state.view ?? "overview"}
        tiers={showTiers}
        boardKey={`${season}|${position}|${scope}`}
        comparisonKey={String(profileId)}
        labelFor={labelFor}
        hasNextPage={seasonBoard.hasNextPage}
        loadingMore={seasonBoard.isFetchingNextPage}
        onLoadMore={() => void seasonBoard.fetchNextPage()}
        stale={seasonBoard.isPlaceholderData}
        fetching={seasonBoard.isFetching && !seasonBoard.isFetchingNextPage}
        onSeason={(s) => write({ season: s })}
      />
    );
  }

  const left = week ? excludedLine(week.excluded) : null;
  return (
    <div className="page-width">
      {onWeek ? (
        <PageHead title={weekTitle}>
          {counted ? (
            <>
              <span className="max-md:hidden">What each player usually scores</span>
              <span className="md:hidden">Usual points</span>, then the betting line, the weather and injuries, added up.{" "}
            </>
          ) : week && week.rows.length > 0 ? (
            "The betting line, the weather and injuries aren’t counted yet. "
          ) : null}
          {profile && `${profileSentence(profile)} `}
          {scoring}
        </PageHead>
      ) : (
        <PageHead title={seasonHead.title}>
          {seasonHead.lead}
          {seasonHead.legacy && " Recent form and usage aren’t available right now."} {scoring}
        </PageHead>
      )}
      <div className="mt-5 md:mt-[30px]">
        <BoardControls state={state} write={write} find={find} onFind={onFind} tiers={showTiers} onTiers={setShowTiers} />
      </div>
      <div className="mt-[18px] lg:mt-5">
        {failure && (onWeek ? weekRows : seasonRows) && (
          // A refresh failed; what is on screen is the last board that loaded, and it says so.
          <StatusMessage tone="error" title="Couldn’t refresh. This is the last board that loaded." action={{ label: "Try again", onClick: () => void board.refetch() }} />
        )}
        {week && week.rows.length > 0 && notice && <p className="mb-3">{notice}</p>}
        {body}
      </div>
      <div className="mt-8 grid max-w-[52em] gap-1.5 type-small text-mute">
        {onWeek ? (
          week && week.rows.length > 0 && (
            <>
              <p>
                {counted && "A dash is something we can’t count yet. Each figure is rounded on its own, so a row can look a tenth off. "}
                {availabilityStamp(week.availabilityAsOf).replace(/^./, (c) => c.toUpperCase())}.
              </p>
              {left && <p>{left}</p>}
            </>
          )
        ) : (
          <>
            <p className="max-lg:hidden">A lit per-game figure is inside a 12-team league’s starters at that position. A dash means no recorded value.</p>
            <p>No point on this board is stored. Every one is worked out when you ask, by the scoring you picked.</p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * What `/rankings` renders before the URL can be read. The board reads its
 * filters from `useSearchParams`, which on a prerendered route has no value
 * until the browser runs -- so everything under the Suspense boundary renders
 * client-side, and this stands in for it at the real heights.
 *
 * Today it never paints: every page renders per request (the CSP nonce), so
 * there is nothing to wait for -- measured 2026-09-30, full loads at six
 * widths and client-side arrivals from sign-in and from a player page. It
 * stays so the page holds still if the route is ever prerendered again.
 */
export function RankingsWorkspaceFallback() {
  return (
    <div className="page-width" aria-busy>
      <PageHead title="Adding up this week.">Usual points, then the betting line, the weather and injuries.</PageHead>
      <Skeleton className="mt-5 h-[154px] md:mt-[30px] md:h-11" />
      <div className="mt-[18px] lg:mt-5">
        <BoardSkeleton />
      </div>
    </div>
  );
}
