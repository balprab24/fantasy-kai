import { Attribution } from "@/components/Attribution";
import { SiteHeader } from "@/components/landing/SiteHeader";

/**
 * The landing page's frame. No product nav -- there is nothing to navigate to
 * until you are a member -- but the attribution footer all the same, because the
 * landing page shows nflverse figures and the licence asks for credit wherever
 * they appear. The sign-in pages have a frame of their own, `app/(auth)`.
 *
 * The product's own colours, type and parts (owner brief 2026-10-19): this is
 * its front room. Always its dark palette, whatever theme was chosen (owner
 * decision 2026-12-27, `lib/theme.ts`): the page is about lights at night.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <Attribution privacy />
    </div>
  );
}
