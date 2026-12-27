"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Brand } from "@/components/shell/Brand";
import { ThemeSwitch } from "@/components/ui/ThemeSwitch";
import { useAuth } from "@/lib/auth";
import { HOME_FOR_MEMBERS } from "@/lib/landing";

/**
 * The top of the landing page: the lamps and the name, the theme and the sign-in. It lies over the map, which is
 * night in either theme, so it is too. It scrolls away with the page, and offers only the sign-in because the
 * page's own button is the ask. The sign-in pages have their own (`app/(auth)/layout.tsx`).
 *
 * A member who arrives here is sent on to the board: the landing page is for people deciding
 * whether to join. While the session is still being restored the bar shows the signed-out link,
 * not a gap -- nearly everyone here is signed out, and a member is about to leave the page anyway.
 */
export function SiteHeader() {
  const router = useRouter();
  const { status } = useAuth();

  useEffect(() => {
    if (status === "signed-in") router.replace(HOME_FOR_MEMBERS);
  }, [status, router]);

  return (
    <header data-theme="dark" className="absolute inset-x-0 top-0 z-30">
      <div className="landing-width flex h-14 items-center justify-between md:h-[76px]">
        <Brand large />
        <div className="flex items-center gap-3 md:gap-6">
          <ThemeSwitch />
          <Link href="/login" className="inline-flex h-11 items-center text-[16px] whitespace-nowrap hover:transition-colors hover:text-lit">
            Sign in
          </Link>
        </div>
      </div>
    </header>
  );
}
