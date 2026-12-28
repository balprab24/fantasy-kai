/** Reading one league from ESPN, cut down to what we use before it goes any further. */
import { EspnFileError, espnDataPage, openEspnFile, type EspnFile } from "../../frontend/src/lib/espn.ts";
import type { EspnLeague, NotRead } from "../../frontend/src/lib/espnMessages.ts";

/** Why a league couldn't be read. */
export class NotReadError extends Error {
  why: NotRead;

  constructor(why: NotRead) {
    super(why);
    this.why = why;
  }
}

/** Enough for a league's name and its teams'. The rest is 10 MB. */
const NAMES = ["mSettings", "mTeam"];
const PATIENCE_MS = 60_000;

/** All that we use of a league, with nobody's name in it. */
export async function readLeague(league: EspnLeague): Promise<EspnFile> {
  const file = await read(league);
  // With nobody to look for, a name could still be in there.
  if (file.people === 0) throw new NotReadError("UNREADABLE");
  return file;
}

/** The same, without the rosters and the schedule, unless ESPN leaves out who its members are. */
export async function readNames(league: EspnLeague): Promise<EspnFile> {
  const file = await read(league, NAMES).catch((error: unknown) => {
    if (error instanceof NotReadError && error.why === "UNREADABLE") return null;
    throw error;
  });
  return file !== null && file.people > 0 ? file : readLeague(league);
}

/**
 * The browser adds the member's own ESPN sign-in to a request for ESPN, as it does for ESPN's own pages. We never see it,
 * and couldn't: the extension has no permission to.
 */
async function read({ id, season }: EspnLeague, views?: string[]): Promise<EspnFile> {
  let file: EspnFile;
  try {
    const response = await fetch(espnDataPage(id, season, views), {
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (!response.ok) {
      throw new NotReadError(response.status === 401 || response.status === 403 ? "NOT_SHOWN" : response.status === 404 ? "GONE" : "DOWN");
    }
    file = await openEspnFile(await response.blob());
  } catch (error) {
    if (error instanceof NotReadError) throw error;
    throw new NotReadError(error instanceof EspnFileError ? "UNREADABLE" : "DOWN");
  }
  if (file.externalLeagueId !== id || file.season !== season) throw new NotReadError("UNREADABLE");
  return file;
}
