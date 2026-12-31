import type { ReactNode } from "react";

/**
 * The top of a list page: its name, small, and everything the page can be asked for beside it, in one row where it
 * fits. A phone's tabs say which page this is, so there the name is for a screen reader alone and the row is the
 * controls'.
 */
export function PageBar({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-2.5 pb-3 md:gap-y-3 md:py-3.5 lap:gap-x-[7px] lap:full:gap-x-4 lap:gap-y-3 lap:pt-5 lap:pb-[18px]">
      <h1 className="text-[26px] lap:text-title leading-tight font-[620] tracking-[-0.02em] [font-stretch:118%] max-md:sr-only md:mr-2 lap:mr-1.5">{title}</h1>
      {children}
    </div>
  );
}
