import type { Metadata } from "next";
import { CREDITS } from "@/components/Attribution";
import { AppShell } from "@/components/shell/AppShell";
import { Facts } from "@/components/ui/Facts";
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
        <Facts facts={CREDITS} />
      </div>
    </AppShell>
  );
}
