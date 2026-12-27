/** Which box a figure is printed in (lib/bands.ts). */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import "./support/components.ts";

const { heatTone, perGameTone, placeAmong, pointsTone, quarterTone, snapTone, totalTone } = await import("../src/lib/bands.ts");

describe("a game's points", () => {
  it("are great from 20, good from 14, fair from 8, and poor under that", () => {
    assert.deepEqual([41, 20, 19.9, 14, 13.9, 8, 7.9, 0, -2].map(pointsTone), ["great", "great", "good", "good", "fair", "fair", "poor", "poor", "poor"]);
  });

  it("are judged as they are printed, so a box that reads 20.0 is where twenty is", () => {
    assert.equal(pointsTone(19.96), "great");
    assert.equal(pointsTone(19.94), "good");
  });

  it("have no box when there are none, which is not the same as none scored", () => {
    assert.deepEqual([pointsTone(null), pointsTone(undefined), pointsTone(0)], ["none", "none", "poor"]);
  });
});

it("a season's total counts the weeks he missed against him", () => {
  assert.equal(totalTone(320, 16), "great");
  assert.equal(totalTone(200, 16), "fair", "twenty a game over ten games is not a great season");
  assert.equal(totalTone(320, null), "plain", "nobody can say how many weeks an older API counted");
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
