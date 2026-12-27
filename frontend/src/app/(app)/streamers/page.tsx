import { Suspense } from "react";
import { StreamersFallback, StreamersWorkspace } from "@/components/streamers/StreamersWorkspace";

/**
 * Kickers and defenses: who to add this week, and why.
 *
 * Suspense because the workspace reads its filter from the URL on a prerendered route
 * (docs/development.md): without a boundary the build fails.
 */
export default function StreamersPage() {
  return (
    <Suspense fallback={<StreamersFallback />}>
      <StreamersWorkspace />
    </Suspense>
  );
}
