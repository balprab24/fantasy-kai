/**
 * What moved a player, in figures and in words (lib/weekChanges.ts). The rows are the shapes the API
 * sent for Week 16 of 2026, captured 2026-12-25 from a local copy of the database.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import "./support/components.ts";
import type { InjuredPlayer, ProjectionBoard, ProjectionRow, Reason } from "../src/lib/types.ts";

const {
  changeOf, changesOf, mayNotPlay, nothingNew, printed, rowStatus, signed, sortWeek, usualOf, weekWords, whyRows,
} = await import("../src/lib/weekChanges.ts");

const { page: { content: [gibbs, burrow] } } = JSON.parse(
  readFileSync(new URL("./fixtures/projection-board-week-counted.json", import.meta.url), "utf8"),
) as ProjectionBoard;

const line: Reason = { signal: "LINE", points: -1.22, skipped: null, inputs: { teamPoints: 14.25, recentTeamPoints: 19.78 } };
const weather: Reason = {
  signal: "WEATHER", points: -0.13, skipped: null,
  inputs: { temp: 50, wind: 15, rainChance: 99, issuedAt: "2026-12-24T05:15:00Z" },
};
const passer: Reason = {
  signal: "TEAMMATE", points: -0.12, skipped: null, inputs: { playerId: 9, name: "Joe Milton III", position: "QB", status: "RESERVE" },
};
const barkley: ProjectionRow = {
  ...gibbs, playerId: 1110, name: "Saquon Barkley", team: "PHI", opponent: "HOU", home: true,
  points: 8.3, usual: 9.78, reasons: [line, weather, passer], other: -0.01,
};
const hurt = (over: Partial<InjuredPlayer>) => ({ reason: "PRACTICE", odds: 0.65, lockedAt: null, status: "QUESTIONABLE", ...over }) as InjuredPlayer;

describe("a row's columns", () => {
  it("put a first game back and a missing teammate in one", () => {
    const back: Reason = { signal: "BACK", points: -1.5, skipped: null, inputs: { missedWeek: 15, status: "OUT" } };
    const { line: betting, injuries } = changesOf({ ...barkley, reasons: [line, back, passer] });
    assert.deepEqual(betting, { points: -1.22 });
    assert.ok(injuries && "points" in injuries);
    assert.equal(signed(injuries.points), "−1.6");
  });

  it("tell a reason that wasn't counted from one that moved nothing", () => {
    const { weather: roof, injuries } = changesOf(burrow);
    assert.deepEqual(roof, { skipped: "Nobody has said if the roof will be open" });
    assert.equal(injuries, null);
  });

  it("are empty, and the points are the usual ones, on an API from before the week was counted", () => {
    const { usual, reasons, other, starter, ...old } = gibbs;
    assert.ok(usual && reasons && other !== undefined && starter === null, "the fixture has lost what this leaves out");
    assert.equal(usualOf(old), old.points);
    assert.equal(changeOf(old), 0);
    assert.deepEqual(changesOf(old), { line: null, weather: null, injuries: null });
  });

  it("take the change off the two figures on screen", () => {
    // 9.75 and 8.34 are 1.41 apart; the page shows 9.8 and 8.3, which are 1.5.
    assert.equal(changeOf({ ...barkley, usual: 9.76, points: 8.34 }), -1.5);
  });
});

describe("the order", () => {
  const up = { ...gibbs, playerId: 1, usual: 10, points: 12 };
  const down = { ...gibbs, playerId: 2, usual: 12, points: 11 };
  const same = { ...gibbs, playerId: 3, usual: 9, points: 9 };
  const also = { ...gibbs, playerId: 4, usual: 8, points: 8 };
  const ids = (rows: ProjectionRow[]) => rows.map((r) => r.playerId);

  it("is the API's, or by how far the week moved him, ties in the API's order", () => {
    const rows = [up, down, same, also];
    assert.deepEqual(ids(sortWeek(rows, "points")), [1, 2, 3, 4]);
    assert.deepEqual(ids(sortWeek(rows, "up")), [1, 3, 4, 2]);
    assert.deepEqual(ids(sortWeek(rows, "down")), [2, 3, 4, 1]);
    assert.deepEqual(ids(rows), [1, 2, 3, 4], "sorted the caller's own list");
  });
});

describe("the words beside the opponent", () => {
  const healthy = { ...gibbs, locked: false, outOnSleeper: false };

  it("give the odds the injuries page gives", () => {
    assert.equal(rowStatus(healthy, hurt({})), "65% to play");
    assert.equal(rowStatus(healthy, hurt({ status: "OUT", reason: "OUT", odds: 0 })), "Out");
    assert.equal(rowStatus(healthy, hurt({ status: "RESERVE", reason: "LOW_USUAL", odds: null })), "Out", "too little for odds, and out");
    assert.equal(rowStatus(healthy, hurt({ reason: "NO_PRACTICE", odds: null })), "Hurt, no odds yet");
  });

  it("say nothing about a healthy man, or one cleared to play", () => {
    assert.equal(rowStatus(healthy, undefined), null);
    assert.equal(rowStatus(healthy, hurt({ reason: "CLEARED", odds: 0.99 })), null);
  });

  it("put a game that has started, and Sleeper's Out, before the odds", () => {
    assert.equal(rowStatus({ ...healthy, locked: true }, hurt({})), "Kicked off");
    assert.equal(rowStatus({ ...healthy, outOnSleeper: true }, hurt({})), "Out on Sleeper");
    assert.match(weekWords({ ...healthy, outOnSleeper: true }, 1, "Out on Sleeper"), /Out on Sleeper, not official yet/);
  });
});

describe("a row said out loud", () => {
  it("has every figure on it, and why one is missing", () => {
    assert.equal(
      weekWords(burrow, 4, "67% to play"),
      `4, Joe Burrow, QB, Bengals at Colts. 67% to play. ${burrow.points.toFixed(1)} points, usually 20.3. ` +
        "betting line +2.1. weather not counted: nobody has said if the roof will be open",
    );
  });
});

describe("why his number is what it is", () => {
  const sum = (rows: ReturnType<typeof whyRows>) =>
    printed(rows.reduce((total, r) => total + (r.figure === "–" ? 0 : Number(r.figure.replace("−", "-"))), 0));

  it("says each reason with its sign, and adds up to the points on screen", () => {
    const rows = whyRows(barkley);
    assert.deepEqual(rows.map((r) => [r.label, r.reason, r.figure]), [
      ["What he usually scores", "Recent games count most", "9.8"],
      ["Betting line", "The Eagles should score 14, against 20 lately", "−1.2"],
      ["Weather", "99% chance of rain, 50°, 15 mph wind", "−0.1"],
      ["Backup quarterback", "Joe Milton III is on injured reserve", "−0.1"],
      ["Rounding", "Each part is rounded to a tenth", "−0.1"],
    ]);
    assert.equal(sum(rows), 8.3);
  });

  it("adds up whatever the hundredths were", () => {
    for (let usual = 5; usual < 6; usual += 0.03) {
      for (const [a, b] of [[0.04, 0.04], [-0.05, -0.06], [1.449, -0.351], [0.349, 0.349]]) {
        const row: ProjectionRow = { ...barkley, usual, reasons: [{ ...line, points: a }, { ...weather, points: b }] as Reason[], points: usual + a + b };
        assert.equal(sum(whyRows(row)), printed(row.points), `${usual} ${a} ${b}`);
      }
    }
  });

  it("starts each piece of the beam where the last one ended", () => {
    const [usual, first, second] = whyRows(barkley);
    assert.deepEqual([usual.from, usual.to], [0, 9.78]);
    assert.equal(first.from, 9.78);
    assert.equal(second.from, first.to);
    assert.deepEqual([usual.kind, first.kind], ["usual", "lost"]);
  });

  it("says why a reason wasn't counted, and draws no beam for it", () => {
    const roof = whyRows(burrow).find((r) => r.label === "Weather");
    assert.equal(roof?.reason, "Nobody has said if the roof will be open, so it isn’t counted");
    assert.deepEqual([roof?.figure, roof?.from], ["–", null]);
  });

  it("names a teammate for what his absence does", () => {
    const out = (row: Partial<ProjectionRow>, position: string) =>
      whyRows({ ...barkley, ...row, reasons: [{ ...passer, inputs: { ...passer.inputs!, position } } as Reason] })[1].label;
    assert.equal(out({ position: "RB" }, "RB"), "More work");
    assert.equal(out({ position: "QB" }, "QB"), "He starts");
    assert.equal(out({ position: "WR" }, "QB"), "Backup quarterback");
  });

  it("never says a team's points are the same as lately when they moved him", () => {
    const close: Reason = { ...line, points: 0.3, inputs: { teamPoints: 24.4, recentTeamPoints: 23.6 } } as Reason;
    assert.equal(whyRows({ ...barkley, reasons: [close] })[1].reason, "The Eagles should score 24, a little more than lately");
  });
});

describe("whether he plays is a question", () => {
  it("for a hurt man, not a cleared one, and by his game status when the list didn't load", () => {
    assert.equal(mayNotPlay(gibbs, undefined), false);
    assert.equal(mayNotPlay(gibbs, hurt({})), true);
    assert.equal(mayNotPlay(gibbs, hurt({ reason: "CLEARED", odds: 0.99, status: null })), false);
    assert.equal(mayNotPlay({ ...gibbs, availability: { ...gibbs.availability, status: "QUESTIONABLE" } }, undefined), true);
    assert.equal(nothingNew({ ...gibbs, reasons: [] }), true);
    assert.equal(nothingNew(gibbs), false);
  });
});
