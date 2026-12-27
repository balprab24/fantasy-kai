"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { SidePanel, useWide } from "@/components/ui/SidePanel";
import { ApiError } from "@/lib/api";
import { TIER_NAMES, assignTiers, formatPoints, toMemberOrLegacyRows, type Placed } from "@/lib/board";
import {
  DEFENSE_COLUMNS, KICKER_COLUMNS, inOrder, pickValue, seasonBoardColumns, seasonBoardValue, weekBoardColumns, weekValue,
  type BoardColumn, type WeekItem,
} from "@/lib/boardColumns";
import { boardSearch, isPick, parseBoardParams, pressed, ranked, sortOf, type BoardState, type SortKey } from "@/lib/boardParams";
import { clearBoardReturn, readBoardReturn, saveBoardReturn } from "@/lib/boardReturn";
import { saveBoardSequence } from "@/lib/boardSequence";
import { boardHeadline, boardLead, weekHeadline } from "@/lib/headlines";
import { isOut, leaguesOf } from "@/lib/injuries";
import { availabilityStamp } from "@/lib/kickoff";
import { biggestMovers } from "@/lib/movers";
import { nameMatches, searchKey } from "@/lib/nameSearch";
import { positionPlural } from "@/lib/positions";
import { profileLabel, profileSentence } from "@/lib/profiles";
import { boardNotice, excludedLine, typicalMiss } from "@/lib/projections";
import { useGameWeek, useInjuryWeek, useLeagues, usePointBands, useSelectedProfile, useStreamers, useWeekBoard, useWholeBoard } from "@/lib/queries";
import { FIRST_SEASON, currentSeason } from "@/lib/season";
import { pickKey, pickName, scoringNote, started, type Pick } from "@/lib/streamers";
import type { Game, InjuredPlayer, MemberBoardRow } from "@/lib/types";
import { usePreviousRanks } from "@/lib/usePreviousRanks";
import { COUNTED_FIRST } from "@/lib/weekChanges";
import { rememberProfile } from "@/lib/weekProfile";
import { BoardControls } from "./BoardControls";
import { BoardSkeleton, BoardTable, type TableGroup, type TableRow } from "./BoardTable";
import { Method } from "./Method";
import { MoversStrip } from "./MoversStrip";
import { OutPanel, PickPanel, SeasonPanel, WeekPanel } from "./Panels";
import { outRow, pickRow, playerRow, seasonRow, weekRow } from "./rows";
import { STEP, ShowMore } from "./ShowMore";

/** How long typing in the search box waits before the URL catches up. */
const FIND_DEBOUNCE_MS = 300;

/** The best of those who are out, by what they usually score: enough to answer "where did he go". */
const OUT_SHOWN = 10;

/** Room for the list to be a list: under this the page scrolls instead of squeezing it. */
const FRAME = "md:h-[calc(100dvh-57px)] md:min-h-[540px]";
const COLUMNS = "wide:grid wide:grid-cols-[minmax(0,1fr)_340px] wide:gap-[18px] full:grid-cols-[minmax(0,1fr)_372px]";

