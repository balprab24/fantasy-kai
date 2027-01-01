/**
 * The top of a page: its headline, which is the answer and never the page's name (DESIGN.md), and
 * the lines under it that say where the answer comes from.
 */
export function PageHead({
  title,
  children,
  aside,
}: {
  title: React.ReactNode;
  /** The lines under the headline: phrasing content, set as one paragraph. */
  children?: React.ReactNode;
  /** A figure or a control across from the headline, from md up; under it on a phone. */
  aside?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-x-10 gap-y-5 pt-3.5 md:flex-row md:items-end md:justify-between md:pt-13 lap:gap-x-6 lap:gap-y-2 lap:pt-6">
      <div className="min-w-0">
        <h1 className="type-title break-words">{title}</h1>
        {children && (
          <p className="mt-2.5 max-w-[44em] text-[15.5px] leading-[22px] text-soft md:mt-3.5 md:text-[17px] md:leading-[26px] lap:mt-1.5 lap:max-w-[72em] lap:text-note lap:leading-[1.4]">
            {children}
          </p>
        )}
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </header>
  );
}
