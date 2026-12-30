"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui/StatusMessage";
import { useAuth } from "@/lib/auth";

/**
 * The product is for members. A signed-out visitor is sent to sign in, with
 * the page they asked for carried along so signing in lands them on it.
 *
 * `window.location`, read inside the effect, and not `useSearchParams`: these
 * routes are prerendered, and `useSearchParams` there needs a Suspense boundary
 * that `next dev` does not ask for and `npm run build` does. The effect only
 * ever runs in a browser, where the location is simply there.
 *
 * Nothing under the gate renders until the session is known, so a signed-out
 * visitor never sees a board start to load and then vanish -- and no query
 * goes out on their behalf in the meantime.
 */
export function RequireAccount({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status !== "signed-out") return;
    const here = window.location.pathname + window.location.search;
    router.replace(`/login?next=${encodeURIComponent(here)}`);
  }, [status, router]);

  if (status === "signed-in") return <>{children}</>;
  return (
    <div className="page-width pt-3.5 md:pt-13 lap:pt-3" aria-busy="true">
      <span className="sr-only">Checking your account</span>
      <Skeleton className="h-10 w-72 max-w-full md:h-14 md:w-[30rem] lap:h-control" />
      <Skeleton className="mt-4 h-5 w-96 max-w-full" />
      <Skeleton className="mt-8 h-11 w-full lap:mt-4 lap:h-control" />
    </div>
  );
}
