"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountButton } from "./AccountButton";
import { Brand } from "./Brand";
import { Icon } from "../ui/Icon";
import { ThemeSwitch } from "../ui/ThemeSwitch";
import { MORE, PRIMARY_NAV, currentOf, isActive, onTheBar } from "./nav";

/**
 * The header over every product page: the brand, the pages, the theme, the way out. It is as wide as the widest
 * page, so nothing in it moves from one to the next, and it scrolls away with a page that scrolls. A phone keeps it:
 * there it sticks to the top, with a list's column names under it (57px, which `app/globals.css` and the list count on).
 *
 * Below md the pages move to the bar under the thumb (`TabBar`), and this keeps the rest, or the way back to More
 * on a page that is one level under it. From md to xl the pages that don't fit are behind More too, and below lg so is
 * the theme.
 */
export function TopNav() {
  const pathname = usePathname();
  const back = PRIMARY_NAV.some((item) => item.back && isActive(item.href, pathname));
  return (
    <header className="relative z-[5] border-b border-bar max-md:sticky max-md:top-0 max-md:z-20 max-md:bg-night">
      <div className="app-width flex h-14 items-center gap-[clamp(14px,2vw,28px)] lap:h-top lap:gap-8">
        {back && (
          <Link href={MORE.href} className="-ml-1.5 flex h-11 items-center gap-2 pr-3 text-[17px] text-soft hover:transition-colors hover:text-lit md:hidden">
            <Icon name="chevronLeft" size={20} />
            {MORE.label}
          </Link>
        )}
        <span className={back ? "max-md:hidden" : ""}>
          <Brand href="/rankings" />
        </span>
        <nav aria-label="Main" className="hidden h-full gap-[clamp(14px,1.8vw,24px)] md:flex lap:gap-[clamp(12px,1.5vw,26px)]">
          {[...PRIMARY_NAV, MORE].map((item) => {
            const active = currentOf(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active}
                className={`flex h-full items-center border-b-2 text-[15px] lap:text-note whitespace-nowrap focus-visible:-outline-offset-2 hover:transition-colors hover:text-lit ${item === MORE ? "xl:hidden" : onTheBar(item) ? "" : "max-xl:hidden"} ${active ? "border-lit font-semibold" : "border-transparent text-soft"}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-5 lap:gap-3.5">
          <ThemeSwitch className="max-lg:hidden" />
          <AccountButton />
        </div>
      </div>
    </header>
  );
}
