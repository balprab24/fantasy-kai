"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { League } from "@/lib/types";

/** After an import: everything that lists leagues or rulesets asks again, and the member goes to the league. */
export function useLeagueImported() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return async (league: League) => {
    queryClient.setQueryData(["league", league.id], league);
    void queryClient.invalidateQueries({ queryKey: ["streamers"] });
    await queryClient.invalidateQueries({ queryKey: ["leagues"] });
    await queryClient.invalidateQueries({ queryKey: ["profiles"] });
    router.push(`/teams/${league.id}`);
  };
}
