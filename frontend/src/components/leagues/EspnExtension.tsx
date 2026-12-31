"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { EXTENSION_PAGE, ExtensionError, findLeagues, notInstalled, readLeagues } from "@/lib/espnExtension";
import type { FoundLeague } from "@/lib/espnMessages";
import { record } from "@/lib/leagues";
import { useLeagues } from "@/lib/queries";
import { currentSeason } from "@/lib/season";
import type { League, LeagueSummary } from "@/lib/types";
import { PanelPart } from "@/components/ui/DetailPanel";
import { FormError } from "@/components/ui/FormError";
import { Select } from "@/components/ui/Select";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, LINK_QUIET } from "@/components/ui/buttons";
import { leagueError } from "./leagueError";
import { useLeagueAdded, useLeagueImported } from "./useLeagueImported";

/** One press for the leagues of whoever is signed in to ESPN here: private ones too, with nothing to save or paste. */
export function EspnExtension({ coming }: { coming: boolean }) {
  const find = useMutation({ mutationFn: () => findLeagues(currentSeason()) });
  const answer = useRef<HTMLDivElement>(null);
  const answered = find.isSuccess || find.isError;
  // In a narrow window the button is at the bottom, and the answer under it is out of sight.
  useEffect(() => {
    if (answered) answer.current?.scrollIntoView({ block: "nearest" });
  }, [answered]);
  return (
    <>
      <p className="mt-4 text-soft lap:mt-4 lap:text-note">
        We&rsquo;ll list the leagues you&rsquo;re in, private ones too, and you pick which to bring in. ESPN opens in another tab for a
        few seconds. We never see your password.
      </p>
      <button type="button" onClick={() => find.mutate()} disabled={coming || find.isPending} className={`mt-4 lap:mt-4 w-full ${BUTTON_PRIMARY}`}>
        {find.isPending ? "Looking on ESPN…" : "Connect ESPN"}
      </button>
      <div ref={answer} aria-live="polite" className="scroll-mb-24 md:scroll-mb-4">
        {find.isError ? (
          notInstalled(find.error) ? (
            <PanelPart>
              <GetExtension />
            </PanelPart>
          ) : (
            <div className="mt-4">
              <FormError>{leagueError(find.error, "espn")}</FormError>
            </div>
          )
        ) : (
          find.data && (
            <PanelPart>
              <PickLeagues key={find.submittedAt} found={find.data} />
            </PanelPart>
          )
        )}
      </div>
    </>
  );
}

/** What it is and what it can't do, for somebody who doesn't have it. */
export function GetExtension({ press = "Connect ESPN" }: { press?: string }) {
  return (
    <>
      <h3 className="type-name">You need our extension for that</h3>
      <p className="mt-1 text-soft lap:text-note">
        ESPN only shows a private league to its members, in their own browser. Our extension for Chrome and Edge reads it there,
        only when you press a button here. It can&rsquo;t see your password or your cookies.
      </p>
      <p className="mt-2 text-soft lap:text-note">
        It sends us only the leagues you pick: name, scoring, lineup spots, teams, records, rosters and schedule. It takes out
        real names first.{" "}
        <Link href="/privacy" className={`text-text lap:py-1 ${LINK_QUIET}`}>
          Privacy
        </Link>
      </p>
      <a href={EXTENSION_PAGE} target="_blank" rel="noopener noreferrer" className={`mt-3 ${BUTTON_SECONDARY}`}>
        Get the extension
      </a>
      <p className="mt-3 type-small text-soft">Once it&rsquo;s in, come back here and press {press} again.</p>
    </>
  );
}

const keyOf = ({ id, season }: { id: string; season: number }) => `${id}-${season}`;

/** The member's own copy of a league that was found. */
const ownCopy = (leagues: readonly LeagueSummary[] | undefined, { id, season }: FoundLeague) =>
  leagues?.find((league) => league.platform === "espn" && league.externalLeagueId === id && league.season === season);

