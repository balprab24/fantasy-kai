"use client";

import Link from "next/link";
import { ApiError } from "@/lib/api";
import { leaguesHeadline } from "@/lib/headlines";
import { leagueListUnavailable, syncedAgo } from "@/lib/leagues";
import { useLeagues } from "@/lib/queries";
import { AFTER_NAME, NAME_ALONE, ONE_LINE } from "../ui/ListTable";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Skeleton } from "../ui/StatusMessage";
import { LINK_QUIET, TALL } from "../ui/buttons";
import { ConnectLeague } from "./ConnectLeague";

/** The member's imported leagues, and bringing one in from Sleeper or ESPN: what My Teams is until there is a league. */
export function Leagues() {
  const leagues = useLeagues(true);
  const coming = leagueListUnavailable(leagues.error instanceof ApiError ? leagues.error.status : undefined);
  const state = leagues.isPending ? "loading" : coming ? "coming" : leagues.isError ? "failed" : "ready";

  return (
    <div className="page-width">
      <PageHead title={leaguesHeadline(state, leagues.data?.length ?? 0)}>
        Bring in a league and Fantasy Kai reads it the way the league does: its scoring becomes a ruleset you
        can rank with, and its lineup slots, rosters and schedule come with it. Sleeper and ESPN for now; Yahoo is
        next.
      </PageHead>

      <div className="mt-9 grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-12 md:mt-14 lg:grid-cols-[minmax(0,1fr)_440px] lap:mt-4 lap:gap-x-gap lap:gap-y-6 lap:lg:grid-cols-[minmax(0,1fr)_var(--spacing-panel-team)]">
        <Section title="Your leagues">
          {leagues.isPending ? (
            Array.from({ length: 2 }, (_, i) => (
              <div key={i} className="flex h-[73px] lap:h-row items-center border-b border-line">
                <Skeleton className="h-10 lap:h-5 w-64 max-w-full" />
              </div>
            ))
          ) : coming ? (
            <p id="league-coming" role="status" className="py-5 lap:py-3 text-soft">
              League import is coming to your account shortly
            </p>
          ) : leagues.isError ? (
            <div role="alert" className="py-5 lap:py-3 text-soft">
              Your leagues could not be loaded.{" "}
              <button type="button" onClick={() => leagues.refetch()} className={`${TALL} text-text ${LINK_QUIET}`}>
                Try again
              </button>
            </div>
          ) : leagues.data.length === 0 ? (
            <p className="max-w-[44em] py-5 lap:py-3 text-soft">
              No leagues yet. Find yours on Sleeper by your username, or on ESPN by its link.
            </p>
          ) : (
            <ul>
              {leagues.data.map((league) => (
                <li key={league.id} className="border-b border-line">
                  <Link
                    href={`/teams/${league.id}`}
                    className="-mx-3 flex min-h-[72px] items-center justify-between gap-6 rounded-row px-3 py-2.5 lap:min-h-row lap:rounded-control lap:py-1 hover:transition-colors hover:bg-board active:bg-raise"
                  >
                    <span className={ONE_LINE}>
                      <span title={league.name} className={`type-name block ${NAME_ALONE}`}>{league.name}</span>
                      <span className={`block type-small text-soft ${AFTER_NAME}`}>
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
