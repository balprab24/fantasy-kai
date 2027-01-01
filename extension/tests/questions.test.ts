/** Who may ask the extension anything, and what for. */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { MOST_LEAGUES, mayAsk, questionOf, sitesOf } from "../src/questions.ts";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
const SITES = sitesOf(manifest.externally_connectable.matches);
const OURS: MessageSender = { origin: "https://www.fantasykai.com", frameId: 0, documentLifecycle: "active", tab: { id: 1, active: true } };

describe("who may ask", () => {
  it("is fantasykai.com, with and without www", () => {
    assert.deepEqual(SITES, ["https://fantasykai.com", "https://www.fantasykai.com"]);
    for (const origin of SITES) assert.equal(mayAsk({ ...OURS, origin }, SITES), true);
  });

  it("is no other site, however close its name", () => {
    for (const origin of [
      "http://fantasykai.com", "http://www.fantasykai.com", "https://fantasykai.com:8443", "https://api.fantasykai.com", "https://fantasykai.com.evil.example",
      "https://evilfantasykai.com", "http://localhost:3000", "https://fantasy.espn.com", "null", "", undefined,
    ]) assert.equal(mayAsk({ ...OURS, origin }, SITES), false, origin);
  });

  it("is not another extension, a frame in a page, a page behind another one, or one that is on its way out", () => {
    for (const other of [
      { id: "abcdefghijklmnopabcdefghijklmnop" }, { frameId: 3 }, { frameId: undefined }, { tab: { id: 1, active: false } }, { tab: undefined },
      { documentLifecycle: "prerender" }, { documentLifecycle: "cached" }, { documentLifecycle: undefined },
    ]) assert.equal(mayAsk({ ...OURS, ...other }, SITES), false, JSON.stringify(other));
    assert.equal(mayAsk({}, SITES), false);
  });
});

describe("a question", () => {
  it("is one of the two we know, built again from its own parts", () => {
    assert.deepEqual(questionOf({ ask: "find", season: 2026, url: "https://evil.example" }), { ask: "find", season: 2026 });
    assert.deepEqual(questionOf({ ask: "read", leagues: [{ id: "920001", season: 2026, url: "https://evil.example" }] }), {
      ask: "read", leagues: [{ id: "920001", season: 2026 }],
    });
  });

  it("is nothing else", () => {
    const league = { id: "5", season: 2026 };
    for (const message of [
      null, undefined, "find", 7, [], {}, { ask: "find" }, { ask: "find", season: "2026" }, { ask: "find", season: 2026.5 }, { ask: "find", season: 1999 },
      { ask: "cookies", season: 2026 }, { ask: "read" }, { ask: "read", leagues: "5" }, { ask: "read", leagues: [] }, { ask: "read", leagues: [null] },
      ...["0", "05", "-5", "5/../6", "5?view=x", "12345678901", "", 5].map((id) => ({ ask: "read", leagues: [league, { ...league, id }] })),
      { ask: "read", leagues: [{ id: "5" }] }, { ask: "read", leagues: Array(MOST_LEAGUES + 1).fill(league) },
    ]) assert.equal(questionOf(message), null, JSON.stringify(message));
    assert.equal(questionOf({ ask: "read", leagues: Array(MOST_LEAGUES).fill(league) })?.ask, "read");
  });
});
