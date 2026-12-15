import { Suspense } from "react";
import { WeekWorkspace, WeekWorkspaceFallback } from "@/components/week/WeekWorkspace";

/**
 * This Week -- the week's projections under the member's ruleset (docs/frontend-rescope.md step 2).
 *
 * Suspense because the workspace reads `profileId` from the URL, and this route is prerendered:
 * without a boundary the build fails (docs/development.md), and with one only the list waits for
 * the browser.
 */
export default function WeekPage() {
  return (
    <Suspense fallback={<WeekWorkspaceFallback />}>
      <WeekWorkspace />
    </Suspense>
  );
}
