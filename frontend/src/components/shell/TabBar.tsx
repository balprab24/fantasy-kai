"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { MORE, MORE_NAV, TAB_NAV, isActive } from "./nav";

/**
 * The phone's nav, at the bottom of the screen where a thumb is: the first pages of the top nav, and
 * More for the rest, which is lit on those pages too.
 * It is the last thing in the page and sticks to the bottom edge while the page scrolls, so nothing
 * has to be padded to clear it. The current page is brighter, heavier and says so to a screen
 * reader; its icon is lit.
 */
export function TabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-20 flex border-t border-bar bg-board pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {TAB_NAV.map((item) => {
        const here = isActive(item.href, pathname);
        const active = here || (item === MORE && MORE_NAV.some(({ href }) => isActive(href, pathname)));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={here ? "page" : active ? "true" : undefined}
            className={`flex h-[63px] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[12.5px] leading-none whitespace-nowrap focus-visible:-outline-offset-2 ${active ? "font-[620]" : "text-mute"}`}
          >
            <Icon name={item.icon} size={23} className={active ? "text-lit" : ""} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
