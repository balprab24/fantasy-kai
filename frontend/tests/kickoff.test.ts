/**
 * Eastern time for /week (lib/kickoff.ts). This process runs in Tokyo on purpose: a label that read
 * the machine's own zone would be off by fourteen hours here, so every case below fails for the
 * right reason on any machine, including one in New York. The module is imported only after the zone
 * is set, because a formatter resolves its default zone when it is built.
 */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

process.env.TZ = "Asia/Tokyo";
const { availabilityStamp, easternTime, kickoffLabel } = await import("../src/lib/kickoff.ts");

describe("easternTime", () => {
  it("reads week 14's Thursday game as Thursday, though it is Friday in UTC", () => {
    assert.equal(easternTime("2026-12-11T01:15:00Z"), "Thu 8:15 PM ET");
  });

  it("follows daylight time: a September 1 PM game is 17:00 UTC", () => {
    assert.equal(easternTime("2026-09-13T17:00:00Z"), "Sun 1:00 PM ET");
  });

  it("and standard time: a December 1 PM game is 18:00 UTC", () => {
    assert.equal(easternTime("2026-12-13T18:00:00Z"), "Sun 1:00 PM ET");
  });

  it("reads both 1:30s of the night the clocks go back as 1:30", () => {
    // 2026-11-01: 06:00 UTC is 2:00 AM EDT, which becomes 1:00 AM EST.
    assert.equal(easternTime("2026-11-01T05:30:00Z"), "Sun 1:30 AM ET");
    assert.equal(easternTime("2026-11-01T06:30:00Z"), "Sun 1:30 AM ET");
  });

  it("says midnight as 12, not 0", () => {
    assert.equal(easternTime("2026-12-07T05:00:00Z"), "Mon 12:00 AM ET");
  });

  it("refuses something that is not an instant rather than printing Invalid Date", () => {
    assert.throws(() => easternTime("next Thursday"), RangeError);
  });
});

describe("kickoffLabel", () => {
  it("is the Eastern wall-clock time, the zone left to the list header", () => {
    assert.equal(kickoffLabel("2026-12-11T01:15:00Z"), "Thu 8:15 PM");
  });

  it("says the time is to be decided when the schedule has none", () => {
    assert.equal(kickoffLabel(null), "Time TBD");
  });
});

describe("availabilityStamp", () => {
  it("names the morning pull, seconds dropped", () => {
    assert.equal(availabilityStamp("2026-12-06T11:00:04.123Z"), "availability checked Sun 6:00 AM ET");
  });

  it("says so when a feed has never been read, never a blank", () => {
    assert.equal(availabilityStamp(null), "availability not checked yet");
  });
});
