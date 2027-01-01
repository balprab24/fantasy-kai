"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Brand } from "@/components/shell/Brand";
import { useAuth } from "@/lib/auth";
import { HOME_FOR_MEMBERS } from "@/lib/landing";

/**
 * The top of the landing page: the lamps and the name, and the sign-in. It scrolls away with the page, and offers only
 * the sign-in because the page's own button is the ask. No theme switch: this page is dark whatever was chosen
 * (`lib/theme.ts`). The sign-in pages have their own header (`app/(auth)/layout.tsx`).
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
    <header className="absolute inset-x-0 top-0 z-30">
      <div className="landing-width flex h-14 items-center justify-between min-[48rem]:h-[76px]">
        <Brand large />
        <Link href="/login" className="inline-flex h-11 items-center text-[16px] whitespace-nowrap hover:transition-colors hover:text-lit">
          Sign in
        </Link>
      </div>
    </header>
  );
}
