"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { teamHeadline } from "@/lib/headlines";
import { lineupSentence, platformName, syncedAgo, unmodeledNotices } from "@/lib/leagues";
import { useProfiles } from "@/lib/queries";
import type { League } from "@/lib/types";
import { rememberProfile } from "@/lib/weekProfile";
import { FormError } from "../ui/FormError";
import { Icon } from "../ui/Icon";
import { Modal } from "../ui/Modal";
import { BUTTON_SECONDARY, LINK_QUIET, TALL } from "../ui/buttons";
import { useLeagueHere } from "./LeagueContext";
import { leagueError } from "./leagueError";
import { TeamPicker } from "./parts";

const TYPE: Record<League["leagueType"], string> = {
  REDRAFT: "redraft",
  KEEPER: "keeper",
  DYNASTY: "dynasty",
  UNKNOWN: "league type unknown",
};

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 border-t border-seam pt-4 lap:mt-5 lap:pt-4">
      <h3 className="type-name">{title}</h3>
      {children}
    </section>
  );
}

/** What a member sets once: which team is theirs. Also how the league scores and what of that we don't count, and the way out. */
export function LeagueSettings({ onClose }: { onClose: () => void }) {
  const { league } = useLeagueHere();
  const router = useRouter();
  const queryClient = useQueryClient();
  const profiles = useProfiles();
  const [confirming, setConfirming] = useState(false);
  const at = league.teams.findIndex((team) => team.mine);
  const mine = at < 0 ? null : league.teams[at];
  const notices = unmodeledNotices(league.unmodeled);

  const remove = useMutation({
    mutationFn: () => api<void>(`/api/v1/leagues/${league.id}`, { method: "DELETE" }),
    onSuccess: async () => {
      // The page under this is that league's: leave it before its answers go.
      router.push("/teams");
      await queryClient.invalidateQueries({ queryKey: ["leagues"] });
      await queryClient.invalidateQueries({ queryKey: ["profiles"] });
      queryClient.removeQueries({ queryKey: ["league", league.id] });
      queryClient.removeQueries({ queryKey: ["league-page", league.id] });
    },
  });

  return (
    <Modal title={league.name} onClose={onClose}>
      <p className="mt-1.5 text-soft">
        {platformName(league.platform)}, {league.season}, {league.numTeams} teams, {TYPE[league.leagueType]}.{" "}
        {league.fromFile ? "Updated from a file" : "Synced"} {syncedAgo(league.syncedAt)}.
      </p>

      <Part title="Your team">
        <p className="mt-1.5 text-soft">{teamHeadline(mine && { ...mine, place: at + 1 }, league.teams.length)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 type-small text-soft">
          {mine && "Not yours?"}
          <TeamPicker label={mine ? "Pick another team as yours" : "Your team"} className="w-60 max-w-full max-md:w-full" />
        </div>
      </Part>

      <Part title="Scoring">
        <div className="mt-1.5 grid gap-2.5 text-soft">
          {league.scoringProfileId !== null ? (
            <p>
              Scored as the league scores it, saved as{" "}
              <span className="font-semibold text-text">
                {profiles.data?.find((profile) => profile.id === league.scoringProfileId)?.name ?? "this league’s ruleset"}
              </span>
              .{" "}
              <Link
                href={`/rankings?profileId=${league.scoringProfileId}`}
                onClick={() => rememberProfile(league.scoringProfileId!)}
                className={`text-text max-md:py-[11px] lap:py-[3.5px] ${LINK_QUIET}`}
              >
                Rank with it
              </Link>
            </p>
          ) : (
            <p className="text-text">{league.scoringNote ?? "This league’s scoring has no ruleset yet."}</p>
          )}
          <p>Starts {lineupSentence(league.rosterSlots)}.</p>
          {league.approximations.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
        {notices.length > 0 && (
          <ul className="mt-3 border-t border-seam">
            {notices.map((notice) => (
              <li key={notice} className="flex gap-3 border-b border-seam py-3 lap:py-2.5 type-small text-soft last:border-b-0">
                <Icon name="info" size={18} className="mt-0.5 text-mute" />
                {notice}
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part title="Remove">
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          {confirming ? (
            <>
              <p className="basis-full text-soft">Remove this league and the ruleset its import made? Nothing changes on {platformName(league.platform)}.</p>
              <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className={BUTTON_SECONDARY}>
                {remove.isPending ? "Removing…" : "Remove it"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={`${TALL} px-2 ${LINK_QUIET}`}>
                Keep it
              </button>
            </>
          ) : (
            // Destructive, so quiet, and at the end.
            <button type="button" onClick={() => setConfirming(true)} className={`${TALL} text-mute ${LINK_QUIET}`}>
              Remove this league
            </button>
          )}
          {remove.isError && <FormError>{leagueError(remove.error, league.platform)}</FormError>}
        </div>
      </Part>
    </Modal>
  );
}
