/**
 * The Injuries page, rendered whole from the answers in `fixtures/player-page.json`: whose number it
 * gives a hurt player, and the backups whose starter is already out.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { render, text } from "./support/components.ts";
import { visit } from "./support/next.ts";
import type { InjuryWeek, PlayerProjection, ProjectionRow } from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { InjuriesWorkspace } = await import("../src/components/injuries/InjuriesWorkspace.tsx");

const real = JSON.parse(readFileSync(new URL("./fixtures/player-page.json", import.meta.url), "utf8")) as {
  projection: PlayerProjection;
  injuries: InjuryWeek;
};
const row = real.projection.projection!;
const BIGSBY = real.injuries.players.find((p) => p.status === "RESERVE")!.nextMan!.player.id;
const [HALF, FULL, OWN] = [2, 3, 9];
const PROFILES = [{ id: HALF, name: "Half PPR", preset: true }, { id: FULL, name: "Full PPR", preset: true }];

function open({ query = "", line = row, board = null, profiles = PROFILES }: {
  query?: string;
  line?: ProjectionRow;
  board?: { rowsWeek: number; rows: Partial<ProjectionRow>[] } | null;
  profiles?: { id: number; name: string; preset: boolean }[];
}): string {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  client.setQueryData(["profiles"], profiles);
  for (const { id } of profiles) {
    client.setQueryData(["injuries", id], real.injuries);
    // Each ruleset gives another number, or nothing here would show which one was used.
    client.setQueryData(["projection", row.playerId, id], { ...real.projection, projection: { ...line, points: line.points + id - HALF } });
    if (board) client.setQueryData(["week-board", id, null], { season: 2026, week: 16, ...board });
    else client.getQueryCache().build(client, { queryKey: ["week-board", id, null] }).setState({ status: "error", error: new Error("500") });
  }
  client.setQueryData(["leagues"], []);
  visit("/injuries", query);
  const html = render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(InjuriesWorkspace))), {});
  client.clear();
  return text(html);
}

describe("the number a hurt player has if he plays", () => {
  it("is the projections API's for the week", () => {
    assert.match(open({}), /If he plays 12\.3 usually 13\.0/);
  });

  it("comes with what moved it, and with nothing when nothing did", () => {
    assert.match(open({}), /If he plays 12\.3 usually 13\.0 Betting line −0\.7/);
    const role: ProjectionRow["reasons"] = [
      { signal: "ROLE", points: 2.3, skipped: null, inputs: { snapShare: 0.71, typicalSnapShare: 0.58, snapChange: 0.02, chancesRatio: 1.01 } },
    ];
    const up = open({ line: { ...row, points: 15.3, usual: 13, reasons: role } });
    assert.match(up, /If he plays 15\.3 usually 13\.0 How he’s being used \+2\.3 \(snap share high for his points\) /);
    assert.doesNotMatch(open({ line: { ...row, reasons: [] } }), /Nothing new/, "the page has no room to say so");
  });

  it("adds up on the card, down to the tenth that rounding left", () => {
    const [line] = row.reasons!;
    const card = open({ line: { ...row, points: 6.87, usual: 8.85, reasons: [{ ...line, points: -0.98 }, { ...line, points: -1.14 }] } });
    assert.match(card, /If he plays 6\.9 usually 8\.8 Betting line −1\.0, betting line −1\.1, rounding \+0\.2/);
  });

  it("is never another week's", () => {
    const page = open({ line: { ...row, week: 15 } });
    assert.match(page, /Usually scores 13\.0 We don’t have his number for this week\./);
    assert.doesNotMatch(page, /12\.3/);
  });
});

describe("the ruleset a page scores by when its address names none", () => {
  const global = globalThis as { window?: unknown };
  afterEach(() => delete global.window);
  const remember = (id: number) => (global.window = { localStorage: { getItem: () => String(id) } });

  it("is the last one chosen on any page, then the member's own, then Half PPR", () => {
    const mine = [...PROFILES, { id: OWN, name: "My league", preset: false }];
    assert.match(open({}), /If he plays 12\.3 /);
    assert.match(open({ profiles: mine }), /If he plays 19\.3 /);
    remember(FULL);
    assert.match(open({ profiles: mine }), /If he plays 13\.3 /);
    remember(404);
    assert.match(open({}), /If he plays 12\.3 /, "a ruleset that is gone");
  });
});

describe("a backup whose starter is already out", () => {
  const query = "show=backups";
  const bigsby = { playerId: BIGSBY, points: 5.85, usual: 3.68 };

  it("has the board's number, not the injury list's", () => {
    const page = open({ query, board: { rowsWeek: 16, rows: [bigsby] } });
    assert.match(page, /Tank Bigsby 3\.7 to 5\.8/);
    assert.doesNotMatch(page, /7\.0|didn’t load/);
  });

  it("has it on every list, so two of them never disagree", () => {
    const page = open({ board: { rowsWeek: 16, rows: [bigsby] } });
    assert.match(page, /Already out .*Tank Bigsby 3\.7 to 5\.8/);
    assert.doesNotMatch(page, /Tank Bigsby 3\.7 to 7\.0/);
    assert.match(open({}), /Tank Bigsby 3\.7 to 7\.0/, "the injury list's own, while the board isn't there");
  });

  it("is left out, and the page says so, when the board doesn't have this week", () => {
    for (const board of [null, { rowsWeek: 15, rows: [bigsby] }]) {
      const page = open({ query, board });
      assert.doesNotMatch(page, /Tank Bigsby/);
      assert.match(page, /This week’s numbers didn’t load, so a backup whose starter is already out isn’t here\./);
      assert.match(page, /Chris Brooks/, "one whose starter is in doubt still is");
    }
  });
});
