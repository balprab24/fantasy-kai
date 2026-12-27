"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { EspnFileError, openEspnFile } from "@/lib/espn";
import {
  lineupSentence,
  perWeek,
  platformName,
  record,
  signedDiff,
  slotLabel,
  slotOrder,
  spotName,
  syncedAgo,
  unmodeledNotices,
  weakestSlot,
  weekSpan,
} from "@/lib/leagues";
import { teamHeadline } from "@/lib/headlines";
import { positionHue } from "@/lib/positions";
import { useProfiles } from "@/lib/queries";
import type { League, LeagueTeam, PlayerOutlook, RosterSpot, TeamNeedsView } from "@/lib/types";
import { rememberProfile } from "@/lib/weekProfile";
import { EspnFileSteps } from "@/components/leagues/EspnFileSteps";
import { leagueError } from "@/components/leagues/leagueError";
import { Beam } from "@/components/ui/Beam";
import { DetailPanel } from "@/components/ui/DetailPanel";
import { FormError } from "@/components/ui/FormError";
import { Icon } from "@/components/ui/Icon";
import { PageHead } from "@/components/ui/PageHead";
import { PosLabel } from "@/components/ui/PosLabel";
import { SECTION_HEADING, Section } from "@/components/ui/Section";
import { Select } from "@/components/ui/Select";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { BUTTON_SECONDARY, LINK_QUIET } from "@/components/ui/buttons";

const TYPE: Record<League["leagueType"], string> = {
  REDRAFT: "redraft",
  KEEPER: "keeper",
  DYNASTY: "dynasty",
  UNKNOWN: "league type unknown",
};

/**
 * One imported league: where the member's team stands, its roster by lineup
 * slot, where it is short, how the league scores and what of that Fantasy Kai
 * cannot model, the standings and the schedule still to play. The platform's
 * own points are not stored; the ones here are ours, computed on read from the
 * league's ruleset (plan S2).
 */
