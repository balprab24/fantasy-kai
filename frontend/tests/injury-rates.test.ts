/** The landing page's injury numbers (lib/injuryRates.ts), held to the files they were copied from. */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { render, tags, text } from "./support/components.ts";

const { ALL_CASES, MIN_USUAL, NEXT_BACK, PRACTICE_RATES, QUESTIONABLE_COST } = await import("../src/lib/injuryRates.ts");
const { PracticeBulbs } = await import("../src/components/landing/PracticeBulbs.tsx");

const repo = new URL("../../", import.meta.url);
type Table = Record<"full" | "limited" | "none", { cases: number; rate: number }>;
const frozen = JSON.parse(
  readFileSync(new URL("backend/src/main/resources/injuries/injury-odds-v1.json", repo), "utf8"),
) as { seasons: number[]; minUsual: number; questionableMultiplier: number; all: Table; parts: Record<string, Table> };

describe("the landing page's injury numbers", () => {
  it("are the frozen rates and case counts, injury by injury", () => {
    assert.equal(PRACTICE_RATES.length, 8);
    for (const { label, part, cases, ...shown } of PRACTICE_RATES) {
      const table = part === null ? frozen.all : frozen.parts[part];
      const kinds = ["full", "limited", "none"] as const;
      assert.deepEqual(kinds.map((k) => shown[k]), kinds.map((k) => Math.round(table[k].rate * 100)), label);
      assert.equal(cases, kinds.reduce((sum, k) => sum + table[k].cases, 0), label);
    }
    assert.equal(ALL_CASES, 7803);
  });

  it("say since 2015, who is counted, and what playing hurt costs", () => {
    assert.equal(Math.min(...frozen.seasons), 2015);
    assert.equal(MIN_USUAL, frozen.minUsual);
    assert.equal(QUESTIONABLE_COST, Math.round(100 * (1 - frozen.questionableMultiplier)));
  });

  it("give the next back the published test's points, not the design picture's", () => {
    const report = readFileSync(new URL("docs/perf/injury-odds/test-2026.md", repo), "utf8");
    const [, cases, usual, , scored] = /^\| RB \| (\d+) \| ([\d.]+) \| ([\d.]+) \| ([\d.]+) \|/m.exec(report)!;
    assert.deepEqual(NEXT_BACK, { season: 2026, usual: Number(usual), scored: Number(scored), cases: Number(cases) });
    // "Almost twice his usual."
    assert.ok(NEXT_BACK.scored / NEXT_BACK.usual > 1.8 && NEXT_BACK.scored < 2 * NEXT_BACK.usual);
  });

  it("are what the section opens on, with none of the picture's own", () => {
    const html = render(PracticeBulbs, {});
    const said = text(html);
    assert.match(said, /We counted 7,803 cases since 2015\./);
    assert.match(said, /96 % Full practice 73 % Limited practice 11 % No practice/);
    assert.match(said, /Usually 5\.0 points As the starter 9\.3 points/);
    assert.doesNotMatch(said, /8,889|63%|7\.9|11\.7/);
    // They are for anyone on the report. A Questionable player's own are different, so the section may not say it is his.
    assert.doesNotMatch(said, /questionable/i);
    const chips = tags(html, "button");
    assert.equal(chips.length, 8);
    assert.equal(chips.filter((chip) => chip.includes('aria-pressed="true"')).length, 1);
  });
});
