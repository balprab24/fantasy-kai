/**
 * Eastern time, wherever the site prints one: a kickoff and the "availability checked" stamp, always in ET, whatever
 * the viewer's own zone. The NFL schedules in Eastern time and the daily pull and the projection
 * job run at 06:00 ET, so that is the one clock the page speaks, labelled "ET" in every season
 * (never EST or EDT), as broadcasts say it.
 *
 * Three traps this exists for, each pinned in `tests/kickoff.test.ts`:
 * - the API sends instants in UTC, and an evening game in ET is the next day in UTC (week 14's
 *   Thursday game kicks off at 01:15 UTC on Friday);
 * - Eastern time is UTC-4 in September and UTC-5 in December, so a fixed offset is wrong for part
 *   of every season;
 * - `Date#getHours` and friends read the viewer's zone, so a manager in California would see other
 *   times than one in New York.
 *
 * The string is assembled from `formatToParts` rather than taken from `format`, so it does not
 * depend on which space a browser's locale data puts before "PM" (some ICU versions use U+202F).
 * Pure and import-free, so `node --test` loads it directly.
 */

const EASTERN = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** `"Thu 8:15 PM"`: the Eastern wall-clock time, unlabelled. */
function wallClock(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) throw new RangeError(`not an instant: ${JSON.stringify(iso)}`);
  const parts = EASTERN.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("hour")}:${part("minute")} ${part("dayPeriod")}`;
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" });

/** `"Thursday"`: the Eastern day a game kicks off on, for the heading over that day's games. */
export function kickoffDay(iso: string): string {
  return DAY.format(new Date(iso));
}

/** `"8:15 PM"`: the Eastern time alone, under a heading that has the day. */
export function clockTime(iso: string): string {
  return wallClock(iso).slice(4);
}

/** `"Thu 8:15 PM ET"` for an ISO-8601 instant such as the API's `"2026-12-11T01:15:00Z"`. */
export function easternTime(iso: string): string {
  return `${wallClock(iso)} ET`;
}

/**
 * A row's kickoff as the list draws it, `"Thu 8:15 PM"`: the zone is labelled once, in the list's
 * header, not on every row (plan section 5, "times are Eastern, labelled once"). "Time TBD" when the
 * schedule has none yet (`games.kickoff_at` is nullable). A screen reader gets `easternTime`.
 */
export function kickoffLabel(kickoff: string | null): string {
  return kickoff === null ? "Time TBD" : wallClock(kickoff);
}

/**
 * `"Sun 1:00"` in a table's narrow column. Only a morning game says which half of the day it is in: every other one
 * kicks off between noon and midnight Eastern.
 */
export function kickoffShort(kickoff: string | null): string {
  return kickoffLabel(kickoff).replace(" PM", "");
}

/**
 * The caption's availability stamp. `asOf` is the board's `availabilityAsOf`: the older of the
 * last successful roster pull and injury pull, null when either has never succeeded. It is when a
 * pull ran, not which week's injury report it read (reports usually start on Wednesday), so it is
 * worded as a check, never as news, and a null is said, never left blank.
 */
export function availabilityStamp(asOf: string | null): string {
  return asOf === null ? "availability not checked yet" : `availability checked ${easternTime(asOf)}`;
}
