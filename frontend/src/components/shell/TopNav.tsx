"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountButton } from "./AccountButton";
import { Brand } from "./Brand";
import { Icon } from "../ui/Icon";
import { MORE, PRIMARY_NAV, currentOf, isActive, onTheBar } from "./nav";

/**
 * The header over every product page: the brand, the pages, the way out. It scrolls away with the
 * page, as the design's does, and a list's own labels take the top of the screen instead.
 *
 * Below md the pages move to the bar under the thumb (`TabBar`), and this keeps the brand and the
 * account, or the way back to More on a page that is one level under it. From md to lg the pages that
 * don't fit are behind More too.
 */
export function TopNav() {
  const pathname = usePathname();
  const back = PRIMARY_NAV.some((item) => item.back && isActive(item.href, pathname));
  return (
    <header className="relative z-[5] border-bar md:border-b">
      <div className="page-width flex h-14 items-center gap-[clamp(18px,2.4vw,40px)] md:h-16">
        {back && (
          <Link href={MORE.href} className="-ml-1.5 flex h-11 items-center gap-2 pr-3 text-[17px] text-soft hover:transition-colors hover:text-lit md:hidden">
            <Icon name="chevronLeft" size={20} />
            {MORE.label}
          </Link>
        )}
        <span className={back ? "max-md:hidden" : ""}>
          <Brand href="/rankings" />
        </span>
        <nav aria-label="Main" className="hidden gap-[clamp(13px,1.65vw,26px)] md:flex">
          {[...PRIMARY_NAV, MORE].map((item) => {
            const active = currentOf(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active}
                className={`relative py-5 text-[15.5px] leading-6 whitespace-nowrap hover:transition-colors hover:text-lit ${item === MORE ? "lg:hidden" : onTheBar(item) ? "" : "max-lg:hidden"} ${active ? "font-semibold" : "text-soft"}`}
              >
                {item.label}
                {active && <span aria-hidden className="absolute bottom-[9px] left-1/2 h-[3px] w-[18px] -translate-x-1/2 rounded-full bg-lit" />}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto">
          <AccountButton />
        </div>
      </div>
    </header>
  );
}
