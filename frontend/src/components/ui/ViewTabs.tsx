import Link from "next/link";

/**
 * The views of one page, each at its own address, in the look of `Segmented`: links and not a choice, so a view can be
 * opened in a new tab and Back goes to the last one.
 *
 * On a phone it fills the row, like the other trays.
 */
export function ViewTabs({ label, views, className = "" }: {
  /** What they are views of, for a screen reader. */
  label: string;
  views: readonly { label: string; href: string; current: boolean }[];
  className?: string;
}) {
  return (
    <nav aria-label={label} className={`min-w-0 max-md:w-full ${className}`}>
      <ul className="inline-flex max-w-full rounded-[10px] bg-tray px-[3px] max-md:flex">
        {views.map((view) => (
          <li key={view.href} className="min-w-0 max-md:flex-1">
            {/* All of the tray's height can be pressed: 44px on a phone. */}
            <Link href={view.href} aria-current={view.current ? "page" : undefined} className="group block py-[3px] outline-none">
              <span className="flex h-[38px] touch:h-[38px] min-w-10 items-center justify-center rounded-segment px-1.5 text-[15px] whitespace-nowrap text-soft group-hover:text-text group-focus-visible:outline-2 group-focus-visible:-outline-offset-1 group-focus-visible:outline-lit group-aria-[current=page]:bg-chosen group-aria-[current=page]:font-semibold group-aria-[current=page]:text-text group-aria-[current=page]:shadow-lift hover:transition-colors md:h-[34px] md:px-[13px] lap:h-press lap:px-2.5 lap:text-note">
                {view.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
