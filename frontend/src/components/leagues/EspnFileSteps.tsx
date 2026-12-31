"use client";

import { espnDataPage } from "@/lib/espn";
import { FormError } from "@/components/ui/FormError";
import { BUTTON_SECONDARY, LINK_QUIET } from "@/components/ui/buttons";

/** 44px tall to a thumb, and still a word in its sentence: the space between the steps is what it reaches into. */
const STEP_LINK = `text-text max-md:py-[11px] lap:py-[3.5px] ${LINK_QUIET}`;

/** On a phone the button is at the bottom of the screen, and what was wrong comes under it. */
const bringIntoView = (said: HTMLElement | null) => said?.scrollIntoView({ block: "nearest" });

/**
 * How a member gets us a private league: they open its page on ESPN, where they are signed in and we never are, save
 * it, and choose the file. The file is read in this browser; what is sent is what `readEspnFile` keeps.
 */
export function EspnFileSteps({
  externalLeagueId,
  season,
  reading,
  error,
  onFile,
}: {
  externalLeagueId: string;
  season: number;
  reading: boolean;
  error: string | null;
  onFile: (file: File) => void;
}) {
  return (
    <>
      <ol className="mt-3 grid list-decimal gap-2.5 pl-5 lap:mt-3 lap:gap-2.5 lap:text-note text-soft max-md:gap-5 marker:text-mute">
        <li>
          Sign in to{" "}
          <a href="https://fantasy.espn.com/football/" target="_blank" rel="noopener noreferrer" className={STEP_LINK}>
            ESPN Fantasy
          </a>{" "}
          in this browser.
        </li>
        <li>
          Open{" "}
          <a href={espnDataPage(externalLeagueId, season)} target="_blank" rel="noopener noreferrer" className={STEP_LINK}>
            your league&rsquo;s data
          </a>
          . It&rsquo;s a page of plain text.
        </li>
        <li>Save that page: Ctrl+S, or ⌘S on a Mac. On a phone it&rsquo;s under Share, as Save to Files.</li>
        <li>Choose the file you saved.</li>
      </ol>
      {/* Any kind of file: a phone greys out what it thinks is the wrong one, and the reader says no better. */}
      <label className="mt-4 inline-flex max-md:flex">
        <input
          type="file"
          className="peer sr-only"
          disabled={reading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be chosen again
            if (file) onFile(file);
          }}
        />
        <span
          className={`${BUTTON_SECONDARY} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lit peer-disabled:cursor-not-allowed peer-disabled:opacity-50 max-md:w-full`}
        >
          {reading ? "Reading…" : "Choose the file"}
        </span>
      </label>
      {error && (
        <div ref={bringIntoView} className="mt-4 scroll-mb-4">
          <FormError>{error}</FormError>
        </div>
      )}
      <p className="mt-4 type-small text-mute">
        Your browser takes out real names and everything else we don&rsquo;t need before it sends the league. We never
        see your ESPN sign-in.
      </p>
    </>
  );
}
