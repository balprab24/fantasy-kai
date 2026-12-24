import { Suspense } from "react";
import { InjuriesFallback, InjuriesWorkspace } from "@/components/injuries/InjuriesWorkspace";

/**
 * Injuries: who is hurt, the odds each one plays, and who is next.
 *
 * Suspense because the workspace reads its filter from the URL on a prerendered route
 * (docs/development.md): without a boundary the build fails.
 */
export default function InjuriesPage() {
  return (
    <Suspense fallback={<InjuriesFallback />}>
      <InjuriesWorkspace />
    </Suspense>
  );
}
