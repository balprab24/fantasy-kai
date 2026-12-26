/**
 * Loading the whole week (lib/weekBoard.ts): every page, in order, with the first page's envelope,
 * and a refusal to splice two boards together when the job writes new rows mid-load.
 */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { BoardChangedError, loadWeekBoard } from "../src/lib/weekBoard.ts";
import type { ProjectionBoard, ProjectionRow } from "../src/lib/types.ts";

const SIZE = 200;

function row(playerId: number): ProjectionRow {
  return {
    playerId,
    name: `Player ${playerId}`,
    position: "WR",
    team: "SEA",
    opponent: "DAL",
    home: true,
    kickoff: "2026-12-11T01:15:00Z",
    locked: false,
    points: 10,
    gamesUsed: 40,
    history: "ESTABLISHED",
    availability: {
      week: { season: 2026, week: 14 },
      status: "AVAILABLE",
      rosterStatus: "ACT",
      rosterDetail: "A01",
      rosterWeek: 14,
      teamId: 1,
      reportStatus: null,
      rosterAsOf: "2026-12-09T11:00:00Z",
      reportAsOf: null,
    },
    espnId: null,
    generatedAt: "2026-12-09T11:05:00Z",
    parts: [],
    bonuses: [],
    season: 2026,
    week: 14,
    rank: playerId,
    positionRank: playerId,
    usage: { passAtt: 0, rushAtt: 0, targets: 6.5 },
  };
}

/** Page `n` of a board with `total` ranked rows, ids 1..total in rank order. */
function page(n: number, total: number, over: Partial<ProjectionBoard> = {}): ProjectionBoard {
  const content: ProjectionRow[] = [];
  for (let id = n * SIZE + 1; id <= Math.min((n + 1) * SIZE, total); id++) content.push(row(id));
  return {
    state: "READY",
    season: 2026,
    week: 14,
    rowsWeek: 14,
    source: {
      id: "weighted-average-v1",
      label: "Fantasy-Kai Baseline",
      summary: "A weighted average.",
      typicalError: { metric: "PPR MAE", figures: [] },
    },
    dataThrough: { season: 2026, week: 13 },
    generatedAt: "2026-12-09T11:05:00Z",
    availabilityAsOf: "2026-12-09T11:00:00Z",
    signalsAsOf: "2026-12-09T11:06:00Z",
    excluded: { unavailable: 82, backups: 40, noHistory: 25, bye: 74, notProjected: 0 },
    page: { content, page: n, size: SIZE, total, totalPages: Math.ceil(total / SIZE) },
    ...over,
  };
}

/** A fake API: serves `pages`, and records which page numbers were asked for. */
function api(pages: ProjectionBoard[]) {
  const asked: number[] = [];
  return {
    asked,
    get: async (n: number) => {
      asked.push(n);
      return pages[n];
    },
  };
}

describe("loadWeekBoard", () => {
  it("returns a one-page week as it came, with no page envelope left on it", async () => {
    const fake = api([page(0, 150)]);
    const week = await loadWeekBoard(fake.get);
    assert.deepEqual(fake.asked, [0]);
    assert.equal(week.rows.length, 150);
    assert.equal(week.total, 150);
    assert.equal("page" in week, false);
  });

  it("loads every page of a real-sized week, in order", async () => {
    // R3's week-13 board ranked 413 lines under Half PPR: three pages at the cap of 200.
    const fake = api([page(0, 413), page(1, 413), page(2, 413)]);
    const week = await loadWeekBoard(fake.get);
    assert.deepEqual(fake.asked, [0, 1, 2]);
    assert.deepEqual(
      week.rows.map((r) => r.playerId),
      Array.from({ length: 413 }, (_, i) => i + 1),
    );
  });

  it("keeps the first page's envelope: state, weeks, stamps and counts", async () => {
    const week = await loadWeekBoard(api([page(0, 250), page(1, 250)]).get);
    assert.equal(week.state, "READY");
    assert.equal(week.week, 14);
    assert.equal(week.availabilityAsOf, "2026-12-09T11:00:00Z");
    assert.equal(week.signalsAsOf, "2026-12-09T11:06:00Z");
    assert.deepEqual(week.excluded, { unavailable: 82, backups: 40, noHistory: 25, bye: 74, notProjected: 0 });
  });

  it("refuses to splice two boards when the job wrote new rows between pages", async () => {
    const later = page(1, 250, { generatedAt: "2026-12-10T11:05:00Z" });
    await assert.rejects(loadWeekBoard(api([page(0, 250), later]).get), BoardChangedError);
  });

  it("refuses when a new forecast moved the points between pages", async () => {
    const later = page(1, 250, { signalsAsOf: "2026-12-09T17:01:00Z" });
    await assert.rejects(loadWeekBoard(api([page(0, 250), later]).get), BoardChangedError);
  });

  it("refuses when a later page counts a different week", async () => {
    await assert.rejects(loadWeekBoard(api([page(0, 250), page(1, 251)]).get), BoardChangedError);
  });

  it("refuses when the pages do not add up to the count", async () => {
    const short = page(1, 250);
    short.page.content.pop();
    await assert.rejects(loadWeekBoard(api([page(0, 250), short]).get), BoardChangedError);
  });

  it("asks once for a week with no rows", async () => {
    const empty = page(0, 0, { state: "UNAVAILABLE", rowsWeek: null, generatedAt: null });
    const fake = api([empty]);
    const week = await loadWeekBoard(fake.get);
    assert.deepEqual(fake.asked, [0]);
    assert.deepEqual(week.rows, []);
    assert.equal(week.state, "UNAVAILABLE");
  });
});
