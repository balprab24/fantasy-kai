"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { leaguesHeadline } from "@/lib/headlines";
import { leagueListUnavailable, syncedAgo } from "@/lib/leagues";
import { currentSeason, seasons } from "@/lib/season";
import type { Discovery, League, LeagueSummary } from "@/lib/types";
import { DetailPanel, PanelPart } from "@/components/ui/DetailPanel";
import { FormError } from "@/components/ui/FormError";
import { PageHead } from "@/components/ui/PageHead";
import { SeasonSelect } from "@/components/ui/SeasonSelect";
import { SECTION_HEADING, Section } from "@/components/ui/Section";
import { Skeleton } from "@/components/ui/StatusMessage";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_LARGE, LINK_QUIET } from "@/components/ui/buttons";

/** The API's own pattern (`LeagueDtos.USERNAME`), so a bad name is caught before a request. */
const USERNAME = /^[A-Za-z0-9_]{1,40}$/;

/**
 * My Teams: the member's imported leagues, and connecting a Sleeper account
 * to bring one in. Discovery stores nothing; importing a league is a separate,
 * deliberate press per league.
 */
export default function TeamsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const leagues = useQuery({
    queryKey: ["leagues"],
    queryFn: () => api<LeagueSummary[]>("/api/v1/leagues"),
  });

  const [username, setUsername] = useState("");
  const [season, setSeason] = useState(currentSeason());
  const [formError, setFormError] = useState<string | null>(null);

  const discover = useMutation({
    mutationFn: (input: { username: string; season: number }) =>
      api<Discovery>("/api/v1/leagues/sleeper/discover", { method: "POST", body: input }),
    onMutate: () => setFormError(null),
  });

  const importLeague = useMutation({
    mutationFn: (input: { username: string; externalLeagueId: string; season: number }) =>
      api<League>("/api/v1/leagues", { method: "POST", body: { platform: "sleeper", ...input } }),
    onSuccess: async (league) => {
      queryClient.setQueryData(["league", league.id], league);
      void queryClient.invalidateQueries({ queryKey: ["streamers"] });
      await queryClient.invalidateQueries({ queryKey: ["leagues"] });
      await queryClient.invalidateQueries({ queryKey: ["profiles"] });
      router.push(`/teams/${league.id}`);
    },
  });

  function find(event: React.FormEvent) {
    event.preventDefault();
    const name = username.trim();
    if (!USERNAME.test(name)) {
      setFormError("A Sleeper username is letters, numbers and underscores, up to 40 of them.");
      return;
    }
    discover.mutate({ username: name, season });
  }

  const found = discover.data;
  const searched = discover.variables;
  const coming = leagueListUnavailable(leagues.error instanceof ApiError ? leagues.error.status : undefined);
  const state = leagues.isPending ? "loading" : coming ? "coming" : leagues.isError ? "failed" : "ready";

  return (
    <div className="page-width">
      <PageHead title={leaguesHeadline(state, leagues.data?.length ?? 0)}>
        Bring in a league and Fantasy Kai reads it the way the league does: its scoring becomes a ruleset you
        can rank with, and its lineup slots, rosters and schedule come with it. Sleeper for now; ESPN and Yahoo
        are next.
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
              No leagues yet. Find yours by your Sleeper username, then import the ones you want.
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
                    <span className="shrink-0 text-right type-small text-mute">Synced {syncedAgo(league.syncedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <DetailPanel label="Connect Sleeper">
          <h2 className={SECTION_HEADING}>Connect Sleeper</h2>
          <p className="mt-2.5 text-soft">
            Your username is all it takes. Sleeper&rsquo;s league data is public, so there is no password to give
            and nothing secret is kept.
          </p>
          <form onSubmit={find} className="mt-5">
            <fieldset aria-describedby={coming ? "league-coming" : undefined} disabled={coming} className="grid gap-3.5">
              <label className="block text-[15.5px] text-soft">
                Sleeper username
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={40}
                  aria-invalid={formError !== null}
                  aria-describedby={formError ? "connect-error" : undefined}
                  className={`mt-2 ${FIELD_LARGE}`}
                />
              </label>
              <div className="flex gap-2.5">
                <SeasonSelect value={season} options={seasons()} onChange={setSeason} className="w-28 shrink-0" />
                <button type="submit" disabled={discover.isPending} className={`flex-1 ${BUTTON_PRIMARY}`}>
                  {discover.isPending ? "Finding…" : "Find leagues"}
                </button>
              </div>
            </fieldset>
          </form>

          {(formError || discover.isError) && (
            <div id="connect-error" className="mt-4">
              <FormError>{formError ?? errorText(discover.error)}</FormError>
            </div>
          )}

          {found && searched && (
            <PanelPart>
              <p className="text-soft">
                {found.leagues.length === 0
                  ? `${found.displayName} has no ${searched.season} NFL leagues on Sleeper.`
                  : `${found.displayName}'s ${searched.season} leagues on Sleeper.`}
              </p>
              <ul className="mt-1">
                {found.leagues.map((league) => {
                  const importing =
                    importLeague.isPending && importLeague.variables?.externalLeagueId === league.externalLeagueId;
                  return (
                    <li key={league.externalLeagueId} className="flex min-h-[68px] items-center justify-between gap-5 border-b border-seam py-2 last:border-b-0">
                      <span className="min-w-0">
                        <span className="type-name block truncate">{league.name}</span>
                        <span className="block type-small text-soft">{league.numTeams} teams</span>
                      </span>
                      {league.importedLeagueId ? (
                        <Link href={`/teams/${league.importedLeagueId}`} className={`inline-flex min-h-11 shrink-0 items-center ${LINK_QUIET}`}>
                          Open
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={importLeague.isPending}
                          onClick={() =>
                            importLeague.mutate({
                              username: searched.username,
                              externalLeagueId: league.externalLeagueId,
                              season: searched.season,
                            })
                          }
                          className={`shrink-0 ${BUTTON_SECONDARY}`}
                        >
                          {importing ? "Importing…" : "Import"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {importLeague.isError && (
                <div className="mt-3">
                  <FormError>{errorText(importLeague.error)}</FormError>
                </div>
              )}
            </PanelPart>
          )}
        </DetailPanel>
      </div>
    </div>
  );
}

/** The API's own words when it sent some; it writes `detail` for a person. */
function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "Sleeper could not be reached. Try again in a moment.";
}
