"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { scoringHeadline } from "@/lib/headlines";
import { profileCaption, profileLabel, profilesView } from "@/lib/profiles";
import { useProfiles } from "@/lib/queries";
import { RulesetBuilder } from "@/components/RulesetBuilder";
import { PageHead } from "@/components/ui/PageHead";
import { Section } from "@/components/ui/Section";
import { Skeleton, StatusMessage } from "@/components/ui/StatusMessage";
import { BUTTON_PRIMARY, LINK_QUIET, TALL } from "@/components/ui/buttons";
import type { RulesetDoc } from "@/lib/ruleset";
import type { ScoringProfile } from "@/lib/types";
import { rememberProfile } from "@/lib/weekProfile";

export default function ProfilesPage() {
  const { status } = useAuth();
  const profiles = useProfiles();
  const queryClient = useQueryClient();
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    // `rules` goes over as a JSON *string*, not a nested object: the column is
    // jsonb and the server hands the raw text to RulesetValidator, which is
    // what lets it reject an unknown key by name instead of silently dropping
    // whatever Jackson could not bind. Sending an object here is a 400.
    mutationFn: (input: { name: string; rules: RulesetDoc }) =>
      api<ScoringProfile>("/api/v1/scoring-profiles", {
        method: "POST",
        body: { name: input.name, rules: JSON.stringify(input.rules) },
      }),
    onSuccess: async () => {
      setBuilding(false);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ["profiles"] });
    },
    onError: (e) =>
      setError(e instanceof ApiError ? e.message : "Could not save. Check the API is running."),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api<void>(`/api/v1/scoring-profiles/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["profiles"] }),
  });

  // Loading, failed or ready -- never an empty list standing in for the first two.
  const view = profilesView(profiles);

  return (
    <div className="page-width">
      <PageHead title={scoringHeadline(view.kind, view.kind === "ready" ? view.mine.length : 0)}>
        A ruleset is the ruler. Rankings and player pages are recomputed against whichever one you pick, so
        a league with unusual settings gets numbers that are right for that league rather than
        approximately right for a generic one.
      </PageHead>

      {view.kind === "failed" ? (
        <div className="mt-9 max-w-[44em] lap:mt-7">
          <StatusMessage
            tone="error"
            title="The rulesets could not be loaded."
            action={{ label: "Try again", onClick: () => void profiles.refetch() }}
          >
            {profiles.error instanceof ApiError ? profiles.error.message : "The API did not answer. Check that it is running."}
          </StatusMessage>
        </div>
      ) : (
        <div className="mt-9 grid grid-cols-[minmax(0,1fr)] items-start gap-x-[clamp(40px,6vw,88px)] gap-y-12 md:mt-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lap:mt-7 lap:gap-x-10 lap:gap-y-9">
          <Section title="Yours">
            {/* No signed-out branch: this page sits behind the account gate
                (app/(app)/layout.tsx), so it only ever renders for a member. */}
            {view.kind === "loading" ? (
              <RowsLoading rows={1} />
            ) : view.mine.length === 0 && !building ? (
              <p className="max-w-[44em] py-5 lap:py-4 text-soft">
                Nothing saved yet. Build one and it becomes selectable everywhere a ruleset is: the board&rsquo;s
                scoring switch and every player page.
              </p>
            ) : (
              <ul>
                {view.mine.map((profile) => (
                  <li key={profile.id} className={ROW}>
                    <span className="type-name min-w-0 break-words">{profile.name}</span>
                    <span className="flex shrink-0 items-center gap-6 md:gap-8">
                      <Link
                        href={`/rankings?profileId=${profile.id}`}
                        onClick={() => rememberProfile(profile.id)}
                        aria-label={`Rank with ${profile.name}`}
                        className={LINK}
                      >
                        Rank with it
                      </Link>
                      {/* Destructive, so set apart and quiet. */}
                      <button
                        type="button"
                        onClick={() => remove.mutate(profile.id)}
                        aria-label={`Delete ${profile.name}`}
                        className={`${LINK} text-mute`}
                      >
                        Delete
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {status === "signed-in" &&
              (building ? (
                <RulesetBuilder
                  saving={create.isPending}
                  serverError={error}
                  onCancel={() => {
                    setBuilding(false);
                    setError(null);
                  }}
                  onSave={(name, rules) => create.mutate({ name, rules })}
                />
              ) : (
                <button type="button" onClick={() => setBuilding(true)} className={`mt-6 lap:mt-5 ${BUTTON_PRIMARY}`}>
                  Build a ruleset
                </button>
              ))}
          </Section>

          <Section title="Presets">
            {view.kind === "loading" ? (
              <RowsLoading rows={4} announce="Loading rulesets" />
            ) : (
              <ul>
                {view.presets.map((profile) => (
                  <li key={profile.id} className={ROW}>
                    <span className="min-w-0 lap:flex lap:flex-wrap lap:items-baseline lap:gap-x-2">
                      <span className="type-name block break-words">{profileLabel(profile)}</span>
                      <span className="block type-small text-soft">{profileCaption(profile)}</span>
                    </span>
                    <Link
                      href={`/rankings?profileId=${profile.id}`}
                      onClick={() => rememberProfile(profile.id)}
                      aria-label={`Rank with ${profileLabel(profile)}`}
                      className={`shrink-0 ${LINK}`}
                    >
                      Rank with it
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </div>
  );
}

const ROW = "flex min-h-[68px] items-center justify-between gap-6 border-b border-line py-2 lap:min-h-row lap:py-1";
const LINK = `inline-flex ${TALL} items-center lap:text-note ${LINK_QUIET}`;

/** Placeholder rows at a real row's height, so nothing moves when the list lands. */
function RowsLoading({ rows, announce }: { rows: number; announce?: string }) {
  const list = (
    <ul aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className={ROW}>
          <Skeleton className="h-9 lap:h-5 w-2/5" />
        </li>
      ))}
    </ul>
  );
  return announce ? <div role="status" aria-label={announce}>{list}</div> : list;
}
