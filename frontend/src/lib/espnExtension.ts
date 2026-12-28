import { readEspnFile, type EspnFile } from "./espn";
import type { EspnLeague, EspnQuestion, FindAnswer, FoundLeague, ReadAnswer, WhyNot } from "./espnMessages";

/**
 * Our side of the browser extension that reads a private ESPN league as its member (`extension/`). A question is only
 * ever sent from a press, so there is no asking whether it is installed before one.
 */

/** The extension's id in the Chrome Web Store. A typo fails the build (`next.config.ts`) and not a member. */
export function extensionId(setting: string | undefined): string | null {
  if (!setting) return null;
  if (!/^[a-p]{32}$/.test(setting)) throw new Error("NEXT_PUBLIC_ESPN_EXTENSION_ID isn't an extension's id: 32 letters from a to p");
  return setting;
}

/**
 * Whether the site offers it at all. Null, and nobody is told about it, until it can be installed: this is the setting
 * that turns it on.
 */
export const EXTENSION_ID = extensionId(process.env.NEXT_PUBLIC_ESPN_EXTENSION_ID);
export const EXTENSION_PAGE = `https://chromewebstore.google.com/detail/${EXTENSION_ID}`;

interface Browser {
  userAgentData?: { mobile: boolean; brands: { brand: string }[] };
}

/** Chrome, Edge and the others made from it, on a computer. A phone's have no extensions, and Safari and Firefox have other ones. */
export const takesExtension = ({ userAgentData: about }: Browser) =>
  about !== undefined && !about.mobile && about.brands.some(({ brand }) => brand === "Chromium");

const WORDS: Record<WhyNot | "NOT_INSTALLED", string> = {
  NOT_INSTALLED: "The Fantasy Kai extension isn’t in this browser.",
  NONE_FOUND: "We didn’t find a football league on your ESPN page. Sign in to ESPN in this browser, then try again.",
  NOT_SHOWN: "ESPN didn’t show us that league. Sign in to ESPN with the account that’s in it, then try again.",
  GONE: "ESPN has no league with that number any more.",
  UNREADABLE: "ESPN sent something we couldn’t read as a league. Try again in a moment.",
  DOWN: "ESPN could not be reached. Try again in a moment.",
  BUSY: "It’s still on your last request. Give it a few seconds, then try again.",
  NOT_ALLOWED: "The extension didn’t take that. Reload this page, then try again.",
  STOPPED: "The extension stopped before it was done. Try again.",
};

/** The reason it gave, if it is one we know. */
const known = (why: unknown): WhyNot => (typeof why === "string" && Object.hasOwn(WORDS, why) ? (why as WhyNot) : "STOPPED");

/** Why the extension has nothing for us, in words for the member. */
export class ExtensionError extends Error {
  why: WhyNot | "NOT_INSTALLED";

  constructor(why: WhyNot | "NOT_INSTALLED") {
    super(WORDS[why]);
    this.why = why;
  }
}

export const notInstalled = (error: unknown) => error instanceof ExtensionError && error.why === "NOT_INSTALLED";

/** What Chrome gives a page that an extension may hear from. */
interface PageRuntime {
  sendMessage(extension: string, message: EspnQuestion, answered: (answer: unknown) => void): void;
  lastError?: { message?: string };
}

/** Longer than the extension ever takes over a league. */
const PATIENCE_MS = 120_000;

/** Chrome carries it to the extension with that id and to no other, so an answer can only be its own. */
function ask(question: EspnQuestion, extension: string | null = EXTENSION_ID): Promise<unknown> {
  const runtime = (globalThis as { chrome?: { runtime?: PageRuntime } }).chrome?.runtime;
  return new Promise((answered, failed) => {
    // A page has no `sendMessage` until some extension may hear from it.
    if (extension === null || typeof runtime?.sendMessage !== "function") return failed(new ExtensionError("NOT_INSTALLED"));
    const waiting = setTimeout(() => failed(new ExtensionError("STOPPED")), PATIENCE_MS);
    runtime.sendMessage(extension, question, (answer) => {
      clearTimeout(waiting);
      const error = runtime.lastError;
      if (error) failed(new ExtensionError(/receiving end does not exist/i.test(error.message ?? "") ? "NOT_INSTALLED" : "STOPPED"));
      else answered(answer);
    });
  });
}

/** The leagues of whoever is signed in to ESPN in this browser. */
export async function findLeagues(season: number): Promise<FoundLeague[]> {
  return leaguesIn<FindAnswer & { ok: true }>(await ask({ ask: "find", season }));
}

/**
 * Those leagues, one answer for each: what is sent to our server, or why there is none. Cut down once more here, by the
 * code that reads a member's file, so nothing we don't use goes further whatever the extension says.
 */
export async function readLeagues(wanted: readonly EspnLeague[]): Promise<(EspnFile | ExtensionError)[]> {
  const read = leaguesIn<ReadAnswer & { ok: true }>(await ask({ ask: "read", leagues: wanted.map(({ id, season }) => ({ id, season })) }));
  return wanted.map(({ id, season }) => {
    const one = read.find((league) => league.id === id && league.season === season);
    if (one === undefined) return new ExtensionError("STOPPED");
    if ("why" in one) return new ExtensionError(known(one.why));
    try {
      const file = readEspnFile(JSON.stringify(one.league));
      return file.externalLeagueId === id && file.season === season ? file : new ExtensionError("UNREADABLE");
    } catch {
      return new ExtensionError("UNREADABLE");
    }
  });
}

/** One league, or the reason there is none. */
export async function readLeague(wanted: EspnLeague): Promise<EspnFile> {
  const [file] = await readLeagues([wanted]);
  if (file instanceof ExtensionError) throw file;
  return file;
}

function leaguesIn<A extends { leagues: unknown[] }>(answer: unknown): A["leagues"] {
  const { ok, leagues, why } = (answer ?? {}) as { ok?: boolean; leagues?: unknown; why?: unknown };
  if (ok === true && Array.isArray(leagues)) return leagues;
  throw new ExtensionError(known(why));
}
