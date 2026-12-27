"use client";

import { useRouter } from "next/navigation";
import type { ChangeEvent } from "react";
import { profileLabel } from "@/lib/profiles";
import type { ScoringProfile } from "@/lib/types";
import { Select } from "./Select";

interface Scoring {
  profiles: readonly ScoringProfile[] | undefined;
  profileId: number | null;
  onProfile: (id: number) => void;
}

/** The last entry in either menu. It is navigation, not a ruleset, so the menu keeps its label while leaving. */
const NEW = "new-ruleset";

function useScoringMenu({ profiles, profileId, onProfile }: Scoring) {
  const router = useRouter();
  return {
    value: profileId ?? "",
    disabled: !profiles,
    onChange: (e: ChangeEvent<HTMLSelectElement>) => {
      if (e.currentTarget.value === NEW) {
        e.currentTarget.value = String(profileId ?? "");
        router.push("/profiles");
        return;
      }
      onProfile(Number(e.currentTarget.value));
    },
    children: [
      ...(profiles ?? []).map((p) => (
        <option key={p.id} value={p.id}>
          {profileLabel(p)}
        </option>
      )),
      <option key={NEW} value={NEW}>
        + New ruleset…
      </option>,
    ],
  };
}

/** The same menu as a field that says which ruleset is on, for a row of controls. */
export function ScoringSelect({ className = "", ...scoring }: Scoring & { className?: string }) {
  const { children, ...menu } = useScoringMenu(scoring);
  return (
    <Select label="Scoring" className={className} {...menu}>
      {!scoring.profiles && <option value="">Scoring…</option>}
      {children}
    </Select>
  );
}

/**
 * "Change scoring", as a link in a line of text that opens the browser's own menu of rulesets. The
 * menu is a real select laid over the words, invisible, so the keyboard, a screen reader and a phone's
 * wheel all work; the ring goes round the words when it has focus.
 */
export function ScoringLink(scoring: Scoring) {
  const { children, ...menu } = useScoringMenu(scoring);
  return (
    <span className="relative inline-block rounded-[6px] whitespace-nowrap text-text underline decoration-edge decoration-1 underline-offset-[5px] outline-offset-[3px] outline-lit hover:text-lit has-[:focus-visible]:outline-2">
      <span aria-hidden>Change scoring</span>
      <select
        aria-label="Change scoring"
        {...menu}
        className="absolute inset-x-0 -inset-y-3 w-full cursor-pointer bg-board text-[16px] text-text opacity-0"
      >
        {!scoring.profiles && <option value="">Scoring…</option>}
        {children}
      </select>
    </span>
  );
}
