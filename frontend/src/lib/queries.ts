import { useEffect } from "react";
import { keepPreviousData, useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { ApiError, api } from "./api";
import { bandsFor, isMeasured, pointScale, type PointBands } from "./bands";
import { withoutBoardMetrics } from "./board";
import { useAuth } from "./auth";
import { currentSeason } from "./season";
import { loadWeekBoard, type WeekBoard } from "./weekBoard";
import { rememberedProfile } from "./weekProfile";
import type {
  CareerResponse,
  GamelogResponse,
  GameWeek,
  InjuryWeek,
  League,
  LeagueMatchup,
  LeagueRoster,
  LeagueSummary,
  LeagueTable,
  LeagueWaivers,
  Page,
  PlayerDetail,
  PlayerProjection,
  Position,
  MemberBoardRow,
  ProjectionBoard,
  RankingRow,
  ScoringProfile,
  Scope,
  StreamerWeek,
} from "./types";

/**
 * Presets in increasing order of what a reception is worth, because that is
 * the axis they actually differ on and seeing them in that order is half the
 * explanation. The API returns them by name, which sorts Full PPR above
 * Standard and makes the set look arbitrary. Anything the user made follows,
 * in the order the API gave it. These are the stored names; the screen shows
 * `profileLabel` -- 0 PPR, Half PPR, PPR.
 */
const PRESET_ORDER = ["Standard", "Half PPR", "Full PPR", "TE Premium"];

export function useProfiles() {
  // Which profiles exist is decided by `user_id IS NULL OR user_id = ?` bound
  // to the JWT subject, so this is the one query whose ANSWER depends on being
  // signed in. On a fresh load there is no access token yet -- it is being
  // traded for from the refresh cookie -- and firing now returns the four
  // presets and none of the user's own, cached for five minutes. Wait for a
  // session. Since 2026-09-29 every read needs one, so a signed-out caller would
  // only cache a 401; the other queries live under RequireAccount, which does not
  // render them until the session exists.
  const { status } = useAuth();

  return useQuery({
    queryKey: ["profiles"],
    enabled: status === "signed-in",
    queryFn: async () => {
      const profiles = await api<ScoringProfile[]>("/api/v1/scoring-profiles");
      return [...profiles].sort((a, b) => {
        if (a.preset !== b.preset) return a.preset ? -1 : 1;
        if (!a.preset) return 0;
        return PRESET_ORDER.indexOf(a.name) - PRESET_ORDER.indexOf(b.name);
      });
    },
  });
}

/**
 * The rankings workspace's board: page after page from rank 1, never a page
 * on its own.
 *
 * Two reasons, both measured facts rather than preferences. Every request
 * scores the whole season whatever `size` is, so 200 -- the API's cap -- is the
 * cheapest way to move a board: three requests for ~600 players instead of
 * twelve. The API supplies whole-population positional ranks; the browser derives
 * only natural-break tiers from the loaded top 60 (`lib/board.ts`).
 */
export const BOARD_PAGE_SIZE = 200;

export interface BoardQuery {
  profileId: number | null;
  season: number;
  position: Position | null;
  scope: Scope;
}

export function useRankingsBoard(q: BoardQuery) {
  return useInfiniteQuery({
    queryKey: ["rankings-board", q.profileId, q.season, q.position, q.scope],
    enabled: q.profileId !== null,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({
        profileId: String(q.profileId ?? ""),
        season: String(q.season),
        scope: q.scope,
        page: String(pageParam),
        size: String(BOARD_PAGE_SIZE),
      });
      if (q.position) params.set("position", q.position);
      try {
        return await api<Page<MemberBoardRow>>(`/api/v1/rankings/board?${params}`);
      } catch (error) {
        // Frontend and API deploy independently. Only a missing board route gets
        // the legacy points response; auth/network/server failures remain errors.
        // If the profile itself is missing, the legacy route also returns 404.
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
        const legacy = await api<Page<RankingRow>>(`/api/v1/rankings?${params}`);
        return { ...legacy, content: legacy.content.map(withoutBoardMetrics) };
      }
    },
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    // The previous board stays on screen while the next ruleset is scored, so
    // a switch reads as movement rather than as a reload.
    placeholderData: keepPreviousData,
    // Kept well past the default five minutes: the board unmounts while a
    // player page is open, and coming back to a board that has to be scored
    // again -- with the pages you had loaded gone -- loses your place in it.
    gcTime: 30 * 60_000,
  });
}

