/**
 * What our page and the browser extension say to each other. Types only, so neither side carries the other's code: the
 * page's side is `espnExtension.ts`, and the extension's is `extension/src/`.
 *
 * Each question is one press. The answer never has a cookie, a password or a person's name in it.
 */

export interface EspnLeague {
  id: string;
  season: number;
}

export type EspnQuestion =
  /** Which leagues is this browser's ESPN account in? */
  | { ask: "find"; season: number }
  /** All that we use of these. */
  | { ask: "read"; leagues: EspnLeague[] };

export interface FoundLeague extends EspnLeague {
  name: string;
  teams: { id: string; name: string; wins: number; losses: number; ties: number }[];
  /** The member's own team, when ESPN's page links to it. */
  mine: string | null;
  /** The names here that stand in for one with somebody's real name in it. */
  renamed: string[];
}

/** NOT_SHOWN: signed out, or not in it. GONE: no such league. UNREADABLE: not a league as we know one. DOWN: no answer. */
export type NotRead = "NOT_SHOWN" | "GONE" | "UNREADABLE" | "DOWN";

/** `league` is what `readEspnFile` keeps. */
export type ReadLeague = EspnLeague & ({ league: object } | { why: NotRead });

/** STOPPED: something broke. NOT_ALLOWED: not from our page, or not a question it knows. BUSY: on another one. */
export type WhyNot = NotRead | "NONE_FOUND" | "BUSY" | "NOT_ALLOWED" | "STOPPED";

export type Refused = { ok: false; why: WhyNot };
export type FindAnswer = { ok: true; leagues: FoundLeague[] } | Refused;
export type ReadAnswer = { ok: true; leagues: ReadLeague[] } | Refused;
