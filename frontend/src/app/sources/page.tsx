import type { Metadata } from "next";
import { CREDITS } from "@/components/Attribution";
import { AppShell } from "@/components/shell/AppShell";
import { PageHead } from "@/components/ui/PageHead";

export const metadata: Metadata = { title: "Data sources, Fantasy Kai" };

/**
 * Who the site's data is from, and under which licenses. Every signed-in page links here. It has the product's frame and
 * not its gate: the credits are for anybody, so it is outside `app/(app)` and not one of `lib/memberHint.ts`'s routes.
 */
export default function SourcesPage() {
  return (
    <AppShell sources={false}>
      <div className="page-width">
        <PageHead title="Data sources" />
        <dl className="mt-6 mb-12 max-w-[56em] border-b border-line lap:mb-9 lap:leading-5">
          {CREDITS.map(({ name, say }) => (
            <div key={name} className="grid gap-x-8 gap-y-1 border-t border-line py-4 md:grid-cols-[190px_minmax(0,1fr)] lap:py-3">
              <dt className="font-semibold">{name}</dt>
              <dd className="text-soft">{say}</dd>
            </div>
          ))}
        </dl>
      </div>
    </AppShell>
  );
}