/**
 * The same board with everybody on it: the pages after the first follow by themselves, three more for a season.
 * Sorting by any column, the name search and a week's averages all need the whole list, not the top of it.
 */
export function useWholeBoard(q: BoardQuery) {
  const board = useRankingsBoard(q);
  const { hasNextPage, isFetching, isError, isPlaceholderData, fetchNextPage } = board;
  useEffect(() => {
    // One that failed waits for "Try again" rather than asking in a loop.
    if (hasNextPage && !isFetching && !isError && !isPlaceholderData) void fetchNextPage();
  }, [hasNextPage, isFetching, isError, isPlaceholderData, fetchNextPage]);
  return board;
}

/**
 * The week's projection board under a ruleset, for Rankings: every page loaded (`lib/weekBoard.ts`)
 * so the name search runs over the whole week in the browser. The position filter is the API's,
 * because the board's "not ranked" counts follow it.
 *
 * Waits for a resolved profile like every member query: the endpoint is members-only, and a
 * request sent before the session is restored would cache the signed-out answer.
 */
export function useWeekBoard(profileId: number | null, position: Position | null) {
  return useQuery<WeekBoard>({
    queryKey: ["week-board", profileId, position],
    enabled: profileId !== null,
    queryFn: () =>
      loadWeekBoard((page) => {
        const params = new URLSearchParams({
          profileId: String(profileId ?? ""),
          page: String(page),
          size: String(BOARD_PAGE_SIZE),
        });
        if (position) params.set("position", position);
        return api<ProjectionBoard>(`/api/v1/projections?${params}`);
      }),
    // The last board stays up while a new position or ruleset loads; the page marks it as loading.
    placeholderData: keepPreviousData,
    gcTime: 30 * 60_000,
  });
}

/** The week being played: every game, its line and its latest forecast, for `/games`. */
export function useGameWeek() {
  return useQuery({ queryKey: ["games"], queryFn: () => api<GameWeek>("/api/v1/games") });
}

/**
 * The week's hurt players, their odds and who is next, for `/injuries`. The points are scored by
 * `profileId`; without one the API uses Half PPR, so a list of rulesets that failed does not take
 * the odds with it. `ready` holds the request until that is known either way.
 */
export function useInjuryWeek(profileId: number | null, ready: boolean) {
  return useQuery({
    queryKey: ["injuries", profileId],
    enabled: ready,
    queryFn: () => api<InjuryWeek>(`/api/v1/injuries${profileId === null ? "" : `?profileId=${profileId}`}`),
  });
}

/**
 * The week's defenses and kickers, for `/streamers`: scored by the league's own rules and with who has
 * each one, or by Sleeper's defaults without a league. `ready` holds it until the league is known.
 */
export function useStreamers(leagueId: number | null, ready: boolean) {
  return useQuery({
    queryKey: ["streamers", leagueId],
    enabled: ready,
    queryFn: () => api<StreamerWeek>(`/api/v1/streamers${leagueId === null ? "" : `?leagueId=${leagueId}`}`),
  });
}

/** The member's imported leagues. The key is My Teams' own, so the two pages share one answer. */
export function useLeagues(enabled: boolean) {
  return useQuery({ queryKey: ["leagues"], enabled, queryFn: () => api<LeagueSummary[]>("/api/v1/leagues") });
}

/** One league with its rosters and schedule, under the league page's own key. */
export function useLeague(id: number | null) {
  return useQuery({ queryKey: ["league", id], enabled: id !== null, queryFn: () => api<League>(`/api/v1/leagues/${id}`) });
}