/**
 * Rankings: what `/rankings` shows, and where a member lands. It opens on this week, which had a page of its own
 * until the lists became one: who should score what, and what moved it, with kickers and defenses among the
 * positions. The same page holds every season since 2020 (`BoardState.board`). Whoever is chosen in the list is
 * what the panel beside it is about.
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
  const { season, scope } = state;
  const position = ranked(state.position);
  const picking = isPick(state.position);
  const onWeek = state.board === "week";
  const view = state.view ?? "overview";
  const [showTiers, setShowTiers] = useState(true);
  // Coming back to a board that had been opened further down: as many rows as it had, and the same one chosen.
  const [returned] = useState(() => {
    const saved = readBoardReturn();
    return saved?.board === `/rankings${params ? `?${params}` : ""}` ? saved : null;
  });
  const [shown, setShown] = useState(Math.max(STEP, returned?.rows ?? 0));
  const [selected, setSelected] = useState<string | null>(returned?.selected ?? null);
  // Whether the panel is up, where it isn't beside the list.
  const [sheet, setSheet] = useState(false);
  const wide = useWide();
  // Stepping to the next player over the board moves the choice with him.
  const [seenOpen, setSeenOpen] = useState(openPlayerId);
  if (openPlayerId !== seenOpen) {
    setSeenOpen(openPlayerId);
    if (openPlayerId !== null) setSelected(playerRow(openPlayerId));
  }
  const { profiles, profileId } = useSelectedProfile(state.profileId);
  const bands = usePointBands(profileId);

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

  // Every board's questions, and only what is on screen is asked. A week has each player's season beside it.
  const seasonBoard = useWholeBoard(
    onWeek ? { profileId: picking ? null : profileId, season: now, position: null, scope: "season" } : { profileId, season, position, scope },
  );
  const weekBoard = useWeekBoard(onWeek && !picking ? profileId : null, position);
  const injuries = useInjuryWeek(profileId, onWeek && profileId !== null);
  const games = useGameWeek().data;
  const leagues = useLeagues(picking);
  const league = leaguesOf(leagues.data ?? [], now, null).current;
  const picks = useStreamers(league?.id ?? null, picking && !leagues.isPending);
  const board = picking ? picks : onWeek ? weekBoard : seasonBoard;
  const profile = profiles.data?.find((p) => p.id === profileId);
  const failure = (picking ? null : profiles.error) ?? board.error;

  const week = onWeek && !picking ? weekBoard.data : undefined;
  const seasonRows = useMemo(() => seasonBoard.data?.pages.flatMap((p) => p.content), [seasonBoard.data]);
  // A list asked about another ruleset or season stays up until its own comes, and those are not his numbers.
  const played = useMemo(
    () => new Map((onWeek && !seasonBoard.isPlaceholderData ? seasonRows : undefined)?.map((r) => [r.playerId, r])),
    [onWeek, seasonRows, seasonBoard.isPlaceholderData],
  );
  const lastWeeks = useMemo(() => seasonRows?.find((r) => r.recentWeeks.length)?.recentWeeks.map((w) => w.week) ?? [], [seasonRows]);
  const out = useMemo(() => {
    const list = injuries.data;
    // Another week's odds say nothing about this one's.
    return list && week && list.season === week.season && list.week === week.rowsWeek ? list.players : [];
  }, [injuries.data, week]);
  const hurt = useMemo(() => new Map(out.map((p) => [p.player.id, p])), [out]);
  const needle = searchKey(find);
  const { key, ascending } = sortOf(state.sort);

  const shownWeek = week?.rowsWeek ?? week?.week ?? (picking ? picks.data?.week : null) ?? games?.week ?? null;
  const playerSeason = onWeek ? (week?.season ?? now) : season;
  const hrefFor = (playerId: number) => `/players/${playerId}?season=${playerSeason}&profileId=${profileId ?? ""}`;
  const stadiumOf = (team: string | null) =>
    playerSeason === games?.season ? (gameOf(games.games, team)?.stadium?.id ?? null) : null;

  // ---- The list, whichever it is ----

  // The baseline a changed ruleset is measured against: the season's own board, never the one beside a week.
  const ranks = useMemo(
    () => (onWeek || !seasonRows ? [] : toMemberOrLegacyRows(seasonRows, scope === "per_game" ? "pointsPerGame" : "points") as SeasonRow[]),
    [onWeek, seasonRows, scope],
  );
  const stale = board.isPlaceholderData;
  const prior = usePreviousRanks(ranks, String(profileId), `${state.board}|${season}|${position}|${scope}`, stale || onWeek);
  const movers = useMemo(() => (prior && !onWeek && !stale ? biggestMovers(ranks, prior.ranks) : null), [prior, onWeek, stale, ranks]);

  const list = useMemo((): List | null => {
    if (picking) {
      if (!picks.data) return null;
      const all: readonly Pick[] = state.position === "K" ? picks.data.kickers : picks.data.defenses;
      const at = picks.dataUpdatedAt;
      const columns = state.position === "K" ? KICKER_COLUMNS : DEFENSE_COLUMNS;
      const by = columns.some((c) => c.key === key) ? key : "points";
      const listed = all
        .filter((p) => (!state.left || !started(p, at)) && (!needle || nameMatches(pickName(p), needle)))
        .map((pick): Entry => ({ kind: "pick", id: pickKey(pick), pick, name: pickName(pick) }));
      return {
        who: state.position === "K" ? "Kicker" : "Defense", columns, by, all: all.length,
        entries: inOrder(listed, (e) => (e.kind === "pick" ? pickValue(e.pick, by) : null), ascending),
        out: [], tiered: null,
      };
    }
    if (onWeek) {
      if (!week) return null;
      // While another position loads, the last board stays up: show only what still applies.
      const rows = week.rows.filter((r) => r.rank !== null && (position === null || r.position === position));
      const columns = weekBoardColumns(state.columns, lastWeeks, position);
      const by = columns.some((c) => c.key === key) ? key : "points";
      const all = rows.map((row, i) => ({ rank: i + 1, value: row.points, entry: { kind: "week", id: playerRow(row.playerId), name: row.name, place: i + 1, item: { row, season: played.get(row.playerId) } } satisfies Entry }));
      const listed = all.filter(({ entry }) => (!state.left || !entry.item.row.locked) && (!needle || nameMatches(entry.name, needle)));
      const whole = by === "points" && !ascending && !needle && !state.left;
      return {
        who: "Player", columns, by, all: all.length,
        entries: inOrder(listed, ({ entry }) => weekValue(entry.item, by), ascending).map(({ entry }) => entry),
        out: state.left ? [] : out
          .filter((p) => isOut(p) && (position === null || p.player.position === position) && (!needle || nameMatches(p.player.name, needle)))
          .sort((a, b) => (b.ifHePlays?.usual ?? 0) - (a.ifHePlays?.usual ?? 0))
          .slice(0, OUT_SHOWN),
        tiered: whole ? sizesOf(all) : null,
      };
    }
    if (!seasonRows) return null;
    const columns = seasonBoardColumns(scope, view, lastWeeks);
    const by = columns.some((c) => c.key === key) ? key : "points";
    const listed = ranks.filter((r) => !needle || nameMatches(r.name, needle));
    return {
      who: "Player", columns, by, all: ranks.length,
      entries: inOrder(listed, (r) => seasonBoardValue(r, by), ascending).map((row): Entry => ({ kind: "season", id: playerRow(row.playerId), name: row.name, row })),
      out: [],
      tiered: by === "points" && !ascending && !needle && showTiers ? sizesOf(ranks) : null,
    };
  }, [picking, picks.data, picks.dataUpdatedAt, state, key, ascending, needle, onWeek, week, position, lastWeeks, played, out, seasonRows, scope, view, ranks, showTiers]);

  const pickHurt = picks.data && injuries.data?.season === picks.data.season && injuries.data.week === picks.data.week ? injuries.data.players : [];
  const pickGame = (pick: Pick) =>
    picks.data && games?.season === picks.data.season && games.week === picks.data.week ? gameOf(games.games, pick.team) : undefined;
  const rowOf = (entry: Entry): TableRow => {
    switch (entry.kind) {
      case "week": return weekRow(entry.item, entry.place, list!.columns, hurt.get(entry.item.row.playerId), hrefFor(entry.item.row.playerId), bands);
      case "season": {
        const was = prior?.ranks.get(entry.row.playerId);
        const moved = prior ? { delta: was === undefined ? null : was - entry.row.rank, baseline: prior.ranks.size } : null;
        return seasonRow(entry.row, list!.columns, scope, view, moved, hrefFor(entry.row.playerId), bands);
      }
      case "out": return outRow(entry.hurt, played.get(entry.hurt.player.id), list!.columns, hrefFor(entry.hurt.player.id), bands);
      case "pick": return pickRow(entry.pick, state.position === "K" ? picks.data!.kickers : picks.data!.defenses, list!.columns, pickGame(entry.pick), league !== null, picks.dataUpdatedAt);
    }
  };
  const visible = list?.entries.slice(0, shown) ?? [];
  const outs = (list?.out ?? []).map((p): Entry => ({ kind: "out", id: playerRow(p.player.id), name: p.player.name, hurt: p }));
  const rowsLoaded = visible.length;
  const more = list && (
    <ShowMore shown={rowsLoaded} total={list.entries.length} what={picking ? positionPlural(state.position) : "players"} onMore={() => setShown(shown + STEP)} />
  );
  const groups = list ? groupsOf(list, visible.map(rowOf), outs.map(rowOf), scope === "per_game" && !onWeek, more) : [];

  // Whoever was chosen, while he is still listed; else the best one whose game is still to come.
  const listed = [...visible, ...outs];
  const chosen = listed.find((e) => e.id === selected) ?? listed.find((e) => !isOver(e, picks.dataUpdatedAt)) ?? listed[0] ?? null;

  // ---- Coming and going ----

  const frame = useRef<HTMLDivElement>(null);
  /** The order a member sees, search and sort applied: what "next player" means in the player view. */
  const leaving = (playerId: number) => {
    const href = hrefFor(playerId);
    const sequence = listed.flatMap((e) =>
      e.kind === "pick" ? [] : [{ playerId: idOf(e), name: e.name, rank: e.kind === "week" ? e.place : e.kind === "season" ? e.row.rank : 0 }],
    );
    saveBoardSequence(sequence, playerId, href.slice(href.indexOf("?")));
    // Make the URL current: a search still waiting on its debounce would otherwise be lost.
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
      listY: frame.current?.scrollTop ?? 0,
      selected: playerRow(playerId),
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
      if (rowsLoaded >= saved.rows) {
        window.scrollTo(0, saved.scrollY);
        if (frame.current) frame.current.scrollTop = saved.listY;
      }
      clearBoardReturn();
    }
  }, [rowsLoaded]);
  // Another list starts at its top.
  const which = `${state.board}|${season}|${state.position}|${scope}|${state.columns}|${view}|${state.sort}|${state.left}`;
  const lastList = useRef(which);
  useEffect(() => {
    if (lastList.current === which) return;
    lastList.current = which;
    frame.current?.scrollTo({ top: 0 });
  }, [which]);

  const labelFor = (id: string) => {
    const p = profiles.data?.find((x) => String(x.id) === id);
    return p ? profileLabel(p) : undefined;
  };
  const onProfile = (id: number) => {
    rememberProfile(id);
    write({ profileId: id });
  };
  const press = (id: string) => {
    setSelected(id);
    if (!wide) setSheet(true);
  };

  // ---- What it says ----

  const top = ranks[0];
  const counted = week?.signalsAsOf != null;
  const notice = week ? boardNotice(week.state, week.week, week.rowsWeek) : null;
  const left = week ? excludedLine(week.excluded) : null;
  const trust = week ? [typicalMiss(week.source, counted).caption, availabilityStamp(week.availabilityAsOf)].filter(Boolean).join(", ") : "";
  const headline = !list
    ? "Adding it up."
    : picking
      ? `Who to add at ${state.position === "K" ? "kicker" : "defense"} this week.`
      : week
        ? weekHeadline({ state: week.state, week: week.week, rowsWeek: week.rowsWeek, leader: week.rows.find((r) => r.rank !== null)?.name ?? null, position })
        : boardHeadline({ leader: top?.name ?? null, season, current: now, position, scope });

  const method = picking && picks.data ? scoringNote(picks.data.league, league?.name ?? null) : null;

  const failed = failure !== null && !list;
  const waiting = !failed && (!list || (stale && list.entries.length === 0 && !needle));
  let main: ReactNode;
  if (failure && !list) {
    main = (
      <StatusMessage
        tone="error"
        title={!picking && profiles.error ? "Your scoring rulesets didn’t load." : picking ? "The kickers and defenses didn’t load." : "The board could not be scored."}
        action={{ label: "Try again", onClick: () => void (!picking && profiles.error ? profiles.refetch() : board.refetch()) }}
      >
        {failure instanceof ApiError ? failure.message : "The API did not answer. Check your connection, then try again."}
      </StatusMessage>
    );
  } else if (waiting || !list) {
    main = <BoardSkeleton />;
  } else if (list.all === 0) {
    main = onWeek ? (
      <StatusMessage
        tone="info"
        title={notice ?? (picking ? `Nothing is projected${shownWeek === null ? "" : ` for Week ${shownWeek}`} yet.` : "Nobody is projected this week.")}
        action={{ label: `See the ${now} season`, onClick: () => write({ board: "season", season: now, sort: "points" }) }}
      >
        Every season since {FIRST_SEASON} is here too.
      </StatusMessage>
    ) : (
      // Every position is scored in every played week, so an empty board is a
      // season with no regular-season games yet -- typically the current one,
      // between March and kickoff. Say so; never swap last year in silently.
      <StatusMessage
        tone="info"
        title={`No ${season} games have been scored yet.`}
        action={season > FIRST_SEASON ? { label: `View ${season - 1}`, onClick: () => write({ season: season - 1 }) } : undefined}
      >
        This board fills in once the first regular-season week has been played.
      </StatusMessage>
    );
  } else if (listed.length === 0) {
    main = (
      <StatusMessage
        tone="info"
        title={needle ? `Nobody called “${find.trim()}” in this list.` : "Every game has kicked off."}
        action={{
          label: "Show everybody",
          onClick: () => {
            onFind("");
            write({ position: null, q: "", left: false });
          },
        }}
      />
    );
  } else {
    main = (
      <BoardTable
        label={list.who === "Player" ? "Players" : list.who === "Kicker" ? "Kickers" : "Defenses"}
        caption={headline}
        who={list.who}
        withGames={onWeek}
        columns={list.columns}
        groups={groups}
        sort={list.by === key ? state.sort : "points"}
        onSort={(by) => write({ sort: pressed(list.by === key ? state.sort : "points", by) })}
        selected={chosen?.id ?? null}
        beside={wide}
        onSelect={setSelected}
        onPress={press}
        onOpen={(id) => leaving(Number(id.slice(1)))}
        busy={board.isFetching}
        stale={stale}
        frame={frame}
      >
        <div className="grid max-w-[60em] gap-1.5 type-small text-mute">
          {picking ? (
            <p>{method} Boxes are colored by quarters of this list. Times are Eastern.</p>
          ) : week ? (
            <>
              <p>
                {headline} {profile && `${profileSentence(profile)} `}
                {counted ? "Each figure is rounded on its own, so a row can look a tenth off." : `${COUNTED_FIRST} aren’t counted yet.`} Times are Eastern.
              </p>
              <p>
                {trust.replace(/^./, (c) => c.toUpperCase())}.{left && ` ${left}.`}
              </p>
            </>
          ) : (
            <>
              <p>
                {headline}{" "}
                {top && boardLead({ top, scope, season, total: ranks.length, ruleset: profile ? profileLabel(profile) : null, through: top.dataThrough })}
                {/* dataThrough is null only on the legacy fallback (lib/queries.ts), whose rows carry no recent form or usage. */}
                {top?.dataThrough === null && " Recent form and usage aren’t available right now."}
              </p>
              <p>No point on this board is stored. Every one is worked out when you ask, by the scoring you picked.</p>
            </>
          )}
        </div>
      </BoardTable>
    );
  }

  return (
    <div className={`app-width flex flex-col md:pb-4 ${FRAME}`}>
      <BoardControls
        state={state}
        week={shownWeek}
        write={write}
        profiles={profiles.data}
        profileId={profileId}
        onProfile={onProfile}
        find={find}
        onFind={onFind}
        tiers={showTiers}
        onTiers={setShowTiers}
      />
      {failure && list && (
        // A refresh failed; what is on screen is the last board that loaded, and it says so.
        <div className="mb-3">
          <StatusMessage tone="error" title="Couldn’t refresh. This is the last board that loaded." action={{ label: "Try again", onClick: () => void board.refetch() }} />
        </div>
      )}
      {week && week.rows.length > 0 && notice && <p className="mb-3">{notice}</p>}
      {movers && prior && (movers.up.length > 0 || movers.down.length > 0) && (
        <MoversStrip from={labelFor(prior.key)} to={labelFor(String(profileId))} movers={movers} hrefFor={hrefFor} onOpen={leaving} />
      )}
      <div className={`min-h-0 flex-1 max-wide:flex max-wide:flex-col ${chosen || waiting ? COLUMNS : ""}`}>
        {main}
        {chosen && (
          <SidePanel label={`About ${chosen.name}`} wide={wide} open={sheet} onClose={() => setSheet(false)}>
            {panelOf(chosen)}
          </SidePanel>
        )}
      </div>
      <Method profile={profile} bands={bands} week={week} picks={method} />
    </div>
  );

  function panelOf(entry: Entry): ReactNode {
    if (entry.kind === "pick") {
      return (
        <PickPanel
          key={entry.id}
          pick={entry.pick}
          of={list!.all}
          week={picks.data!.week!}
          game={pickGame(entry.pick)}
          hurt={pickHurt}
          now={picks.dataUpdatedAt}
        />
      );
    }
    const id = idOf(entry);
    const about = { profileId, season: playerSeason, bands, href: hrefFor(id), onOpen: () => leaving(id) };
    switch (entry.kind) {
      case "week":
        return <WeekPanel {...about} item={entry.item} hurt={hurt.get(id)} week={shownWeek} stadium={stadiumOf(entry.item.row.team)} />;
      case "season":
        return <SeasonPanel {...about} row={entry.row} scope={scope} stadium={stadiumOf(entry.row.team)} />;
      case "out":
        return <OutPanel {...about} hurt={entry.hurt} played={played.get(id)} week={shownWeek} stadium={stadiumOf(entry.hurt.player.team)} />;
    }
  }
}

