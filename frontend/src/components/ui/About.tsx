import type { ReactNode } from "react";
import { BUTTON_ICON, BUTTON_SECONDARY } from "./buttons";
import { Icon } from "./Icon";

const ID = "about-page";

/**
 * In a page's bar: opens what the page has to say about its numbers. A page still on its way has nothing yet, and then the
 * button isn't there, but its place is.
 */
export function AboutButton({ label = "About these numbers", className = "" }: { label?: string; className?: string }) {
  return (
    <button type="button" popoverTarget={ID} aria-label={label} title={label} className={`in-[body:not(:has(#about-page))]:[visibility:hidden] ${BUTTON_ICON} ${className}`}>
      <Icon name="info" size={19} />
    </button>
  );
}

/**
 * What a page's numbers are, what its colors mean and when they came in. All of it is here and none of it is under the
 * list (owner, 2026-12-31): the page itself says only what a member could go wrong without.
 */
export function About({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div
      id={ID}
      popover="auto"
      role="dialog"
      aria-labelledby={`${ID}-title`}
      // Close is at the end of it, so without this it would open there the next time.
      onBeforeToggle={(e) => {
        if (e.newState === "closed") e.currentTarget.scrollTop = 0;
      }}
      className="m-auto max-h-[calc(100dvh-2.5rem)] max-w-[min(30rem,calc(100vw-2.5rem))] overflow-y-auto overscroll-contain rounded-panel bg-board p-6 text-left text-soft shadow-float backdrop:bg-night/75 md:p-8 lap:rounded-list lap:p-7 lap:text-note lap:leading-[1.45]"
    >
      <h2 id={`${ID}-title`} className="type-row text-text">
        {title}
      </h2>
      <div className="mt-2 grid gap-3">{children}</div>
      <button type="button" popoverTarget={ID} popoverTargetAction="hide" className={`mt-5 ${BUTTON_SECONDARY}`}>
        Close
      </button>
    </div>
  );
}

/** A part of it, under a heading: the colors, mostly. */
export function AboutPart({ title = "What the colors mean", children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-1.5 grid gap-2">
      <h3 className="font-semibold text-text">{title}</h3>
      {children}
    </section>
  );
}