interface LeaguePages {
  table: LeagueTable;
  matchup: LeagueMatchup;
  roster: LeagueRoster;
  waivers: LeagueWaivers;
}

/**
 * One of a league's four pages. Every figure on them is the API's, worked out from one set of numbers, so nothing is
 * added up here a second time.
 *
 * @param search for Waivers, the moves being tried. The last answer stays up while the next one is worked out.
 */
export function useLeaguePage<P extends keyof LeaguePages>(id: number, page: P, enabled = true, search = "") {
  return useQuery<LeaguePages[P]>({
    queryKey: ["league-page", id, page, search],
    enabled,
    queryFn: () => api<LeaguePages[P]>(`/api/v1/leagues/${id}/${page}${search}`),
    placeholderData: page === "waivers" ? (last: LeaguePages[P] | undefined) => last as never : undefined,
  });
}

export function usePlayer(id: number) {
  return useQuery({
    queryKey: ["player", id],
    queryFn: () => api<PlayerDetail>(`/api/v1/players/${id}`),
    // A malformed id in the URL is 0 here (app/players/[id]); asking the API
    // about it would only be a 400 dressed up as a request.
    enabled: id > 0,
  });
}

/** His line for the week being played, with what moved it, or why there is none. */
export function usePlayerProjection(id: number, profileId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["projection", id, profileId],
    queryFn: () => api<PlayerProjection>(`/api/v1/players/${id}/projection?profileId=${profileId}`),
    enabled: enabled && id > 0 && profileId !== null,
    placeholderData: keepPreviousData,
  });
}

/**
 * The teams that played in each of these weeks, to tell a bye from a game somebody missed. The API has no
 * list of byes, so each week is its schedule. Weeks already played, so the answers don't change, and they
 * are the same for every player: kept as long as the board is, a season costs at most a request a week
 * however many players are opened. A member has 120 reads a minute (`MemberRateLimitFilter`).
 */
export function useTeamsByWeek(season: number | null, weeks: readonly number[]) {
  const answers = useQueries({
    queries: weeks.map((week) => ({
      queryKey: ["games", season, week],
      queryFn: () => api<GameWeek>(`/api/v1/games?season=${season}&week=${week}`),
      enabled: season !== null,
      staleTime: Infinity,
      gcTime: 30 * 60_000,
    })),
  });
  return new Map(
    weeks.flatMap((week, i) => {
      const games = answers[i].data?.games;
      return games?.length ? [[week, new Set(games.flatMap((g) => [g.away.team, g.home.team]))] as const] : [];
    }),
  );
}

export function useGamelog(id: number, profileId: number | null, season: number | null) {
  return useQuery({
    queryKey: ["gamelog", id, profileId, season],
    queryFn: () =>
      api<GamelogResponse>(
        `/api/v1/players/${id}/gamelog?profileId=${profileId}&season=${season}`,
      ),
    enabled: id > 0 && profileId !== null && season !== null,
    placeholderData: keepPreviousData,
  });
}

/**
 * Every regular season, scored under one profile, with positional ranks. One
 * request per (player, profile) feeds the identity tiles, the chart and the
 * career table; switching season never refetches it.
 */
export function useCareer(id: number, profileId: number | null) {
  return useQuery({
    queryKey: ["career", id, profileId],
    queryFn: () => api<CareerResponse>(`/api/v1/players/${id}/career?profileId=${profileId}`),
    enabled: id > 0 && profileId !== null,
    placeholderData: keepPreviousData,
  });
}

/**
 * One player's career under several rulesets at once -- the player view's
 * Scoring tab, which sets the same stat lines side by side under every ruleset
 * the member can see. Each entry is the same request, and the same cache
 * entry, as `useCareer` for that profile, so switching the page's scoring to
 * one of them afterwards costs nothing. Only fired while `enabled`.
 */
export function useCareers(id: number, profileIds: number[], enabled: boolean) {
  return useQueries({
    queries: profileIds.map((profileId) => ({
      queryKey: ["career", id, profileId],
      queryFn: () => api<CareerResponse>(`/api/v1/players/${id}/career?profileId=${profileId}`),
      enabled: enabled && id > 0,
    })),
  });
}