/** Their leagues by name. They tick the ones they want, and say which team is theirs where we can't tell. */
export function PickLeagues({ found }: { found: readonly FoundLeague[] }) {
  const leagues = useLeagues(true);
  const added = useLeagueAdded();
  const imported = useLeagueImported();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(found.length === 1 ? [keyOf(found[0])] : []));
  const [teams, setTeams] = useState<Record<string, string>>(() => Object.fromEntries(found.map((league) => [keyOf(league), league.mine ?? ""])));
  const [missing, setMissing] = useState<string | null>(null);

  const bring = useMutation({
    mutationFn: async (wanted: readonly FoundLeague[]) => {
      const done = new Map<string, League>();
      const failed = new Map<string, unknown>();
      const files = await readLeagues(wanted);
      for (const [i, league] of wanted.entries()) {
        const [key, file] = [keyOf(league), files[i]];
        try {
          if (file instanceof ExtensionError) throw file;
          // One they have keeps the team they chose.
          const myTeamExternalId = ownCopy(leagues.data, league) ? null : teams[key];
          done.set(key, await api<League>("/api/v1/leagues/espn/file", { method: "POST", body: { myTeamExternalId, league: file.league } }));
        } catch (error) {
          failed.set(key, error);
        }
      }
      return { done, failed };
    },
    onSuccess: async ({ done, failed }) => {
      const [first] = done.values();
      if (first === undefined) return;
      if (failed.size === 0) return imported(first);
      // They stay here to read why, and the next press is only for the ones that failed.
      setTicked(new Set(failed.keys()));
      await added(first);
    },
  });

  const wanted = found.filter((league) => ticked.has(keyOf(league)));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const without = wanted.find((league) => !ownCopy(leagues.data, league) && teams[keyOf(league)] === "");
    setMissing(wanted.length === 0 ? "Pick a league first." : without ? `Pick your team in ${without.name} first.` : null);
    if (wanted.length > 0 && !without) bring.mutate(wanted);
  }

  const renamed = [...new Set(found.flatMap((league) => league.renamed))];
  return (
    <form onSubmit={submit}>
      <fieldset disabled={bring.isPending}>
        <legend className="type-name">Your leagues on ESPN</legend>
        <ul className="mt-1">
          {found.map((league) => {
            const key = keyOf(league);
            const own = ownCopy(leagues.data, league);
            const done = bring.data?.done.get(key);
            const failed = bring.data?.failed.get(key);
            return (
              <li key={key} className="border-b border-seam py-2 lap:py-1.5 last:border-b-0">
                <label className="flex min-h-[52px] lap:min-h-pair cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-[18px] lap:size-[15px] shrink-0"
                    checked={ticked.has(key)}
                    onChange={(e) => {
                      const next = new Set(ticked);
                      if (e.target.checked) next.add(key);
                      else next.delete(key);
                      setTicked(next);
                      setMissing(null);
                    }}
                  />
                  <span className="min-w-0">
                    <span className="type-name block break-words">{league.name}</span>
                    <span className="block type-small text-soft">
                      {league.teams.length} teams, {league.season}
                      {own && ". You have it already, so this brings it up to date."}
                    </span>
                  </span>
                </label>
                {ticked.has(key) && !own && (
                  <div className="mb-1.5 ml-[30px]">
                    <p aria-hidden className="mb-1.5 text-[15px] lap:text-note text-soft">
                      Your team
                    </p>
                    <Select
                      label={`Your team in ${league.name}`}
                      className="w-full"
                      value={teams[key]}
                      onChange={(e) => {
                        setTeams({ ...teams, [key]: e.target.value });
                        setMissing(null);
                      }}
                    >
                      <option value="">Pick a team</option>
                      {league.teams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}, {record(team.wins, team.losses, team.ties)}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                {done && (
                  <p className="ml-[30px] text-soft">
                    It&rsquo;s in.{" "}
                    <Link href={`/teams/${done.id}`} className={`inline-flex min-h-11 lap:min-h-press items-center text-text ${LINK_QUIET}`}>
                      Open it
                    </Link>
                  </p>
                )}
                {failed !== undefined && (
                  <div className="mb-1.5 ml-[30px]">
                    <FormError>{leagueError(failed, "espn")}</FormError>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
      {renamed.length > 0 && (
        <p className="mt-2 type-small text-soft">
          {renamed.length === 1 ? "One name had" : `${renamed.length} names had`} somebody&rsquo;s real name in{" "}
          {renamed.length === 1 ? "it, so it’s" : "them, so they’re"} written as {listed(renamed)}.
        </p>
      )}
      <button type="submit" disabled={bring.isPending} className={`mt-3 w-full ${BUTTON_SECONDARY}`}>
        {bring.isPending ? "Bringing them in…" : wanted.length < 2 ? "Bring it in" : `Bring in ${wanted.length} leagues`}
      </button>
      {(missing || bring.isError) && (
        <div className="mt-3">
          <FormError>{missing ?? leagueError(bring.error, "espn")}</FormError>
        </div>
      )}
    </form>
  );
}

const listed = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
