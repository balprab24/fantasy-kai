"use client";

import { useRouter } from "next/navigation";
import { profileLabel } from "@/lib/profiles";
import type { ScoringProfile } from "@/lib/types";

/**
 * "Change scoring", as a link in a line of text that opens the browser's own menu of rulesets. The
 * menu is a real select laid over the words, invisible, so the keyboard, a screen reader and a phone's
 * wheel all work; the ring goes round the words when it has focus.
 */
export function ScoringLink({
  profiles,
  profileId,
  onProfile,
}: {
  profiles: readonly ScoringProfile[] | undefined;
  profileId: number | null;
  onProfile: (id: number) => void;
}) {
  const router = useRouter();
  return (
    <span className="relative inline-block rounded-[6px] whitespace-nowrap text-text underline decoration-edge decoration-1 underline-offset-[5px] outline-offset-[3px] outline-lit hover:text-lit has-[:focus-visible]:outline-2">
      <span aria-hidden>Change scoring</span>
      <select
        aria-label="Change scoring"
        value={profileId ?? ""}
        disabled={!profiles}
        onChange={(e) => {
          if (e.currentTarget.value === "new-ruleset") {
            // This is navigation, not a profile selection. Keep the current label while leaving.
            e.currentTarget.value = String(profileId ?? "");
            router.push("/profiles");
            return;
          }
          onProfile(Number(e.currentTarget.value));
        }}
        className="absolute inset-x-0 -inset-y-2.5 w-full cursor-pointer bg-board text-[16px] text-text opacity-0"
      >
        {!profiles && <option value="">Scoring…</option>}
        {profiles?.map((p) => (
          <option key={p.id} value={p.id}>
            {profileLabel(p)}
          </option>
        ))}
        <option value="new-ruleset">+ New ruleset…</option>
      </select>
    </span>
  );
}
