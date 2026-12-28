/** Who may ask, and what for. Pure: tests/questions.test.ts. */
import type { EspnLeague, EspnQuestion } from "../../frontend/src/lib/espnMessages.ts";

/** Nobody is in more leagues than this, and each one read is about 10 MB. */
export const MOST_LEAGUES = 25;

/** The sites in the manifest, which is the only list of them there is. */
export const sitesOf = (matches: readonly string[]) => matches.map((match) => new URL(match.replace(/\*$/, "")).origin);

/**
 * Whether somebody just pressed a button on our own page. Chrome lets nobody else reach this extension, and this checks
 * it again: the page itself and not a frame in it, on one of our addresses, and the one that is showing in its window.
 */
export function mayAsk(sender: MessageSender, sites: readonly string[]): boolean {
  return (
    sender.id === undefined &&
    sender.origin !== undefined &&
    sites.includes(sender.origin) &&
    sender.frameId === 0 &&
    sender.tab?.active === true &&
    sender.documentLifecycle === "active"
  );
}

/** A question we know, built again from its parts, or null. No address is ever taken from it. */
export function questionOf(message: unknown): EspnQuestion | null {
  const { ask, season, leagues } = fields(message);
  if (ask === "find") return isSeason(season) ? { ask, season } : null;
  if (ask !== "read" || !Array.isArray(leagues) || leagues.length < 1 || leagues.length > MOST_LEAGUES) return null;
  const wanted: EspnLeague[] = [];
  for (const one of leagues) {
    const { id, season: of } = fields(one);
    if (typeof id !== "string" || !/^[1-9]\d{0,9}$/.test(id) || !isSeason(of)) return null;
    wanted.push({ id, season: of });
  }
  return { ask, leagues: wanted };
}

const fields = (value: unknown) => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});

/** Seasons that ESPN's address answers for. */
export const isSeason = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 2018 && Number(value) <= 2100;