type SeasonRow = ReturnType<typeof toMemberOrLegacyRows>[number] & MemberBoardRow;

/** One thing in the list, whichever list it is. */
type Entry =
  | { kind: "week"; id: string; name: string; place: number; item: WeekItem }
  | { kind: "season"; id: string; name: string; row: SeasonRow }
  | { kind: "out"; id: string; name: string; hurt: InjuredPlayer }
  | { kind: "pick"; id: string; name: string; pick: Pick };

interface List {
  /** The first column's name. */
  who: "Player" | "Kicker" | "Defense";
  columns: BoardColumn[];
  /** The column it is really sorted by: another list's column in the address is not one of this one's. */
  by: SortKey;
  /** How many there are before a search leaves some out. */
  all: number;
  entries: Entry[];
  out: readonly InjuredPlayer[];
  /** How many are in each tier, from the top, and its range. Null for a list that is not in tiers. */
  tiered: { size: number; high: number; low: number }[] | null;
}

const sizesOf = (rows: readonly Placed[]) => assignTiers([...rows]).tiers.map(({ rows: { length: size }, high, low }) => ({ size, high, low }));

const idOf = (entry: Exclude<Entry, { kind: "pick" }>) =>
  entry.kind === "week" ? entry.item.row.playerId : entry.kind === "season" ? entry.row.playerId : entry.hurt.player.id;

