/** Next's link and router, for a component rendered without an app around it (`components.ts`). */
import { createElement, type ReactNode } from "react";

let path = "/";

/** Where the page under test is. */
export function visit(pathname: string) {
  path = pathname;
}

/** Every address the page under test was sent to, oldest first. */
export const pushed: string[] = [];

export const usePathname = () => path;

/** No page under test is opened with a query. */
export const useSearchParams = () => new URLSearchParams();

export const useRouter = () => ({ push: (href: string) => void pushed.push(href) });

export default function Link({ href, children, ...rest }: { href: string; children?: ReactNode }) {
  const attributes: Record<string, unknown> = { ...rest };
  // Next's own props, which it keeps to itself and never writes to the page.
  delete attributes.scroll;
  delete attributes.prefetch;
  return createElement("a", { href, ...attributes }, children);
}
