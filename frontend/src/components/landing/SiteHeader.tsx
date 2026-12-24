"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Brand } from "@/components/shell/Brand";
import { BUTTON_SECONDARY } from "@/components/ui/buttons";
import { useAuth } from "@/lib/auth";
import { HOME_FOR_MEMBERS } from "@/lib/landing";

/**
 * The top of the public pages: the lamps and the name, and the way in. It scrolls away with the
 * page and nothing about it changes on the way. On the landing page it lies over the map and offers
 * only the sign-in, because the page's own button is the ask; each sign-in page leaves out the link
 * to itself.
 *
 * A member who arrives at `/` is sent on to the board: the landing page is for people deciding
 * whether to join. While the session is still being restored the bar shows the signed-out links,
 * not a gap -- nearly everyone here is signed out, and a member is about to leave the page anyway.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { status } = useAuth();
  const onLanding = pathname === "/";

  useEffect(() => {
    if (onLanding && status === "signed-in") router.replace(HOME_FOR_MEMBERS);
  }, [onLanding, status, router]);

  return (
    <header className={onLanding ? "absolute inset-x-0 top-0 z-30" : ""}>
      <div className={`flex h-14 items-center justify-between md:h-[76px] ${onLanding ? "landing-width" : "page-width"}`}>
        <Brand large />
        <div className="flex items-center gap-5">
          {pathname !== "/login" && (
            <Link href="/login" className={`inline-flex h-11 items-center text-[16px] whitespace-nowrap hover:transition-colors hover:text-lit ${onLanding ? "" : "text-soft"}`}>
              Sign in
            </Link>
          )}
          {pathname !== "/register" && !onLanding && (
            <Link href="/register" className={BUTTON_SECONDARY}>
              Join the Kai
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
