"use client";

import Link from "next/link";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { EspnFileError, openEspnFile, type EspnFile } from "@/lib/espn";
import { ExtensionError, notInstalled, readLeague } from "@/lib/espnExtension";
import { rememberLeague } from "@/lib/lastLeague";
import { VIEWS, pageHint, viewPath, type ViewSegment } from "@/lib/leaguePages";
import { syncedAgo } from "@/lib/leagues";
import { useLeague, useLeaguePage, useLeagues, usePointBands } from "@/lib/queries";
import type { League } from "@/lib/types";
import { useEspnExtension } from "@/lib/useEspnExtension";
import { Icon, type IconName } from "../ui/Icon";
import { AboutButton } from "../ui/About";
import { FormError } from "../ui/FormError";
import { ListSkeleton } from "../ui/ListTable";
import { Modal } from "../ui/Modal";
import { PageBar } from "../ui/PageBar";
import { Select } from "../ui/Select";
import { LIST_PAGE } from "../ui/SidePanel";
import { StatusMessage } from "../ui/StatusMessage";
import { ViewTabs } from "../ui/ViewTabs";
import { BUTTON_SECONDARY, LINK_QUIET } from "../ui/buttons";
import { GetExtension } from "./EspnExtension";
import { EspnFileSteps } from "./EspnFileSteps";
import { LeagueContext } from "./LeagueContext";
import { LeagueSettings } from "./LeagueSettings";
import { leagueError } from "./leagueError";
import { StageNote } from "./parts";

/** In the bar: words from md, and on a phone the drawing alone, the width of a thumb. */
const BAR_BUTTON = `${BUTTON_SECONDARY} max-md:size-11 max-md:px-0 md:h-10 touch:h-11 md:px-3 lg:px-3.5 md:text-[15px]`;

/** What the button that reads a league again says. One press is enough where our extension can be had; without, a file is. */
export function updateWords({ fromFile, extension, updating }: { fromFile: boolean; extension: boolean; updating: boolean }): string {
  if (fromFile && !extension) return "Upload a new file";
  if (fromFile) return updating ? "Updating…" : "Update";
  return updating ? "Syncing…" : "Sync now";
}

function BarWords({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <>
      <Icon name={icon} size={20} className="md:hidden" />
      <span className="max-md:sr-only">{children}</span>
    </>
  );
}

/**
 * The frame round a league's four views: which league, which view, reading it again, and its settings. It stays as it is
 * from one view to the next, so only what is under it loads.
 *
 * The view comes from the frame's own place in the route and not from the address: with a player open over the page, the
 * address is his (docs/development.md).
 */
