import { Attribution } from "@/components/Attribution";
import { TopBar } from "./TopBar";
import { Sidebar } from "./Sidebar";

/**
 * The frame every product page sits in: the bar, one content column, and the
 * attribution footer -- which is here, and not on any one page, because the
 * licence requires it everywhere. Pages own their own width inside it.
 *
 * The skip link is the first thing a keyboard reaches, so it gets past the bar
 * and the rail -- five Tab stops at 1440px (wordmark, Sign out, three
 * sections), two on a phone -- with one Tab and an Enter. It is hidden until
 * focused. `main` takes focus from it (tabIndex -1: focusable, but
 * never a Tab stop of its own) and leaves the sticky bar's height clear above
 * it when the jump scrolls.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-float"
      >
        Skip to content
      </a>
      <TopBar />
      <Sidebar />
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 scroll-mt-14 focus:outline-none lg:pl-[88px]">
        {children}
      </main>
      <div className="lg:pl-[88px]"><Attribution /></div>
    </div>
  );
}
