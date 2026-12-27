import type { RosterSpot, SlotNeed, UnmodeledItem } from "./types";

/**
 * A member's imported league, put into words: lineup slots, what the league
 * scores that Fantasy Kai does not, records and freshness. Pure, so `node
 * --test` checks the wording without a browser.
 */

/** `RosterSlot` in the API, in lineup order, with what a member calls each. */
export const SLOT_LABELS: Record<string, string> = {
  QB: "QB",
  RB: "RB",
  WR: "WR",
  TE: "TE",
  FLEX_RWT: "Flex",
  FLEX_WR: "W/R flex",
  FLEX_WT: "W/T flex",
  SUPERFLEX: "Superflex",
  K: "K",
  DST: "D/ST",
  BENCH: "Bench",
  IR: "IR",
  TAXI: "Taxi",
  UNMODELED: "Other",
};

const STARTING = ["QB", "RB", "WR", "TE", "FLEX_RWT", "FLEX_WR", "FLEX_WT", "SUPERFLEX", "K", "DST"];

export function slotLabel(slot: string): string {
  return SLOT_LABELS[slot] ?? slot;
}

/** Starters first in lineup order, then an unmodelled starting slot, bench, IR, taxi. */
export function slotOrder(slot: string): number {
  const at = STARTING.indexOf(slot);
  if (at >= 0) return at;
  return STARTING.length + ["UNMODELED", "BENCH", "IR", "TAXI"].indexOf(slot) + 1;
}

export function starts(slot: string): boolean {
  return STARTING.includes(slot) || slot === "UNMODELED";
}

/** "1 QB, 2 RB, 2 WR, 1 TE, 1 flex, 1 K, 1 D/ST -- 6 on the bench, 1 IR". */
export function lineupSentence(slots: Record<string, number>): string {
  const starting = Object.entries(slots)
    .filter(([slot]) => STARTING.includes(slot))
    .sort(([a], [b]) => slotOrder(a) - slotOrder(b))
    .map(([slot, n]) => `${n} ${slot.startsWith("FLEX") || slot === "SUPERFLEX" ? slotLabel(slot).toLowerCase() : slotLabel(slot)}`);
  const rest: string[] = [];
  if (slots.BENCH) rest.push(`${slots.BENCH} on the bench`);
  if (slots.IR) rest.push(`${slots.IR} IR`);
  return rest.length ? `${starting.join(", ")} · ${rest.join(", ")}` : starting.join(", ");
}

/**
 * What the league scores or starts that Fantasy Kai does not, one sentence per
 * kind, so a member reads "some kicking settings aren't counted" instead of raw keys.
 * Nothing is dropped: every item lands in exactly one sentence.
 */
export function unmodeledNotices(items: UnmodeledItem[]): string[] {
  const by = (group: UnmodeledItem["group"]) => items.filter((item) => item.group === group);
  const notices: string[] = [];
  const offense = by("OFFENSE");
  if (offense.length) {
    notices.push(`This league also scores ${list(offense.map((i) => lowerFirst(i.label)))}, which Fantasy Kai doesn't model yet.`);
  }
  if (by("KICKING").length) notices.push("Fantasy Kai doesn't count some of this league's kicking settings yet.");
  if (by("TEAM_DEFENSE").length) {
    notices.push("Fantasy Kai doesn't count some of this league's defense and special teams settings yet.");
  }
  if (by("DEFENSIVE_PLAYERS").length) {
    notices.push("Individual defensive players are scored here, and Fantasy Kai doesn't model them yet.");
  }
  const roster = by("ROSTER");
  if (roster.length) {
    notices.push(`This league starts ${list(roster.map((i) => `${i.value ?? 1} ${i.key}`))}, a slot Fantasy Kai doesn't model yet.`);
  }
  return notices;
}

/** 5–2, or 3–3–1 once a tie exists. An en dash, as a record is written. */
export function record(wins: number, losses: number, ties: number): string {
  return ties > 0 ? `${wins}–${losses}–${ties}` : `${wins}–${losses}`;
}

/** "just now", "12 minutes ago", "3 hours ago", "2 days ago". */
export function syncedAgo(iso: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

const PLATFORMS: Record<string, string> = { sleeper: "Sleeper", espn: "ESPN" };

/** What a member calls the platform a league is from. */
export function platformName(platform: string): string {
  return PLATFORMS[platform] ?? platform;
}

/** A roster spot's name as shown: the player, the defense, or plainly unmatched, by the number his league has for him. */
export function spotName(spot: RosterSpot, platform: string): string {
  if (spot.kind === "UNMATCHED") return `Not matched (${platformName(platform)} player ${spot.externalPlayerId})`;
  return spot.name ?? spot.externalPlayerId;
}

function list(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** "Pass attempts" reads "pass attempts" mid-sentence; a raw key stays as it is. */
function lowerFirst(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

/** One decimal, as a week of points is read: "11.2". */
export function perWeek(points: number): string {
  return points.toFixed(1);
}

/**
 * A slot's surplus or deficit against the league median, signed: "+2.4", "−2.7" (a true minus),
 * "±0.0" when level. The sign carries it; colour is only the second cue (DESIGN.md).
 */
export function signedDiff(diff: number): string {
  const rounded = Math.round(diff * 10) / 10;
  if (rounded === 0) return "±0.0";
  return rounded > 0 ? `+${rounded.toFixed(1)}` : `−${Math.abs(rounded).toFixed(1)}`;
}

/** "weeks 9–14" or "week 14": the span the averages cover. */
export function weekSpan(weeks: number[]): string {
  if (weeks.length === 0) return "";
  if (weeks.length === 1) return `week ${weeks[0]}`;
  return `weeks ${weeks[0]}–${weeks[weeks.length - 1]}`;
}

/** The modelled slot furthest below the league median: where a member reads first. */
export function weakestSlot(slots: SlotNeed[]): SlotNeed | null {
  const scored = slots.filter((s) => s.modeled && s.diff !== null);
  if (scored.length === 0) return null;
  return scored.reduce((worst, s) => ((s.diff ?? 0) < (worst.diff ?? 0) ? s : worst));
}

/** Only the collection route's 404 means league import has not deployed yet. */
export function leagueListUnavailable(status: number | undefined): boolean {
  return status === 404;
}
