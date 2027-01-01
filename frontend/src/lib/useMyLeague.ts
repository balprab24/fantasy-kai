"use client";

import { ApiError } from "./api";
import { leaguesOf } from "./injuries";
import { leagueListUnavailable } from "./leagues";
import { useLeague, useLeagues } from "./queries";

/**
 * The member's league in a season, with its rosters: the one they chose, else the first. `season` is null until the
 * page knows it. A page shows whose players are whose with this and works without it, so each way of having none is
 * told apart: still coming, failed, not open to this account yet, or no league connected.
 */
export function useMyLeague(season: number | null, chosen: number | null) {
  const leagues = useLeagues(season !== null);
  const { mine: choices, current } = leaguesOf(leagues.data ?? [], season ?? 0, chosen);
  const league = useLeague(current?.id ?? null);
  const unavailable = leagueListUnavailable(leagues.error instanceof ApiError ? leagues.error.status : undefined);
  return {
    /** Every league of theirs this season. */
    choices,
    current,
    league: league.data ?? null,
    pending: leagues.isPending || (current !== null && league.isPending),
    unavailable,
    failed: (leagues.isError && !unavailable) || league.isError,
    retry: () => void (leagues.isError ? leagues.refetch() : league.refetch()),
  };
}
