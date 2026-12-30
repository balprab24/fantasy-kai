import { BUTTON_SECONDARY } from "./buttons";
import { Icon } from "./Icon";

/**
 * The three things a view can say instead of showing data: still working,
 * nothing here, or something failed. They are separate on purpose -- the
 * board this replaced said "pick a ruleset" when the API was down, which is a
 * default hiding an absence.
 *
 * What happened, what to do about it, and at most one action, under a line like any row of a list.
 * A failure carries a mark and is announced at once; there is no red in the palette, so the words
 * do the work.
 */
export function StatusMessage({
  tone,
  title,
  heading,
  children,
  action,
}: {
  tone: "info" | "error";
  title: string;
  /**
   * When this message is all the page has to say -- a not-found in place of
   * the page -- its title is the page's h1, or the page has none.
   */
  heading?: "h1";
  children?: React.ReactNode;
  action?: { label: string; onClick: () => void };
}) {
  const error = tone === "error";
  const Title = heading ?? "p";
  return (
    <div role={error ? "alert" : "status"} className={heading ? "pt-3.5 md:pt-13 lap:pt-4" : "border-t border-line pt-5 pb-2 lap:pt-3.5"}>
      <div className={heading ? "" : "flex gap-3"}>
        {error && !heading && <Icon name="alert" size={22} className="mt-0.5 text-lit" />}
        <div className="min-w-0">
          <Title className={heading ? "type-title" : "type-row"}>{title}</Title>
          {children && <div className="mt-2 lap:mt-1 max-w-[44em] text-soft">{children}</div>}
          {action && (
            <button type="button" onClick={action.onClick} className={`mt-4 lap:mt-3 ${BUTTON_SECONDARY}`}>
              {action.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Where something will be, at its real size. It holds still: nothing moves on load (DESIGN.md). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`rounded-segment bg-board ${className}`} />;
}
