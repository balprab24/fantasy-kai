"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "@/components/shell/Brand";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui/buttons";
import { useAuth } from "@/lib/auth";
import { CLOSING_ID, HERO_JOIN_ID, HOME_FOR_MEMBERS, LANDING_SECTIONS } from "@/lib/landing";
import { useActiveSection, useAnyOnScreen } from "./useActiveSection";

const SECTION_IDS = LANDING_SECTIONS.map((s) => s.id);
/** Module-level so the observers' effects see the same array every render. */
const NO_SECTIONS: string[] = [];
const PAGE_ASKS = [HERO_JOIN_ID, CLOSING_ID];

/**
 * The bar above the landing page and the sign-in pages, in the vocabulary of
 * the product's own (`shell/TopNav.tsx`), so the two read as one product: the
 * lamps and the name, plain links, one lit action.
 *
 * Its links do not open the features -- they jump to the part of the page
 * that shows each one, and the one being read is marked with a short lit bar.
 * Opening the feature itself takes an account. They are the landing page's
 * alone: on sign-in and register the page is the task. Below lg they step
 * away: scrolling is the navigation.
 *
 * "Join the Kai" is an outline while the page's own ask is in view (the hero's
 * button, the closing form) and becomes the lit button once neither is: one
 * lit action on screen at a time, and always one within reach. A phone has
 * room for one word at the end of the bar, so it shows the sign-in until the
 * join is needed.
 *
 * A member who arrives at `/` is sent on to the board: the landing page is
 * for people deciding whether to join. While the session is still being
 * restored the bar shows the signed-out buttons, not a gap -- nearly everyone
 * here is signed out, and a member is about to leave the page anyway.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { status } = useAuth();
  const onLanding = pathname === "/";
  const active = useActiveSection(onLanding ? SECTION_IDS : NO_SECTIONS);
  const askInView = useAnyOnScreen(onLanding ? PAGE_ASKS : NO_SECTIONS);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 4);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);

  useEffect(() => {
    if (onLanding && status === "signed-in") router.replace(HOME_FOR_MEMBERS);
  }, [onLanding, status, router]);

  const joinIsLit = onLanding && !askInView;

  return (
    <header className={`sticky top-0 z-30 border-b bg-night ${scrolled ? "border-bar" : "border-transparent"}`}>
      <div className="page-width flex h-16 items-center gap-[clamp(18px,2.4vw,40px)] md:h-[76px]">
        <Brand large />
        {/* Only on the landing page: on sign-in the page is the task, and links into
            another page's sections read as places a visitor cannot go yet. */}
        {onLanding && (
          <nav aria-label="On this page" className="hidden lg:block">
            <ul className="flex items-center gap-[clamp(13px,1.65vw,26px)]">
              {LANDING_SECTIONS.map((section) => {
                const current = active === section.id;
                return (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      aria-current={current ? "location" : undefined}
                      className={`relative block py-5 text-[15.5px] leading-6 whitespace-nowrap transition-colors hover:text-lit ${current ? "font-semibold" : "text-soft"}`}
                    >
                      {section.label}
                      {current && <span aria-hidden className="absolute bottom-[9px] left-1/2 h-[3px] w-[18px] -translate-x-1/2 rounded-full bg-lit" />}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        <div className="ml-auto flex items-center gap-5">
          {/* Each sign-in page leaves out the link to itself. */}
          {pathname !== "/login" && (
            <Link
              href="/login"
              className={`inline-flex h-11 items-center text-[16px] whitespace-nowrap text-soft transition-colors hover:text-lit ${joinIsLit ? "max-md:hidden" : ""}`}
            >
              Sign in
            </Link>
          )}
          {pathname !== "/register" && (
            <Link
              href="/register"
              className={`${joinIsLit ? BUTTON_PRIMARY : BUTTON_SECONDARY} ${onLanding && !joinIsLit ? "max-md:hidden" : ""}`}
            >
              Join the Kai
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
