"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountButton } from "./AccountButton";
import { Brand } from "./Brand";
import { PRIMARY_NAV, isActive } from "./nav";

/**
 * The header over every product page: the brand, the pages, the way out. It scrolls away with the
 * page, as the design's does, and a list's own labels take the top of the screen instead.
 *
 * Below md the pages move to the bar under the thumb (`TabBar`), and this keeps the brand and the
 * account.
 */
export function TopNav() {
  const pathname = usePathname();
  return (
    <header className="relative z-[5] border-bar md:border-b">
      <div className="page-width flex h-14 items-center gap-[clamp(18px,2.4vw,40px)] md:h-16">
        <Brand href="/rankings" />
        <nav aria-label="Main" className="hidden gap-[clamp(13px,1.65vw,26px)] md:flex">
          {PRIMARY_NAV.map((item) => {
            const active = isActive(item.href, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative py-5 text-[15.5px] leading-6 whitespace-nowrap hover:transition-colors hover:text-lit ${active ? "font-semibold" : "text-soft"}`}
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
