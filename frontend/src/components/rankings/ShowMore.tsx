import { BUTTON_SECONDARY } from "../ui/buttons";

/** How many rows a board shows at first, and adds at a time: all of the tiers, which cover the top 60. */
export const STEP = 60;

/** The end of a list that has more: how much of it this is, and the button for the rest. */
export function ShowMore({ shown, total, what = "players", onMore }: { shown: number; total: number; what?: string; onMore: () => void }) {
  const left = total - shown;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      {left > 0 && (
        <button type="button" onClick={onMore} className={`${BUTTON_SECONDARY} max-md:w-full`}>
          Show {Math.min(STEP, left)} more
        </button>
      )}
      <p className="type-small text-mute" aria-live="polite">
        {left > 0 ? `${shown} of ${total} ${what}` : total === 1 ? "1 in all" : `All ${total} ${what}`}
      </p>
    </div>
  );
}
