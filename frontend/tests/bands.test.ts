/** Which box a figure is printed in (lib/bands.ts). */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import "./support/components.ts";

const { bandsFor, heatTone, isMeasured, perGameTone, placeAmong, pointScale, pointsTone, quarterTone, snapTone, totalTone } = await import("../src/lib/bands.ts");

const preset = (name: string) => ({ name, preset: true });
const PPR = bandsFor(preset("Full PPR"), undefined);

describe("a game's points", () => {
  it("are great from 20, good from 14, fair from 8, and poor under that, in PPR", () => {
    assert.deepEqual([41, 20, 19.9, 14, 13.9, 8, 7.9, 0, -2].map((n) => pointsTone(n, PPR)), ["great", "great", "good", "good", "fair", "fair", "poor", "poor", "poor"]);
  });

  it("are judged as they are printed, so a box that reads 20.0 is where twenty is", () => {
    assert.equal(pointsTone(19.96, PPR), "great");
    assert.equal(pointsTone(19.94, PPR), "good");
  });

  it("have no box when there are none, which is not the same as none scored", () => {
    assert.deepEqual([pointsTone(null, PPR), pointsTone(undefined, PPR), pointsTone(0, PPR)], ["none", "none", "poor"]);
  });

  it("are judged by what the same games come to under the scoring they are in", () => {
    const bands = ["Full PPR", "Half PPR", "Standard", "TE Premium"].map((name) => bandsFor(preset(name), undefined));
    assert.deepEqual(bands, [[20, 14, 8], [18, 12, 7], [15, 11, 6], [20, 14, 8]]);
    assert.deepEqual([pointsTone(18, bands[0]), pointsTone(18, bands[1])], ["good", "great"]);
  });

  it("are judged by a member's own scoring once we have worked out what it pays, and by nothing until then", () => {
    // Somebody can call their own "Half PPR", or anything an object already has: neither is one of ours.
    for (const name of ["My league", "Half PPR", "constructor"]) {
      const own = { name, preset: false };
      assert.equal(isMeasured(own), true, name);
      assert.equal(bandsFor(own, undefined), null);
      assert.deepEqual(bandsFor(own, 1.5), [30, 21, 12]);
      assert.deepEqual(bandsFor(own, null), [20, 14, 8], "it could not be worked out, so they are PPR's, and the page prints them");
    }
    assert.equal(isMeasured(preset("Half PPR")), false);
    assert.equal(isMeasured(preset("constructor")), true);
    assert.equal(bandsFor(undefined, 1), null);
    assert.equal(pointsTone(25, null), "plain");
    assert.equal(pointsTone(null, null), "none");
  });
});

it("a scoring's size is the same season under it and under PPR, by the players on both lists", () => {
  const list = (...points: number[]) => points.map((p, i) => ({ playerId: i, points: p }));
  assert.equal(pointScale(list(150, 50), list(200, 200)), 0.5);
  // Somebody only one list has room for says nothing about either.
  assert.equal(pointScale([...list(150, 50), { playerId: 99, points: 900 }], list(200, 200)), 0.5);
  for (const [own, ppr] of [[[], []], [list(10), []], [list(-5), list(10)], [list(5), list(0)]]) assert.equal(pointScale(own, ppr), null);
});

it("a season's total counts the weeks he missed against him", () => {
  assert.equal(totalTone(320, 16, PPR), "great");
  assert.equal(totalTone(200, 16, PPR), "fair", "twenty a game over ten games is not a great season");
  assert.equal(totalTone(320, null, PPR), "plain", "nobody can say how many weeks an older API counted");
});

describe("a box-score figure", () => {
  it("goes by the league's own quarters at his position", () => {
    assert.deepEqual([9, 7, 5.5, 2].map((n) => perGameTone("WR", "targets", n)), ["great", "good", "fair", "poor"]);
    assert.equal(perGameTone("RB", "targets", 4), "great", "four is a lot for a running back and few for a receiver");
    assert.deepEqual([95, 85, 70, 30].map((n) => snapTone("WR", n)), ["great", "good", "fair", "poor"]);
  });

  it("is plain where the league has no quarters for it, and has no box when it is missing", () => {
    assert.equal(perGameTone("WR", "rush_att", 1), "plain");
    assert.equal(perGameTone("constructor", "targets", 5), "plain");
    assert.deepEqual([perGameTone("WR", "targets", null), snapTone("RB", null)], ["none", "none"]);
    // A quarterback is on the field for all of them, unless he was hurt or it was over.
    assert.deepEqual([snapTone("QB", 100), snapTone("QB", 40), snapTone("QB", null)], ["plain", "plain", "none"]);
    assert.deepEqual([heatTone(null), heatTone(0), heatTone(3)], ["plain", "great", "poor"]);
  });
});

describe("a place on a list", () => {
  it("is by quarters", () => {
    assert.deepEqual([1, 8, 9, 16, 17, 24, 25, 32].map((n) => quarterTone(n, 32)), ["great", "great", "good", "good", "fair", "fair", "poor", "poor"]);
    assert.equal(quarterTone(1, 1), "great");
  });

  it("is shared by equals, and can count from the least", () => {
    assert.deepEqual([3, 2, 2, 1].map((n) => placeAmong(n, [3, 2, 2, 1])), [1, 2, 2, 4]);
    assert.deepEqual([3, 2, 2, 1].map((n) => placeAmong(n, [3, 2, 2, 1], true)), [4, 2, 2, 1]);
  });
});
