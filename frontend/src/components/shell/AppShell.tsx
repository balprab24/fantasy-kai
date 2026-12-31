import { PrivacyFooter, SourcesFooter } from "@/components/Attribution";
import { TabBar } from "./TabBar";
import { TopNav } from "./TopNav";

/**
 * The frame every product page sits in: the header, the page, the link to the data's sources -- which is
 * here, and not on any one page, because the licence requires it everywhere -- and on a phone the tab bar.
 * A list page on a laptop has it at the end of its list instead (Attribution.tsx).
 * A page sets its own width inside it: `page-width` for one that is read, `app-width` for one that is worked in.
 *
 * The skip link is the first thing a keyboard reaches, so it gets past the header with one Tab and
 * an Enter. It is hidden until focused. `main` takes focus from it (tabIndex -1: focusable, but
 * never a Tab stop of its own).
 */
export function AppShell({ sources = true, children }: {
  /** Off for the page that link opens, which has one to /privacy instead. */
  sources?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div data-app className="flex min-h-dvh flex-col lap:text-body lap:leading-[1.4]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-fill focus:px-4 focus:py-3 focus:font-semibold focus:text-on-fill"
      >
        Skip to content
      </a>
      <TopNav />
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
        {children}
      </main>
      {sources ? <SourcesFooter /> : <PrivacyFooter />}
      <TabBar />
    </div>
  );
}
