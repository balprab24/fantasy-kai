/**
 * The projection board's types (lib/types.ts) are written by hand, and nothing in the build checks
 * them against the API (plan section 5.1). This is that check: `fixtures/projection-board.json` is
 * a real `GET /api/v1/projections` response, captured 2026-12-06 from a local copy of the database
 * with the job run once (week 13, Half PPR), trimmed to two rows -- the first, and the first
 * Questionable one. Every key the UI reads is asserted with its type, and the page's own functions
 * run over it. If the API changes shape, this fails before a member sees a blank.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { easternTime, kickoffLabel } from "../src/lib/kickoff.ts";
import { availabilityBadge, boardNotice, excludedLine, typicalMiss, weekRowWords } from "../src/lib/projections.ts";
import type { ProjectionBoard } from "../src/lib/types.ts";

const board = JSON.parse(
  readFileSync(new URL("./fixtures/projection-board.json", import.meta.url), "utf8"),
) as ProjectionBoard;

const isNullOr = (v: unknown, type: string) => v === null || typeof v === type;

describe("a captured projection board", () => {
  it("has the envelope the page reads", () => {
    assert.ok(["READY", "STALE", "UNAVAILABLE", "NO_UPCOMING_WEEK"].includes(board.state));
    for (const key of ["season", "week", "rowsWeek"] as const) assert.ok(isNullOr(board[key], "number"), key);
    for (const key of ["generatedAt", "availabilityAsOf"] as const) assert.ok(isNullOr(board[key], "string"), key);
    assert.ok(board.dataThrough === null || (typeof board.dataThrough.season === "number" && typeof board.dataThrough.week === "number"));
    assert.equal(typeof board.source.label, "string");
    assert.equal(typeof board.source.summary, "string");
    assert.ok(Array.isArray(board.source.typicalError.figures));
    assert.equal(typeof board.excluded.unavailable, "number");
    for (const key of ["noHistory", "bye", "notProjected"] as const) assert.ok(isNullOr(board.excluded[key], "number"), key);
    for (const key of ["page", "size", "total", "totalPages"] as const) assert.equal(typeof board.page[key], "number", key);
  });

  it("has the row fields the list reads, with their types", () => {
    assert.ok(board.page.content.length > 0);
    for (const row of board.page.content) {
      assert.equal(typeof row.playerId, "number");
      assert.equal(typeof row.name, "string");
      assert.ok(["QB", "RB", "WR", "TE"].includes(row.position), row.position);
      assert.equal(typeof row.team, "string");
      assert.equal(typeof row.opponent, "string");
      assert.equal(typeof row.home, "boolean");
      assert.ok(row.kickoff === null || !Number.isNaN(Date.parse(row.kickoff)), String(row.kickoff));
      assert.equal(typeof row.locked, "boolean");
      assert.equal(typeof row.points, "number");
      assert.ok(isNullOr(row.rank, "number") && isNullOr(row.positionRank, "number"));
      assert.equal(typeof row.availability.status, "string");
      for (const key of ["passAtt", "rushAtt", "targets"] as const) assert.equal(typeof row.usage[key], "number", key);
    }
  });

  it("carries both error figures, by kind", () => {
    assert.deepEqual(board.source.typicalError.figures.map((f) => f.kind).sort(), ["BEFORE_KICKOFF", "IF_HE_PLAYS"]);
  });

  it("goes through the page's own functions without a gap", () => {
    assert.equal(typicalMiss(board.source).caption, "typical miss about 5.5 pts (PPR)");
    assert.equal(boardNotice(board.state, board.week, board.rowsWeek), null);
    assert.match(excludedLine(board.excluded) ?? "", /^Not ranked: /);
    for (const row of board.page.content) {
      const spoken = row.kickoff === null ? null : easternTime(row.kickoff);
      const words = weekRowWords({ home: row.home, opponent: row.opponent, locked: row.locked, status: row.availability.status }, spoken);
      assert.ok(words.length >= 2);
      assert.match(kickoffLabel(row.kickoff), /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}:\d{2} (AM|PM)$|^Time TBD$/);
    }
    const questionable = board.page.content.find((r) => r.availability.status === "QUESTIONABLE");
    assert.equal(availabilityBadge(questionable!.availability.status)?.short, "Q");
  });
});