export default function LeaguePage({ params }: { params: Promise<{ id: string }> }) {
  // Not useParams(): with a player open over this page the URL is his, and it would answer with his id.
  const { id } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const profiles = useProfiles();
  const league = useQuery({
    queryKey: ["league", Number(id)],
    queryFn: () => api<League>(`/api/v1/leagues/${encodeURIComponent(id)}`),
  });
  const [confirming, setConfirming] = useState(false);
  // Computed on read from the league's own ruleset (plan S2); nothing to ask for without a team.
  const needs = useQuery({
    queryKey: ["league-needs", Number(id)],
    queryFn: () => api<TeamNeedsView>(`/api/v1/leagues/${encodeURIComponent(id)}/needs`),
    enabled: league.isSuccess && league.data.myTeamExternalId !== null,
    retry: false,
  });

  const store = (updated: League) => {
    queryClient.setQueryData(["league", updated.id], updated);
    void queryClient.invalidateQueries({ queryKey: ["leagues"] });
    void queryClient.invalidateQueries({ queryKey: ["league-needs", updated.id] });
    // Who is free, and which picks are theirs.
    void queryClient.invalidateQueries({ queryKey: ["streamers"] });
  };

  const sync = useMutation({
    mutationFn: () => api<League>(`/api/v1/leagues/${encodeURIComponent(id)}/sync`, { method: "POST" }),
    onSuccess: (updated) => {
      store(updated);
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
    },
  });

  // An ESPN league nobody but its members can see: they save its page again, and we read the file.
  const upload = useMutation({
    mutationFn: async (chosen: File) => {
      const file = await openEspnFile(chosen);
      if (file.externalLeagueId !== league.data?.externalLeagueId || file.season !== league.data.season) {
        throw new EspnFileError("That file is another league, or another season of this one.");
      }
      return api<League>("/api/v1/leagues/espn/file", { method: "POST", body: { myTeamExternalId: null, league: file.league } });
    },
    onSuccess: (updated) => {
      store(updated);
      sync.reset();
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
    },
  });

  const chooseTeam = useMutation({
    mutationFn: (externalTeamId: string) =>
      api<League>(`/api/v1/leagues/${encodeURIComponent(id)}/my-team`, { method: "PUT", body: { externalTeamId } }),
    onSuccess: store,
  });

  const remove = useMutation({
    mutationFn: () => api<void>(`/api/v1/leagues/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ["league", Number(id)] });
      await queryClient.invalidateQueries({ queryKey: ["leagues"] });
      await queryClient.invalidateQueries({ queryKey: ["profiles"] });
      router.push("/teams");
    },
  });

  return (
    <div className="page-width md:pt-4">
      <Link href="/teams" className="-ml-1 inline-flex h-11 items-center gap-1.5 pr-3 text-[16px] text-soft hover:transition-colors hover:text-lit">
        <Icon name="chevronLeft" size={18} />
        My Teams
      </Link>

      {league.isPending ? (
        <div role="status" aria-label="Loading the league">
          <Skeleton className="mt-3 h-[132px] md:mt-7 md:h-[108px]" />
          <Skeleton className="mt-9 h-80 md:mt-14" />
        </div>
      ) : league.isError ? (
        // Either message replaces the whole page, so its title is the page's h1.
        league.error instanceof ApiError && league.error.status === 404 ? (
          <StatusMessage tone="info" title="No such league" heading="h1">
            It may have been removed. <Link href="/teams" className={LINK_QUIET}>Back to your leagues</Link>.
          </StatusMessage>
        ) : (
          <StatusMessage tone="error" title="The league could not be loaded" heading="h1" action={{ label: "Try again", onClick: () => league.refetch() }}>
            {league.error instanceof ApiError ? league.error.message : "Check the API is running."}
          </StatusMessage>
        )
      ) : (
        <LeagueView
          league={league.data}
          profileName={profiles.data?.find((p) => p.id === league.data.scoringProfileId)?.name ?? null}
          needs={needs.data ?? null}
          needsState={needs.isPending ? "loading" : needs.isError ? "error" : "ready"}
          needsError={needs.isError ? leagueError(needs.error, league.data.platform) : null}
          onSync={() => sync.mutate()}
          syncing={sync.isPending}
          syncError={sync.isError ? leagueError(sync.error, league.data.platform) : null}
          wentPrivate={sync.error instanceof ApiError && sync.error.status === 403}
          onFile={(file) => upload.mutate(file)}
          uploading={upload.isPending}
          uploadError={upload.isError ? leagueError(upload.error, league.data.platform) : null}
          uploadedAt={upload.isSuccess ? upload.submittedAt : null}
          onChooseTeam={(team) => chooseTeam.mutate(team)}
          choosing={chooseTeam.isPending}
          remove={
            <div className="mt-12 flex flex-wrap items-center gap-x-4 gap-y-2">
              {confirming ? (
                <>
                  <span className="mr-2 text-soft">Remove this league and the ruleset its import made?</span>
                  <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className={BUTTON_SECONDARY}>
                    {remove.isPending ? "Removing…" : "Remove it"}
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} className={`min-h-11 px-2 ${LINK_QUIET}`}>
                    Keep it
                  </button>
                </>
              ) : (
                // Destructive, so quiet, and at the end of the page.
                <button type="button" onClick={() => setConfirming(true)} className={`min-h-11 text-mute ${LINK_QUIET}`}>
                  Remove this league
                </button>
              )}
              {remove.isError && <FormError>{leagueError(remove.error, league.data.platform)}</FormError>}
            </div>
          }
        />
      )}
    </div>
  );
}

function LeagueView({
  league,
  profileName,
  needs,
  needsState,
  needsError,
  onSync,
  syncing,
  syncError,
  wentPrivate,
  onFile,
  uploading,
  uploadError,
  uploadedAt,
  onChooseTeam,
  choosing,
  remove,
}: {
  league: League;
  profileName: string | null;
  needs: TeamNeedsView | null;
  needsState: "loading" | "error" | "ready";
  needsError: string | null;
  onSync: () => void;
  syncing: boolean;
  syncError: string | null;
  /** The platform showed this league to everybody and no longer does. */
  wentPrivate: boolean;
  onFile: (file: File) => void;
  uploading: boolean;
  uploadError: string | null;
  /** When the last file went in, to close the steps after it. */
  uploadedAt: number | null;
  onChooseTeam: (externalTeamId: string) => void;
  choosing: boolean;
  remove: React.ReactNode;
}) {
  const at = league.teams.findIndex((team) => team.mine);
  const mine = at < 0 ? null : league.teams[at];
  const notices = unmodeledNotices(league.unmodeled);
  const [askedAt, setAskedAt] = useState<number | null>(null);
  const showSteps = wentPrivate || (askedAt !== null && (uploadedAt === null || uploadedAt < askedAt));

  return (
    <>
      <PageHead
        title={teamHeadline(mine && { ...mine, place: at + 1 }, league.teams.length)}
        aside={
          league.fromFile ? (
            <button
              type="button"
              aria-expanded={showSteps}
              onClick={() => setAskedAt(showSteps ? null : Date.now())}
              className={BUTTON_SECONDARY}
            >
              Upload a new file
            </button>
          ) : (
            <button type="button" onClick={onSync} disabled={syncing} className={BUTTON_SECONDARY}>
              {syncing ? "Syncing…" : "Sync now"}
            </button>
          )
        }
      >
        {league.name}, {league.season}. {platformName(league.platform)}, {league.numTeams} teams,{" "}
        {TYPE[league.leagueType]}. {league.fromFile ? "Updated from a file" : "Synced"} {syncedAgo(league.syncedAt)}.
      </PageHead>
      {syncError && (
        <div className="mt-4">
          <FormError>{syncError}</FormError>
        </div>
      )}
      {showSteps && (
        <div className="mt-9 max-w-[44em]">
          <Section title="Upload a new file">
            {wentPrivate && (
              <p className="pt-4 text-soft">ESPN only shows this league to its members now. Save it yourself and give us the file.</p>
            )}
            <EspnFileSteps
              externalLeagueId={league.externalLeagueId}
              season={league.season}
              reading={uploading}
              error={uploadError}
              onFile={onFile}
            />
          </Section>
        </div>
      )}

      <div className="mt-9 grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-12 md:mt-14 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-y-16">
        <Section
          title={mine ? mine.name : "Your team"}
          action={
            <label className="flex items-center gap-3 type-small text-soft max-md:w-full">
              {mine ? "Not yours?" : "Which team is yours?"}
              <Select
                label={mine ? "Pick another team as yours" : "Your team"}
                className="w-44 max-md:flex-1"
                value={mine?.externalTeamId ?? ""}
                disabled={choosing}
                onChange={(e) => e.target.value && onChooseTeam(e.target.value)}
              >
                {!mine && <option value="">Pick a team</option>}
                {league.teams.map((team) => (
                  <option key={team.externalTeamId} value={team.externalTeamId}>
                    {team.name}
                  </option>
                ))}
              </Select>
            </label>
          }
        >
          {mine ? (
            <Roster team={mine} platform={league.platform} season={league.season} profileId={league.scoringProfileId} needs={needs} />
          ) : (
            <p className="py-5 text-soft">
              {league.platform === "sleeper" && "Your Sleeper account does not manage a team here. "}Pick the one that is
              yours to see its roster.
            </p>
          )}
          {league.unmatched > 0 && (
            <p className="mt-4 type-small text-mute">
              {league.unmatched === 1 ? "One rostered player in this league is" : `${league.unmatched} rostered players in this league are`}{" "}
              not in Fantasy Kai&rsquo;s player list yet, so {league.unmatched === 1 ? "it shows" : "they show"} as not
              matched rather than as someone else.
            </p>
          )}
        </Section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-12">
          {mine && <NeedsPanel needs={needs} state={needsState} error={needsError} />}

          <Section title="Scoring">
            <div className="grid gap-3 pt-4 text-soft">
              {league.scoringProfileId !== null ? (
                <p>
                  Scored as the league scores it, saved as{" "}
                  <span className="font-semibold text-text">{profileName ?? "this league's ruleset"}</span>.{" "}
                  <Link
                    href={`/rankings?profileId=${league.scoringProfileId}`}
                    onClick={() => rememberProfile(league.scoringProfileId!)}
                    className={`text-text ${LINK_QUIET}`}
                  >
                    Rank with it
                  </Link>
                </p>
              ) : (
                <p className="text-text">{league.scoringNote ?? "This league's scoring has no ruleset yet."}</p>
              )}
              <p>Starts {lineupSentence(league.rosterSlots)}.</p>
              {league.approximations.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
            {notices.length > 0 && (
              <ul className="mt-4 border-t border-line">
                {notices.map((notice) => (
                  <li key={notice} className="flex gap-3 border-b border-line py-3 type-small text-soft">
                    <Icon name="info" size={18} className="mt-0.5 text-mute" />
                    {notice}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section title="Standings">
          <ol>
            {league.teams.map((team, i) => (
              <li
                key={team.externalTeamId}
                aria-current={team.mine ? "true" : undefined}
                className={`flex min-h-[60px] items-center gap-5 py-2 ${team.mine ? "-mx-3 rounded-row bg-board px-3" : "border-b border-line"}`}
              >
                <span className="w-6 shrink-0 text-mute">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="type-name block truncate">{team.name}</span>
                  {team.managerName && team.managerName !== team.name && (
                    <span className="block truncate type-small text-mute">{team.managerName}</span>
                  )}
                </span>
                <span className="shrink-0 text-[18px] font-semibold">{record(team.wins, team.losses, team.ties)}</span>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Still to play">
          {!mine ? (
            <p className="py-5 text-soft">Pick your team to see who it plays.</p>
          ) : league.schedule.length === 0 ? (
            <p className="py-5 text-soft">
              {league.platform === "sleeper"
                ? "Sleeper has not paired the rest of the regular season yet. It fills in on a sync once it has."
                : "No regular-season games are left in this league."}
            </p>
          ) : (
            <ul>
              {league.schedule.map((week) => (
                <li key={week.week} className="flex min-h-14 items-center gap-5 border-b border-line py-2">
                  <span className="w-[72px] shrink-0 text-mute">Week {week.week}</span>
                  <span className="type-name min-w-0 truncate">
                    <span className="font-[420] text-soft">vs</span> {week.opponentName ?? `team ${week.opponentExternalTeamId}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {remove}
    </>
  );
}

/**
 * Each starting slot against the league median over the weeks left, from every team's best
 * lineup each week. A surplus is lit; a deficit is soft and carries its minus sign.
 */
function NeedsPanel({
  needs,
  state,
  error,
}: {
  needs: TeamNeedsView | null;
  state: "loading" | "error" | "ready";
  error: string | null;
}) {
  const weakest = needs ? weakestSlot(needs.slots) : null;
  return (
    <DetailPanel label="Team needs" sticky={false}>
      <h2 className={SECTION_HEADING}>Team needs</h2>
      {state === "loading" ? (
        <div role="status" aria-label="Loading team needs" className="h-[300px]" />
      ) : state === "error" || !needs ? (
        <p role="alert" className="mt-2.5 text-soft">
          {error ?? "Team needs could not be worked out."}
        </p>
      ) : needs.weeks.length === 0 ? (
        <p className="mt-2.5 text-soft">
          No regular-season weeks are left before this league&rsquo;s playoffs, so there is nothing to project.
        </p>
      ) : (
        <>
          <p className="mt-2.5 text-soft">
            {weakest && (weakest.diff ?? 0) < 0 && (
              <>
                <span className="font-semibold text-text">
                  Furthest behind at {weakest.label}, {signedDiff(weakest.diff ?? 0)} a week.
                </span>{" "}
              </>
            )}
            Your best lineup each week against the league&rsquo;s median team, in points a week over{" "}
            <span className="whitespace-nowrap">{weekSpan(needs.weeks)}</span>.
          </p>
          {/* Fixed layout: the name takes what the figures leave, on two lines if it needs them. */}
          <table className="mt-4 w-full table-fixed">
            <colgroup>
              <col className="w-[4.75rem]" />
              <col />
              <col className="w-12" />
              <col className="w-[3.75rem]" />
              <col className="w-14" />
            </colgroup>
            <thead>
              <tr className="type-small text-mute [&>th]:h-9 [&>th]:font-[420]">
                <th scope="col" className="text-left">Slot</th>
                <th scope="col" className="text-left">Starter</th>
                <th scope="col" className="text-right" title="Your points a week from this slot">You</th>
                <th scope="col" className="text-right" title="The league's median team">Median</th>
                <th scope="col" className="text-right"><span className="sr-only">Difference</span></th>
              </tr>
            </thead>
            <tbody>
              {needs.slots.map((slot) => (
                <tr key={`${slot.slot}-${slot.label}`} className="[&>*]:h-[52px] [&>*]:border-t [&>*]:border-seam">
                  <th scope="row" className="truncate text-left font-[420] text-soft">
                    {slot.label}
                  </th>
                  {slot.modeled ? (
                    <>
                      <td className="py-1.5 pr-2 leading-5 font-[580] break-words">
                        {slot.starterName ?? <span className="font-[420] text-mute">Empty</span>}
                      </td>
                      <td className="text-right font-semibold">{perWeek(slot.mine ?? 0)}</td>
                      <td className="text-right text-mute">{perWeek(slot.median ?? 0)}</td>
                      <td className={`text-right font-semibold ${(slot.diff ?? 0) > 0.05 ? "text-lit" : "text-soft"}`}>
                        {signedDiff(slot.diff ?? 0)}
                      </td>
                    </>
                  ) : (
                    <td colSpan={4} className="text-mute">
                      Not modelled
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {needs.noProjection > 0 && (
            <p className="mt-3 type-small text-mute">
              {needs.noProjection === 1 ? "One rostered player has" : `${needs.noProjection} rostered players have`} no
              game to project from yet, so {needs.noProjection === 1 ? "counts" : "count"} as 0.
            </p>
          )}
        </>
      )}
    </DetailPanel>
  );
}

const MODELED = ["QB", "RB", "WR", "TE"];

/** The roster by lineup slot, and what each player should score a week from here, as light. */
function Roster({
  team,
  platform,
  season,
  profileId,
  needs,
}: {
  team: LeagueTeam;
  platform: string;
  season: number;
  profileId: number | null;
  needs: TeamNeedsView | null;
}) {
  const outlooks = new Map<string, PlayerOutlook>((needs?.players ?? []).map((p) => [p.externalPlayerId, p]));
  const spots = [...team.roster].sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
  if (spots.length === 0) {
    return <p className="py-5 text-soft">This roster is empty.</p>;
  }
  const best = Math.max(0, ...(needs?.players ?? []).map((p) => p.perWeek ?? 0));
  return (
    <>
      {needs && (
        <p aria-hidden className="pt-3 text-right type-small text-mute">
          Expected points a week, rest of season
        </p>
      )}
      <ul>
        {spots.map((spot) => {
          const points = outlooks.get(spot.externalPlayerId)?.perWeek ?? null;
          return (
            <li
              key={spot.externalPlayerId}
              className="grid min-h-[60px] grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-line py-2.5 md:grid-cols-[76px_minmax(0,17rem)_minmax(0,1fr)_3rem]"
            >
              <span className="type-small text-mute">{slotLabel(spot.slot)}</span>
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <SpotName spot={spot} platform={platform} season={season} profileId={profileId} />
                {spot.position && <PosLabel position={spot.position === "DST" ? "D/ST" : spot.position} team={spot.team} />}
              </span>
              {needs && (
                <>
                  {points !== null && spot.position && MODELED.includes(spot.position) ? (
                    <Beam value={points} max={best} hue={positionHue(spot.position)} className="h-2.5 max-md:col-span-2 max-md:col-start-2 max-md:row-start-2" />
                  ) : (
                    <span aria-hidden className="max-md:hidden" />
                  )}
                  <span className="text-right text-[18px] font-semibold max-md:col-start-3 max-md:row-start-1">
                    {points !== null ? (
                      <>
                        {perWeek(points)}
                        <span className="sr-only"> expected points a week</span>
                      </>
                    ) : (
                      <span className="font-[420] text-mute">
                        <span aria-hidden>–</span>
                        <span className="sr-only">not projected</span>
                      </span>
                    )}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function SpotName({
  spot,
  platform,
  season,
  profileId,
}: {
  spot: RosterSpot;
  platform: string;
  season: number;
  profileId: number | null;
}) {
  if (spot.kind === "PLAYER" && spot.playerId !== null) {
    return (
      <Link
        href={`/players/${spot.playerId}?season=${season}&profileId=${profileId ?? ""}`}
        className="type-name -my-[11px] max-w-full truncate py-[11px] hover:transition-colors hover:text-lit"
      >
        {spotName(spot, platform)}
      </Link>
    );
  }
  return <span className={spot.kind === "UNMATCHED" ? "text-mute" : "type-name max-w-full truncate"}>{spotName(spot, platform)}</span>;
}
