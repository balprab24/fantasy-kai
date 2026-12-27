/**
 * Where signing in sends you afterwards. Pure: no React and no browser, so `tests/lib.test.ts` can
 * load it.
 */

/** Where a member lands when there is nowhere better to send them. */
export const HOME_FOR_MEMBERS = "/rankings";

/** A page that makes no sense to be sent back to once signed in. */
const AUTH_PAGES = new Set(["/login", "/register"]);

/**
 * The `next` a sign-in page was handed, if it is safe to follow; otherwise null.
 *
 * `next` arrives in a URL anyone can write, so following it blindly is an open
 * redirect: `/login?next=//evil.example` signs you in and hands you to a
 * stranger who can then ask for your password again. Checking the string's
 * shape is the trap -- `/\evil.example` and `/<tab>/evil.example` both look
 * like paths and both leave the site, because the URL parser treats a
 * backslash as a slash and drops tabs and newlines. So the check asks the same
 * parser the browser will use: resolve it against a stand-in origin and
 * accept it only if it is still on that origin.
 *
 * And then asks again, of what it is about to return. Resolving is not
 * idempotent: `/..//evil.example` resolves *on this origin* to the path
 * `//evil.example` -- and that path, handed to the router, is a host. The
 * first version of this function stopped after one resolution and let it
 * through; `tests/lib.test.ts` caught it by resolving the output.
 */
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/")) return null;
  const origin = "https://fantasykai.invalid";
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  if (AUTH_PAGES.has(url.pathname)) return null;
  const out = url.pathname + url.search + url.hash;
  if (out.startsWith("//") || new URL(out, origin).origin !== origin) return null;
  return out;
}
