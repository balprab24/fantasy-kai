"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext } from "react";
import { useModalDialog } from "@/lib/useModalDialog";

const CloseContext = createContext<() => void>(() => {});

/** How the view inside the overlay asks to be closed. */
export function useOverlayClose() {
  return useContext(CloseContext);
}

/**
 * The room off the board: a player's view over the rankings, which stay where
 * they were underneath, dimmed. On a phone it is the whole screen.
 *
 * Closing is always the browser's back -- the overlay was
 * reached by a navigation, so back is what undoes it, and the URL and the
 * screen never disagree: Escape, the close button, a click on the dimmed
 * board and the browser's own back button all land on the same board.
 */
export function PlayerOverlay({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const dialog = useModalDialog();
  const close = useCallback(() => router.back(), [router]);

  return (
    <CloseContext.Provider value={close}>
      <dialog
        ref={dialog}
        aria-labelledby="player-name"
        // Escape: let the navigation close it, so history stays in step.
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        // A click on the dimmed board lands on the dialog element itself; a
        // click anywhere inside the view lands on a descendant.
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="player-overlay fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-night text-text backdrop:bg-night/75 md:inset-x-0 md:top-6 md:mx-auto md:h-[calc(100dvh-1.5rem)] md:w-[min(1600px,calc(100vw-5rem))] md:rounded-t-panel md:border md:border-b-0 md:border-edge md:shadow-float"
      >
        <div className="min-h-full">{children}</div>
      </dialog>
    </CloseContext.Provider>
  );
}
