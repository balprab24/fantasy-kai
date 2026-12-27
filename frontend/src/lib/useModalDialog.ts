"use client";

import { useEffect, useRef } from "react";

/**
 * A native `<dialog>` that is open for as long as it is on the page. `showModal()` is what makes it correct for
 * free: focus moves into it and cannot Tab out, and the page behind is inert to pointer and keyboard alike.
 *
 * Two things it does not do are done here. Whatever opened it gets the focus back when it goes: the dialog's own
 * return cannot do it, because by the time this cleanup runs it has left the document. And the page behind must
 * not scroll with the wheel meant for the dialog; the gutter keeps it from shifting sideways as its bar goes.
 */
export function useModalDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) el.showModal();
    const root = document.documentElement;
    const before = { overflow: root.style.overflow, gutter: root.style.scrollbarGutter };
    root.style.scrollbarGutter = "stable";
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before.overflow;
      root.style.scrollbarGutter = before.gutter;
      if (el.open) el.close();
      requestAnimationFrame(() => {
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  return dialog;
}
