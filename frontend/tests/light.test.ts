/**
 * "Points are light" as arithmetic (lib/light.ts), held to the design source's own drawings: the
 * beam on docs/kai/design/source/Landing.html and the season of lamps on Player.html, copied here
 * as the numbers they were drawn with. If the design moves, these are the values to re-read.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { FULL_LIGHT, beamParts, fullLight, lampLight } from "../src/lib/light.ts";

const near = (actual: number, expected: number, within: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual}, drawn as ${expected}`);

describe("a beam", () => {
  it("reaches as far as the points do, from zero to the end of the track", () => {
    assert.deepEqual(beamParts(0, 20), { solid: 0, end: 0, kind: "even" });
    assert.deepEqual(beamParts(5, 20), { solid: 25, end: 0, kind: "even" });
    assert.deepEqual(beamParts(20, 20), { solid: 100, end: 0, kind: "even" });
  });

  it("draws the landing's gain as the design does: 7.9 usually, 11.7 now, on a track of 16", () => {
    const { solid, end, kind } = beamParts(11.7, 16, 7.9);
    assert.equal(kind, "gained");
    near(solid, 49.38, 0.01, "what he usually scores");
    near(end, 23.75, 0.01, "what he gained");
  });

  it("draws a loss as the empty stretch short of what he usually scores", () => {
    assert.deepEqual(beamParts(4, 16, 12), { solid: 25, end: 50, kind: "lost" });
  });

  it("has no end piece when nothing changed", () => {
    assert.deepEqual(beamParts(8, 16, 8), { solid: 50, end: 0, kind: "even" });
  });

  it("never leaves its track: past the end, below zero, or with no scale to draw on", () => {
    assert.deepEqual(beamParts(30, 20), { solid: 100, end: 0, kind: "even" });
    assert.deepEqual(beamParts(-1.4, 20), { solid: 0, end: 0, kind: "even" });
    assert.deepEqual(beamParts(5, 0), { solid: 0, end: 0, kind: "even" });
    for (const [now, usual] of [[30, 10], [10, 30], [-2, 6], [6, -2]]) {
      const { solid, end } = beamParts(now, 20, usual);
      assert.ok(solid >= 0 && end >= 0 && solid + end <= 100, `${now} against ${usual}: ${solid} + ${end}`);
    }
  });
});

describe("a week's lamp", () => {
  type Rgb = [number, number, number];
  const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
  /** `color-mix(in srgb, top percent%, ground)`. */
  const mix = (top: Rgb, percent: number, ground: Rgb): Rgb =>
    top.map((c, i) => (c * percent) / 100 + ground[i] * (1 - percent / 100)) as Rgb;
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  // The first of the two palettes is the dark one, which is the one the design drew.
  const token = (name: string) => hex(new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)![1]);

  // Player.html's running back, week by week: points, diameter, middle, rim, glow in px.
  const DRAWN: [number, number, string, string, number][] = [
    [0.7, 24, "#7a512d", "#664323", 0],
    [1.5, 25, "#805835", "#714824", 0],
    [2.5, 25, "#88613f", "#7c4d26", 0],
    [5.6, 26, "#9d7a5b", "#975b2b", 0],
    [6.6, 26, "#a38263", "#9f5f2c", 0],
    [8.2, 27, "#ad8e71", "#ab652f", 0],
    [8.5, 27, "#af9073", "#ad662f", 0],
    [11.9, 28, "#c4a98f", "#c47233", 11],
    [13.5, 29, "#ceb59c", "#ce7735", 12],
    [14.1, 29, "#d1b9a0", "#d27935", 13],
    [23.3, 32, "#fff0dd", "#ff8f3d", 20],
  ];
  const full = fullLight(DRAWN.map(([points]) => points));

  it("is the design's size for every one of its weeks, and its glow to a pixel", () => {
    for (const [points, size, , , glow] of DRAWN) {
      const lamp = lampLight(points, full);
      assert.equal(lamp.size, size, `${points} points, size`);
      near(lamp.glow, glow, 1, `${points} points, glow`);
    }
  });

  it("is the design's colours, every channel within 5 of 255", () => {
    // The component mixes them in CSS (WeekLamps' Lamp); this is the same sum. Five is the furthest
    // any channel was from the drawing when this was written, 2026-12-24.
    const dim = mix(token("pos-rb"), 41, token("night"));
    for (const [points, , middle, edge] of DRAWN) {
      const { core, rim } = lampLight(points, full);
      const drawn = [...hex(middle), ...hex(edge)];
      const ours = [...mix(token("hot"), core, dim), ...mix(token("pos-rb"), rim, token("night"))];
      ours.forEach((channel, i) => near(Math.round(channel), drawn[i], 5, `${points} points, channel ${i}`));
    }
  });

  it("only ever gets brighter and bigger with more points", () => {
    let last = lampLight(0, 30);
    for (let points = 0.5; points <= 30; points += 0.5) {
      const lamp = lampLight(points, 30);
      for (const part of ["size", "rim", "core", "glow"] as const) {
        assert.ok(lamp[part] >= last[part], `${part} drops at ${points}`);
      }
      last = lamp;
    }
  });

  it("keeps a backup's best week dim, and stretches for a week past full light", () => {
    assert.equal(fullLight([]), FULL_LIGHT);
    assert.equal(fullLight([3.1, 6.4]), FULL_LIGHT);
    assert.equal(fullLight([3.1, 41.2]), 41.2);
    assert.equal(lampLight(6.4, fullLight([3.1, 6.4])).glow, 0);
  });

  it("is dark, not broken, for a score below zero", () => {
    assert.deepEqual(lampLight(-1.8, 20), lampLight(0, 20));
  });
});
