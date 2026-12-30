"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useModalDialog } from "@/lib/useModalDialog";

/** The width a list and its panel stand side by side at: `--breakpoint-wide` in app/globals.css. */
export const useWide = () => useMediaQuery("(min-width: 73.75rem)", true);

/**
 * A list page: one screen from md, where the list scrolls inside it, and never so short that the list is a slot; there
 * the page scrolls instead. A phone always scrolls the page.
 */
export const LIST_PAGE = "app-width flex flex-col md:h-[calc(100dvh-57px)] md:min-h-[540px] md:pb-4 lap:h-[calc(100dvh-var(--spacing-top)-1px)] lap:pb-3";
/** Under its controls: the list, with nobody to say more about, */
export const LIST_ALONE = "min-h-0 flex-1 max-wide:flex max-wide:flex-col";
/** or with the panel beside it where there is room. */
export const LIST_AND_PANEL = `${LIST_ALONE} wide:grid wide:grid-cols-[minmax(0,1fr)_340px] wide:gap-[18px] full:grid-cols-[minmax(0,1fr)_372px] lap:wide:gap-gap lap:wide:grid-cols-[minmax(0,1fr)_var(--spacing-panel-small)] lap:full:grid-cols-[minmax(0,1fr)_var(--spacing-panel)]`;

/**
 * A panel beside a list: its own ground, and it scrolls by itself. `relative` keeps what only a screen reader is told
 * inside it, or the page would scroll to that.
 */
export const PANEL =
  "relative min-h-0 [scrollbar-width:thin] overflow-y-auto rounded-list border border-transparent bg-board pb-5 lap:pb-inset in-data-[theme=light]:border-line";

/**
 * What a list's chosen row is about, beside the list. Where there is no room beside it, it is a sheet over the
 * whole screen that a press on a row opens and Close or Escape puts away (on Android, Back does too).
 */
export function SidePanel({ label, wide, open, onClose, children }: {
  /** Who or what it is about. */
  label: string;
  wide: boolean;
  /** Whether the sheet is up. Beside the list it always is. */
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  if (wide) {
    return <Beside label={label}>{children}</Beside>;
  }
  return open ? (
    <Sheet label={label} onClose={onClose}>
      {children}
    </Sheet>
  ) : null;
}

/** Somebody else's starts at the top, however far down the last one was read. */
function Beside({ label, children }: { label: string; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [label]);
  return (
    <aside ref={panel} aria-label={label} className={PANEL}>
      {children}
    </aside>
  );
}

function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useModalDialog();
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-board text-text"
    >
      <div className="flex px-3">
        <button type="button" onClick={onClose} className="h-11 lap:h-control px-2 text-soft hover:text-lit hover:transition-colors focus-visible:-outline-offset-2">
          Close
        </button>
      </div>
      <div className="pb-6">{children}</div>
    </dialog>
  );
}
