/**
 * The page's one panel, for the detail behind a choice: `board` ground, 18px corners (DESIGN.md,
 * "One panel per page at most"). On a phone it is the full width of the screen, square, and it goes
 * where the page puts it -- inside the list, under the row it belongs to. From lg it stands beside
 * the list and stays put while the list scrolls.
 */
export function DetailPanel({
  label,
  sticky = true,
  className = "",
  children,
}: {
  /** What it is about, for the landmark's name. */
  label: string;
  /** Off for a panel taller than a screen, which would hide its own end. */
  sticky?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <aside
      aria-label={label}
      className={`-mx-5 min-w-0 overflow-clip bg-board px-5 pt-[22px] pb-[26px] md:mx-0 md:rounded-panel md:px-8 md:pt-[30px] lap:rounded-list lap:px-inset lap:pt-5 lap:pb-inset ${
        sticky ? "lg:sticky lg:top-6" : ""
      } ${className}`}
    >
      {children}
    </aside>
  );
}

/** A part of the panel, under a line of its own. */
export function PanelPart({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <div className={`mt-[22px] lap:mt-5 border-t border-seam pt-[18px] lap:pt-4 ${className}`}>{children}</div>;
}
