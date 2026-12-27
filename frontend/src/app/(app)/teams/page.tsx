"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { leaguesHeadline } from "@/lib/headlines";
import { leagueListUnavailable, syncedAgo } from "@/lib/leagues";
import type { LeagueSummary } from "@/lib/types";
import { ConnectLeague } from "@/components/leagues/ConnectLeague";
import { PageHead } from "@/components/ui/PageHead";
import { Section } from "@/components/ui/Section";
import { Skeleton } from "@/components/ui/StatusMessage";
import { LINK_QUIET } from "@/components/ui/buttons";

/** My Teams: the member's imported leagues, and bringing one in from Sleeper or ESPN. */
export default function TeamsPage() {
  const leagues = useQuery({
    queryKey: ["leagues"],
    queryFn: () => api<LeagueSummary[]>("/api/v1/leagues"),
  });

  const coming = leagueListUnavailable(leagues.error instanceof ApiError ? leagues.error.status : undefined);
  const state = leagues.isPending ? "loading" : coming ? "coming" : leagues.isError ? "failed" : "ready";

  return (
    <div className="page-width">
      <PageHead title={leaguesHeadline(state, leagues.data?.length ?? 0)}>
        Bring in a league and Fantasy Kai reads it the way the league does: its scoring becomes a ruleset you
        can rank with, and its lineup slots, rosters and schedule come with it. Sleeper and ESPN for now; Yahoo is
        next.
      </PageHead>

      <div className="mt-9 grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-12 md:mt-14 lg:grid-cols-[minmax(0,1fr)_440px]">
        <Section title="Your leagues">
          {leagues.isPending ? (
            Array.from({ length: 2 }, (_, i) => (
              <div key={i} className="flex h-[73px] items-center border-b border-line">
                <Skeleton className="h-10 w-64 max-w-full" />
              </div>
            ))
          ) : coming ? (
            <p id="league-coming" role="status" className="py-5 text-soft">
              League import is coming to your account shortly
            </p>
          ) : leagues.isError ? (
            <div role="alert" className="py-5 text-soft">
              Your leagues could not be loaded.{" "}
              <button type="button" onClick={() => leagues.refetch()} className={`min-h-11 text-text ${LINK_QUIET}`}>
                Try again
              </button>
            </div>
          ) : leagues.data.length === 0 ? (
            <p className="max-w-[44em] py-5 text-soft">
              No leagues yet. Find yours on Sleeper by your username, or on ESPN by its link.
            </p>
          ) : (
            <ul>
              {leagues.data.map((league) => (
                <li key={league.id} className="border-b border-line">
                  <Link
                    href={`/teams/${league.id}`}
                    className="-mx-3 flex min-h-[72px] items-center justify-between gap-6 rounded-row px-3 py-2.5 hover:transition-colors hover:bg-hover active:bg-board"
                  >
                    <span className="min-w-0">
                      <span className="type-name block truncate">{league.name}</span>
                      <span className="block type-small text-soft">
                        {league.myTeamName ? `${league.myTeamName}, ` : ""}
                        {league.numTeams} teams, {league.season}
                      </span>
                    </span>
                    <span className="shrink-0 text-right type-small text-mute">
                      {league.platform === "espn" ? "Updated" : "Synced"} {syncedAgo(league.syncedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <ConnectLeague coming={coming} />
      </div>
    </div>
  );
}