export function LeagueShell({ id, children }: { id: number; children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const segment = useSelectedLayoutSegment() as ViewSegment;
  const league = useLeague(id);
  const leagues = useLeagues(true);
  const data = league.data;
  const bands = usePointBands(data?.scoringProfileId ?? null);
  // What the line beside the name says. The view under it asks the same thing, so it is asked once.
  const table = useLeaguePage(id, "table", league.isSuccess);
  const matchup = useLeaguePage(id, "matchup", segment === "matchup" && data?.myTeamExternalId != null);
  const [open, setOpen] = useState<"settings" | "file" | null>(null);
  const extension = useEspnExtension();

  useEffect(() => {
    if (data) rememberLeague(data.id);
  }, [data]);

  const store = (updated: League) => {
    queryClient.setQueryData(["league", updated.id], updated);
    void queryClient.invalidateQueries({ queryKey: ["league-page", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["league-needs", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["leagues"] });
    // Who is free, and which picks are theirs.
    void queryClient.invalidateQueries({ queryKey: ["streamers"] });
  };
  const storeAll = (updated: League) => {
    store(updated);
    void queryClient.invalidateQueries({ queryKey: ["profiles"] });
  };

  /** A league only its members can see, as this member has it now. */
  const storeFile = async (file: EspnFile) => {
    if (file.externalLeagueId !== data?.externalLeagueId || file.season !== data.season) {
      throw new EspnFileError("That file is another league, or another season of this one.");
    }
    return api<League>("/api/v1/leagues/espn/file", { method: "POST", body: { myTeamExternalId: null, league: file.league } });
  };
  const storedFile = (updated: League) => {
    storeAll(updated);
    sync.reset();
    setOpen(null);
  };

  const sync = useMutation({
    mutationFn: () => api<League>(`/api/v1/leagues/${id}/sync`, { method: "POST" }),
    onSuccess: storeAll,
    onError: (error) => {
      // The platform showed it to everybody and no longer does: only its members have it now.
      if (error instanceof ApiError && error.status === 403) askMember();
    },
  });
  const wentPrivate = sync.error instanceof ApiError && sync.error.status === 403;

  // An ESPN league nobody but its members can see: our extension reads it as them, in one press.
  const read = useMutation({
    mutationFn: async ({ externalLeagueId: league, season }: League) => storeFile(await readLeague({ id: league, season })),
    onSuccess: storedFile,
    // Without the extension, or when it can't: the file is the other way.
    onError: (error) => {
      if (error instanceof ExtensionError) setOpen("file");
    },
  });

  // Or they save its page again, and we read the file.
  const upload = useMutation({
    mutationFn: async (chosen: File) => storeFile(await openEspnFile(chosen)),
    onSuccess: storedFile,
  });

  const askMember = () => {
    upload.reset();
    read.reset();
    if (!extension || !data) return setOpen("file");
    setOpen(null);
    read.mutate(data);
  };

  const chooseTeam = useMutation({
    mutationFn: (externalTeamId: string) => api<League>(`/api/v1/leagues/${id}/my-team`, { method: "PUT", body: { externalTeamId } }),
    onSuccess: store,
  });

  if (league.isError) {
    const gone = league.error instanceof ApiError && (league.error.status === 404 || league.error.status === 400);
    return (
      <div className="page-width">
        {gone ? (
          // Either message is all the page has to say, so its title is the page's h1.
          <StatusMessage tone="info" title="No such league" heading="h1">
            It may have been removed.{" "}
            <Link href="/teams/add" className={`max-md:py-[11px] lap:py-[3.5px] ${LINK_QUIET}`}>
              See your leagues
            </Link>
            .
          </StatusMessage>
        ) : (
          <StatusMessage tone="error" title="The league didn’t load" heading="h1" action={{ label: "Try again", onClick: () => void league.refetch() }}>
            {league.error instanceof ApiError ? league.error.message : "Check your connection, then try again."}
          </StatusMessage>
        )}
      </div>
    );
  }

  const fromFile = data?.fromFile ?? false;
  const update = () => (fromFile ? askMember() : sync.mutate());
  const updating = sync.isPending || read.isPending;
  const updateLabel = updateWords({ fromFile, extension, updating });
  // The banner asks for the same thing, with the reason. Then its button is the only one.
  const behind = table.data?.stage.mine === "NOT_LOADED" ? table.data.stage : null;
  const hint = data && pageHint(segment, table.data?.stage ?? null, matchup.data ?? null);
  // Until the list is in, the one that is open is on it.
  const choices = leagues.data ?? (data ? [data] : []);
  const current = VIEWS.find((view) => view.segment === segment) ?? VIEWS[0];

  return (
    <div className={LIST_PAGE}>
      <PageBar title="My Teams">
        <Select
          label="League"
          className="max-md:w-0 max-md:flex-1 md:w-[270px] md:[&>select]:h-10 touch:[&>select]:h-11 lap:w-[210px] lap:full:w-[250px] lap:[&>select]:h-control"
          value={id}
          disabled={!data}
          onChange={(e) => router.push(viewPath(Number(e.target.value), segment))}
        >
          {!data && <option value={id}>Your league…</option>}
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.name}, {choice.numTeams} teams{choices.some((other) => other.season !== choice.season) ? `, ${choice.season}` : ""}
            </option>
          ))}
        </Select>
        <ViewTabs
          label="Views of this league"
          className="max-md:order-2"
          views={VIEWS.map((view) => ({ label: view.label, href: viewPath(id, view.segment), current: view === current }))}
        />
        <div className="flex min-w-0 items-center gap-x-1 max-md:order-3 max-full:basis-full md:max-full:order-2 full:flex-1 lap:gap-x-[7px] lap:wide:order-none lap:wide:flex-1 lap:wide:basis-0 lap:full:gap-x-4">
          <AboutButton />
          <p className="min-w-0 text-[15px] leading-5 text-soft lap:text-note lap:leading-[1.3]">
            {data && hint && (
              <>
                <span className="max-full:hidden">{hint}</span> {fromFile ? "Updated" : "Synced"} {syncedAgo(data.syncedAt)}.
              </>
            )}
          </p>
        </div>
        <div className="flex gap-2 max-md:order-1 md:order-1 md:ml-auto lap:gap-1.5">
          {!behind && (
            // Its place is kept until we know, so it doesn't come and go.
            <button type="button" onClick={update} disabled={!data || updating} className={`${BAR_BUTTON} ${table.isPending ? "invisible" : ""}`}>
              <BarWords icon={fromFile && !extension ? "upload" : "refresh"}>{updateLabel}</BarWords>
            </button>
          )}
          <button type="button" onClick={() => setOpen("settings")} disabled={!data} className={BAR_BUTTON}>
            <BarWords icon="settings">Settings</BarWords>
          </button>
          <Link href="/teams/add" className={BAR_BUTTON}>
            <BarWords icon="plus">Add a league</BarWords>
          </Link>
        </div>
      </PageBar>
      {[sync.isError && !wentPrivate ? sync.error : null, read.error instanceof ExtensionError ? null : read.error, chooseTeam.error].map(
        (error, i) =>
          error && (
            <div key={i} className="pb-3 lap:pb-2">
              <FormError>{leagueError(error, data?.platform ?? "espn")}</FormError>
            </div>
          ),
      )}
      {data ? (
        <LeagueContext value={{ id, league: data, bands, chooseTeam: (team) => chooseTeam.mutate(team), choosing: chooseTeam.isPending, hint }}>
          {behind && (
            <StageNote stage={behind}>
              <button type="button" onClick={update} disabled={updating} className={BUTTON_SECONDARY}>
                {updateLabel}
              </button>
            </StageNote>
          )}
          {children}
          {open === "settings" && <LeagueSettings onClose={() => setOpen(null)} />}
          {open === "file" && (
            <Modal title={read.error ? "Update this league" : "Upload a new file"} onClose={() => setOpen(null)}>
              {read.error ? (
                <div className="mt-4 border-b border-seam pb-5 lap:mt-3 lap:pb-4">
                  {notInstalled(read.error) ? <GetExtension press="Update" /> : <FormError>{leagueError(read.error, "espn")}</FormError>}
                  <button type="button" onClick={askMember} className={`mt-3 ${BUTTON_SECONDARY}`}>
                    Try again
                  </button>
                </div>
              ) : (
                wentPrivate && <p className="mt-3 text-soft">ESPN only shows this league to its members now. Save it yourself and give us the file.</p>
              )}
              {read.error && <p className="mt-4 text-soft">Or save the league yourself and give us the file.</p>}
              <EspnFileSteps
                externalLeagueId={data.externalLeagueId}
                season={data.season}
                reading={upload.isPending}
                error={upload.isError ? leagueError(upload.error, data.platform) : null}
                onFile={(file) => upload.mutate(file)}
              />
            </Modal>
          )}
        </LeagueContext>
      ) : (
        <ListSkeleton />
      )}
    </div>
  );
}
