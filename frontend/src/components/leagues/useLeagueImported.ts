"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { League } from "@/lib/types";

/** After an import: everything that lists leagues or rulesets asks again. */
export function useLeagueAdded() {
  const queryClient = useQueryClient();
  return async (league: League) => {
    queryClient.setQueryData(["league", league.id], league);
    // One we had already: its pages are from before.
    void queryClient.invalidateQueries({ queryKey: ["league-page", league.id] });
    void queryClient.invalidateQueries({ queryKey: ["streamers"] });
    await queryClient.invalidateQueries({ queryKey: ["leagues"] });
    await queryClient.invalidateQueries({ queryKey: ["profiles"] });
  };
}

/** The same, and the member goes to the league. */
export function useLeagueImported() {
  const router = useRouter();
  const added = useLeagueAdded();
  return async (league: League) => {
    await added(league);
    router.push(`/teams/${league.id}`);
  };
}
