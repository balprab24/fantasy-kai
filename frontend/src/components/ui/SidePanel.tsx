"use client";

import type { ReactNode } from "react";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useModalDialog } from "@/lib/useModalDialog";

/** The width a list and its panel stand side by side at: `--breakpoint-wide` in app/globals.css. */
export const useWide = () => useMediaQuery("(min-width: 73.75rem)", true);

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
    return (
      <aside
        aria-label={label}
        className="min-h-0 [scrollbar-width:thin] overflow-y-auto rounded-list border border-transparent bg-board pb-5 in-data-[theme=light]:border-line"
      >
        {children}
      </aside>
    );
  }
  return open ? (
    <Sheet label={label} onClose={onClose}>
      {children}
    </Sheet>
  ) : null;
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
        <button type="button" onClick={onClose} className="h-11 px-2 text-soft hover:text-lit hover:transition-colors focus-visible:-outline-offset-2">
          Close
        </button>
      </div>
      <div className="pb-6">{children}</div>
    </dialog>
  );
}
