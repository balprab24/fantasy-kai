"use client";

import { useId, type ReactNode } from "react";
import { useModalDialog } from "@/lib/useModalDialog";
import { BUTTON_ICON } from "./buttons";
import { Icon } from "./Icon";
import { SECTION_HEADING } from "./Section";

/**
 * Something to do on top of a page: its settings, a file to choose. It is open for as long as it is on the page, the
 * whole screen of a phone and a panel in the middle of anything larger. Close, Escape and a press beside it put it away.
 */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useModalDialog();
  const id = useId();
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // The dialog itself is only what is round its content: the dark beside it.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto w-[min(36rem,calc(100vw-2.5rem))] overflow-y-auto overscroll-contain rounded-panel bg-board text-text shadow-float backdrop:bg-night/75 max-md:fixed max-md:inset-0 max-md:m-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:rounded-none md:max-h-[calc(100dvh-2.5rem)] lap:w-[min(480px,calc(100vw-2.5rem))] lap:rounded-list"
    >
      <div className="min-h-full px-5 pt-4 pb-7 md:px-8 md:pt-6 md:pb-8 lap:px-inset lap:pt-5 lap:pb-inset">
        <header className="flex items-center justify-between gap-4">
          <h2 id={id} className={`min-w-0 break-words ${SECTION_HEADING}`}>
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className={`-mr-2.5 ${BUTTON_ICON}`}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
