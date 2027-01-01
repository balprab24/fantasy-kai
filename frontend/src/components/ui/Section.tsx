import { useId } from "react";

/**
 * A part of a page: its heading, a note and a control across from it (the note under it, on a phone),
 * and a line under them. What follows stands on the page itself, never in a box (DESIGN.md).
 */
export function Section({
  title,
  note,
  action,
  children,
}: {
  title: string;
  /** What the part covers, in a few words. */
  note?: React.ReactNode;
  /** A control for this part alone. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0">
      <header className="flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-line pb-4 lap:gap-x-4 lap:gap-y-2 lap:pb-3">
        <div className="flex min-w-0 flex-1 flex-col gap-x-8 gap-y-1 md:flex-row md:items-baseline md:justify-between lap:gap-x-4">
          <h2 id={id} className={`break-words ${SECTION_HEADING}`}>
            {title}
          </h2>
          {note && <p className="type-small text-soft">{note}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** The type of a part's heading, for the panel's own. */
export const SECTION_HEADING = "type-row text-[23px] md:text-[24px] lap:text-part";
