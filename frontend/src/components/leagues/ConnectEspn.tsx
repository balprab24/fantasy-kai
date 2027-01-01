"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { type EspnFile, espnLeagueId, openEspnFile } from "@/lib/espn";
import { record } from "@/lib/leagues";
import { currentSeason, seasons } from "@/lib/season";
import type { League, LeaguePreview } from "@/lib/types";
import { useEspnExtension } from "@/lib/useEspnExtension";
import { PanelPart } from "@/components/ui/DetailPanel";
import { FormError } from "@/components/ui/FormError";
import { SeasonSelect } from "@/components/ui/SeasonSelect";
import { Select } from "@/components/ui/Select";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_LARGE, LINK_QUIET, TALL } from "@/components/ui/buttons";
import { EspnExtension } from "./EspnExtension";
import { EspnFileSteps } from "./EspnFileSteps";
import { leagueError } from "./leagueError";
import { useLeagueImported } from "./useLeagueImported";

/**
 * Finds an ESPN league by its link. ESPN shows a public one to everybody; for a private one the member saves its page
 * and gives us the file. Nothing is stored until they say which team is theirs and import it. Where our extension can be
 * installed it comes first, and this is the other way.
 */
export function ConnectEspn({ coming }: { coming: boolean }) {
  const extension = useEspnExtension();
  const [link, setLink] = useState("");
  const [season, setSeason] = useState(currentSeason());
  const [formError, setFormError] = useState<string | null>(null);

  const find = useMutation({
    mutationFn: (input: { league: string; season: number }) =>
      api<LeaguePreview>("/api/v1/leagues/espn/preview", { method: "POST", body: input }),
  });
  const open = useMutation({
    mutationFn: async (chosen: File) => {
      const file = await openEspnFile(chosen);
      const preview = await api<LeaguePreview>("/api/v1/leagues/espn/file/preview", {
        method: "POST",
        body: { league: file.league },
      });
      return { file, preview };
    },
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const league = espnLeagueId(link);
    open.reset();
    if (league === null) {
      find.reset();
      setFormError("Paste the link to your league from ESPN’s site, or the league’s number.");
      return;
    }
    setFormError(null);
    find.mutate({ league, season });
  }

  const searched = find.variables;
  const isPrivate = find.error instanceof ApiError && find.error.status === 403;
  const failed = formError ?? (find.isError && !isPrivate ? leagueError(find.error, "espn") : null);

  return (
    <>
      {extension && <EspnExtension coming={coming} />}
      <p className={extension ? "mt-6 border-t border-seam pt-5 text-soft lap:mt-5 lap:pt-4 lap:text-note" : "mt-4 text-soft lap:mt-4 lap:text-note"}>
        {extension ? "Or paste" : "Paste"} the link to your league. If it&rsquo;s private, we&rsquo;ll show you how to bring it in
        with a file. There&rsquo;s no password to give.
      </p>
      <form onSubmit={submit} className="mt-5 lap:mt-4">
        <fieldset aria-describedby={coming ? "league-coming" : undefined} disabled={coming} className="grid gap-3.5 lap:gap-3">
          <label className="block text-[15.5px] lap:text-note text-soft">
            ESPN league link
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={500}
              placeholder="fantasy.espn.com/football/…"
              aria-invalid={formError !== null}
              aria-describedby={failed ? "espn-error" : undefined}
              className={`mt-2 lap:mt-1.5 ${FIELD_LARGE}`}
            />
          </label>
          <div className="flex gap-2.5">
            <SeasonSelect value={season} options={seasons()} onChange={setSeason} className="w-28 lap:w-24 shrink-0" />
            <button type="submit" disabled={find.isPending} className={`flex-1 ${extension ? BUTTON_SECONDARY : BUTTON_PRIMARY}`}>
              {find.isPending ? "Finding…" : "Find league"}
            </button>
          </div>
        </fieldset>
      </form>

      {failed && (
        <div id="espn-error" className="mt-4">
          <FormError>{failed}</FormError>
        </div>
      )}

      <div aria-live="polite">
        {open.data ? (
          <PanelPart>
            <PickTeam key={open.submittedAt} preview={open.data.preview} file={open.data.file} />
            <button type="button" onClick={() => open.reset()} className={`mt-2 ${TALL} text-soft ${LINK_QUIET}`}>
              Choose another file
            </button>
          </PanelPart>
        ) : isPrivate && searched ? (
          <PanelPart>
            <h3 className="type-name">This league is private</h3>
            <p className="mt-1 text-soft">
              ESPN only shows it to its members. {extension && "Connect ESPN, above, brings it in with one press. Or "}
              {extension ? "you" : "You"} can save it yourself and give us the file.
            </p>
            <EspnFileSteps
              externalLeagueId={searched.league}
              season={searched.season}
              reading={open.isPending}
              error={open.isError ? leagueError(open.error, "espn") : null}
              onFile={(file) => open.mutate(file)}
            />
          </PanelPart>
        ) : find.data ? (
          <PanelPart>
            <PickTeam key={find.submittedAt} preview={find.data} file={null} />
          </PanelPart>
        ) : null}
      </div>
    </>
  );
}

/** The league that was found, and the one thing we can't tell from it: which team is the member's. */
function PickTeam({ preview, file }: { preview: LeaguePreview; file: EspnFile | null }) {
  const imported = useLeagueImported();
  const [team, setTeam] = useState("");
  const [missing, setMissing] = useState(false);
  const importLeague = useMutation({
    mutationFn: (myTeamExternalId: string | null) =>
      file
        ? api<League>("/api/v1/leagues/espn/file", { method: "POST", body: { myTeamExternalId, league: file.league } })
        : api<League>("/api/v1/leagues/espn", {
            method: "POST",
            body: { league: preview.externalLeagueId, season: preview.season, myTeamExternalId },
          }),
    onSuccess: imported,
  });
  const already = preview.importedLeagueId !== null;
  const importing = importLeague.isPending;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setMissing(!already && team === "");
    if (already) importLeague.mutate(null); // keeps the team they chose
    else if (team !== "") importLeague.mutate(team);
  }

  return (
    <>
      <h3 className="type-name break-words">{preview.name}</h3>
      <p className="type-small text-soft">
        {preview.numTeams} teams, {preview.season}
      </p>
      {already && !file ? (
        <p className="mt-3 text-soft">
          You already have this league.{" "}
          <Link href={`/teams/${preview.importedLeagueId}`} className={`inline-flex min-h-11 lap:min-h-press items-center text-text ${LINK_QUIET}`}>
            Open it
          </Link>
        </p>
      ) : (
        <form onSubmit={submit} className="mt-3 grid gap-3">
          {already ? (
            <p className="text-soft">You already have this league. This file brings it up to date.</p>
          ) : (
            <div>
              <p aria-hidden className="mb-2 text-[15.5px] text-soft lap:mb-1 lap:text-note">
                Which team is yours?
              </p>
              <Select
                label="Which team is yours?"
                className="w-full"
                value={team}
                onChange={(e) => {
                  setTeam(e.target.value);
                  setMissing(false);
                }}
              >
                <option value="">Pick a team</option>
                {preview.teams.map((t) => (
                  // As their own file has it: what was sent may be the name without the person in it.
                  <option key={t.externalTeamId} value={t.externalTeamId}>
                    {file?.teamNames.get(t.externalTeamId) ?? t.name}, {record(t.wins, t.losses, t.ties)}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {file && file.replaced.length > 0 && <Replaced names={file.replaced} />}
          <button type="submit" disabled={importing} className={`${BUTTON_SECONDARY} w-full`}>
            {already ? (importing ? "Updating…" : "Update it") : importing ? "Importing…" : "Import"}
          </button>
          {(missing || importLeague.isError) && (
            <FormError>{missing ? "Pick your team first." : leagueError(importLeague.error, "espn")}</FormError>
          )}
        </form>
      )}
    </>
  );
}

/** Names that will look different once they are in, and why. */
function Replaced({ names }: { names: EspnFile["replaced"] }) {
  return (
    <div className="type-small text-soft">
      <p>
        {names.length === 1 ? "One name here has" : `${names.length} names here have`} somebody&rsquo;s real name in{" "}
        {names.length === 1 ? "it, so it’s" : "them, so they’re"} saved as something else:
      </p>
      <ul className="mt-1">
        {names.map(({ from, to }) => (
          <li key={to} className="break-words">
            {from} becomes {to}
          </li>
        ))}
      </ul>
    </div>
  );
}
