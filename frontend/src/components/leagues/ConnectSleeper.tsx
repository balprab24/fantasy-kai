"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { currentSeason, seasons } from "@/lib/season";
import type { Discovery, League } from "@/lib/types";
import { PanelPart } from "@/components/ui/DetailPanel";
import { FormError } from "@/components/ui/FormError";
import { SeasonSelect } from "@/components/ui/SeasonSelect";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_LARGE, LINK_QUIET } from "@/components/ui/buttons";
import { leagueError } from "./leagueError";
import { useLeagueImported } from "./useLeagueImported";

/** The API's own pattern (`LeagueDtos.USERNAME`), so a bad name is caught before a request. */
const USERNAME = /^[A-Za-z0-9_]{1,40}$/;

/**
 * Finds a Sleeper account's leagues by its username. Discovery stores nothing; importing a league is a
 * separate, deliberate press per league.
 */
export function ConnectSleeper({ coming }: { coming: boolean }) {
  const imported = useLeagueImported();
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
    onSuccess: imported,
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

  return (
    <>
      <p className="mt-4 text-soft lap:mt-4 lap:text-note">
        Your username is all it takes. Sleeper&rsquo;s league data is public, so there is no password to give
        and nothing secret is kept.
      </p>
      <form onSubmit={find} className="mt-5 lap:mt-4">
        <fieldset aria-describedby={coming ? "league-coming" : undefined} disabled={coming} className="grid gap-3.5 lap:gap-3">
          <label className="block text-[15.5px] lap:text-note text-soft">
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
              className={`mt-2 lap:mt-1.5 ${FIELD_LARGE}`}
            />
          </label>
          <div className="flex gap-2.5">
            <SeasonSelect value={season} options={seasons()} onChange={setSeason} className="w-28 lap:w-24 shrink-0" />
            <button type="submit" disabled={discover.isPending} className={`flex-1 ${BUTTON_PRIMARY}`}>
              {discover.isPending ? "Finding…" : "Find leagues"}
            </button>
          </div>
        </fieldset>
      </form>

      {(formError || discover.isError) && (
        <div id="connect-error" className="mt-4">
          <FormError>{formError ?? leagueError(discover.error, "sleeper")}</FormError>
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
                <li key={league.externalLeagueId} className="flex min-h-[68px] items-center justify-between gap-5 border-b border-seam py-2 lap:min-h-pair lap:py-1 last:border-b-0">
                  <span className="min-w-0">
                    <span className="type-name block truncate">{league.name}</span>
                    <span className="block type-small text-soft">{league.numTeams} teams</span>
                  </span>
                  {league.importedLeagueId ? (
                    <Link href={`/teams/${league.importedLeagueId}`} className={`inline-flex min-h-11 lap:min-h-press shrink-0 items-center ${LINK_QUIET}`}>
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
              <FormError>{leagueError(importLeague.error, "sleeper")}</FormError>
            </div>
          )}
        </PanelPart>
      )}
    </>
  );
}
