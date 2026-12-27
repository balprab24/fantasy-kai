import { Attribution } from "@/components/Attribution";
import { SiteHeader } from "@/components/landing/SiteHeader";

/**
 * The landing page's frame. No product nav -- there is nothing to navigate to
 * until you are a member -- but the attribution footer all the same, because the
 * landing page shows nflverse figures and the licence asks for credit wherever
 * they appear. The sign-in pages have a frame of their own, `app/(auth)`.
 *
 * The same palettes as the product (owner brief 2026-10-19): the public
 * pages are the product's front room, so a visitor sees the product's own
 * colours, type and parts before they join -- and signing in changes the page,
 * not the world. In light, the map and the picture at the end stay night.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <Attribution />
    </div>
  );
}