/**
 * Where a player stands on the whole board -- every position, season total --
 * for one season and ruleset: the API's own overall rank, read off the board's
 * first page. The same query, and cache entry, as the rankings board opened on
 * its defaults, so coming from the board costs nothing. Null while loading;
 * `outside` when he is not in the first page (rank > 200), which the view says
 * rather than guessing a number.
 */
export function useOverallRank(id: number, profileId: number | null, season: number | null, enabled: boolean) {
  const board = useRankingsBoard({
    profileId: enabled && season !== null ? profileId : null,
    season: season ?? 0,
    position: null,
    scope: "season",
  });
  const first = board.data?.pages[0];
  if (!first) return { rank: null, outside: false, loading: board.isLoading, stale: false };
  const row = first.content.find((r) => r.playerId === id);
  // While the next ruleset is scored the previous board stands in; its rank is
  // shown dimmed, like every other figure that is about to change.
  return { rank: row?.rank ?? null, outside: !row, loading: false, stale: board.isPlaceholderData };
}

/**
 * The ruleset a page scores against, resolved from the one it asked for.
 *
 * Derived, never stored: the choice lives in the URL, and the default falls
 * out at read time rather than from an effect -- which React 19 correctly
 * flags as a cascading render that leaves two sources of truth for one fact.
 *
 * A requested id counts only once the profile list is back and contains it.
 * That list waits for the session to be restored (`useProfiles`), so this is
 * what stops a URL carrying a private ruleset's id from firing rankings, game
 * log and career requests before the access token exists. Those would come
 * back 404 -- an ownership miss is a 404, which the refresh-and-retry never
 * sees -- and be cached as the answer. Until the list arrives the result is
 * null and every query keyed on it waits.
 *
 * When the page asked for none, or for one that isn't theirs, it is the last
 * ruleset the member chose on any page, else the first they made, else Half PPR,
 * which most real leagues run. Every page resolves it here, because a player's
 * points have to be the same number on all of them.
 */
export function useSelectedProfile(requested: number | null) {
  const profiles = useProfiles();
  // Read on every render: the menu's own links drop the address's ruleset without leaving the page.
  const remembered = typeof window === "undefined" ? null : rememberedProfile();
  const list = profiles.data;
  const theirs = (id: number | null) => list?.find((p) => p.id === id);
  const profile =
    theirs(requested) ??
    theirs(remembered) ??
    list?.find((p) => !p.preset) ??
    list?.find((p) => p.name === "Half PPR") ??
    list?.[0];
  return { profiles, profileId: profile?.id ?? null };
}

/**
 * What a game's points are judged by under a scoring (`lib/bands.ts`). Our own four are known. The API doesn't send
 * a member's own rates, so theirs is worked out from last season's best 200 under it and under PPR: two requests,
 * kept as long as a board is and no longer, because a league that syncs can change its rates.
 */
export function usePointBands(profileId: number | null): PointBands | null {
  const { data: profiles } = useProfiles();
  const profile = profiles?.find((p) => p.id === profileId);
  const ppr = profiles?.find((p) => p.preset && p.name === "Full PPR");
  const season = currentSeason() - 1;
  const scale = useQuery({
    queryKey: ["point-scale", profileId, season],
    enabled: profile !== undefined && ppr !== undefined && isMeasured(profile),
    queryFn: async () => {
      const best = (id: number) =>
        api<Page<RankingRow>>(`/api/v1/rankings?${new URLSearchParams({ profileId: String(id), season: String(season), scope: "season", page: "0", size: String(BOARD_PAGE_SIZE) })}`);
      const [own, base] = await Promise.all([best(profile!.id), best(ppr!.id)]);
      return pointScale(own.content, base.content);
    },
    gcTime: 30 * 60_000,
  });
  return bandsFor(profile, scale.isError || !ppr ? null : scale.data);
}
