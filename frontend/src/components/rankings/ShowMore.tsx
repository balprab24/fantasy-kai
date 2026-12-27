import { BUTTON_SECONDARY } from "../ui/buttons";

/** How many rows a board shows at first, and adds at a time. */
export const STEP = 30;

/** The end of a list that has more: how much of it this is, and the button for the rest. */
export function ShowMore({ shown, total, busy = false, onMore }: { shown: number; total: number; busy?: boolean; onMore: () => void }) {
  const left = total - shown;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-[18px] lg:pt-[22px]">
      {left > 0 && (
        <button type="button" onClick={onMore} disabled={busy} className={`${BUTTON_SECONDARY} max-md:w-full`}>
          {busy ? "Loading…" : `Show ${Math.min(STEP, left)} more`}
        </button>
      )}
      <p className="type-small text-mute" aria-live="polite">
        {left > 0 ? `${shown} of ${total} players` : total === 1 ? "1 player" : `All ${total} players`}
      </p>
    </div>
  );
}