const isOver = (entry: Entry, now: number) =>
  entry.kind === "week" ? entry.item.row.locked : entry.kind === "pick" ? started(entry.pick, now) : entry.kind === "out";

const gameOf = (games: readonly Game[], team: string | null) => games.find((g) => g.home.team === team || g.away.team === team);

/** "5 players, 23.6 to 22.1 points". */
function rangeOf({ size, high, low }: { size: number; high: number; low: number }, perGame: boolean): string {
  const span = size === 1 ? formatPoints(high) : `${formatPoints(high)} to ${formatPoints(low)}`;
  return `${size} ${size === 1 ? "player" : "players"}, ${span} ${perGame ? "points a game" : "points"}`;
}

/** The rows under their tiers, then everybody below the tiered top 60, then whoever is out. */
function groupsOf(list: List, rows: TableRow[], outs: TableRow[], perGame: boolean, more: ReactNode): TableGroup[] {
  const groups: TableGroup[] = [];
  let at = 0;
  (list.tiered ?? []).forEach((tier, i) => {
    const here = rows.slice(at, at + tier.size);
    if (here.length > 0) groups.push({ key: TIER_NAMES[i], name: TIER_NAMES[i], note: rangeOf(tier, perGame), lamp: (i + 1) as TableGroup["lamp"], rows: here });
    at += tier.size;
  });
  const rest = rows.slice(at);
  if (rest.length > 0) groups.push({ key: "rest", name: list.tiered ? "Everyone else" : null, note: `${list.entries.length - at} players`, lamp: 5, rows: rest });
  if (groups.length > 0) groups[groups.length - 1].after = more;
  if (outs.length > 0) {
    groups.push({ key: "out", name: "Out this week", note: "Ruled out, so they get no projection", lamp: 5, rows: outs });
  }
  return groups;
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
    <div className={`app-width flex flex-col md:pb-4 ${FRAME}`} aria-busy>
      <div className="flex items-center gap-3 pt-2.5 pb-3 md:py-3.5">
        <h1 className="text-[26px] leading-tight font-[620] tracking-[-0.02em] [font-stretch:118%] max-md:sr-only">Rankings</h1>
        <Skeleton className="h-[140px] flex-1 md:h-10" />
      </div>
      <div className={`min-h-0 flex-1 max-wide:flex max-wide:flex-col ${COLUMNS}`}>
        <BoardSkeleton />
      </div>
    </div>
  );
}
