/** Next's link and router, for a component rendered without an app around it (`components.ts`). */
import { createElement, type ReactNode } from "react";

let path = "/";
let query = "";

/** Where the page under test is, and what its address asks for. */
export function visit(pathname: string, search = "") {
  path = pathname;
  query = search;
}

/** Every address the page under test was sent to, oldest first. */
export const pushed: string[] = [];

export const usePathname = () => path;

/** The part of the address after a league's own: "matchup" in /teams/2/matchup. */
export const useSelectedLayoutSegment = () => path.split("/")[3] ?? null;

export const useSearchParams = () => new URLSearchParams(query);

export const useRouter = () => ({ push: (href: string) => void pushed.push(href) });

export default function Link({ href, children, ...rest }: { href: string; children?: ReactNode }) {
  const attributes: Record<string, unknown> = { ...rest };
  // Next's own props, which it keeps to itself and never writes to the page.
  delete attributes.scroll;
  delete attributes.prefetch;
  return createElement("a", { href, ...attributes }, children);
}
