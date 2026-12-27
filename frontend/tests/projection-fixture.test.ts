/**
 * The projection board's types (lib/types.ts) are written by hand, and nothing in the build checks
 * them against the API (plan section 5.1). This is that check: `fixtures/projection-board.json` is
 * a real `GET /api/v1/projections` response, captured 2026-12-06 from a local copy of the database
 * with the job run once (week 13, Half PPR), trimmed to two rows -- the first, and the first
 * Questionable one. Every key the UI reads is asserted with its type, and the page's own functions
 * run over it. If the API changes shape, this fails before a member sees a blank.
 *
 * `fixtures/projection-board-week-counted.json` is the same from an API that counts the week, captured
 * 2026-12-26 (week 16, Half PPR, week-signals-v2) from a scratch copy of the database after one full pull: the
 * first row, and the fourth, which his role moves most. The page has to describe both boards rightly, because an
 * API that counts the week still sends usual points until its first pull.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { easternTime, kickoffLabel } from "../src/lib/kickoff.ts";
import { availabilityBadge, boardNotice, excludedLine, methodNotes, typicalMiss, weekRowWords } from "../src/lib/projections.ts";
import type { ProjectionBoard } from "../src/lib/types.ts";

const captured = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as ProjectionBoard;
const board = captured("projection-board");
const counted = captured("projection-board-week-counted");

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
    assert.equal(typicalMiss(board.source, board.signalsAsOf != null).caption, "typical miss about 5.5 pts (PPR)");
    assert.equal(boardNotice(board.state, board.week, board.rowsWeek), null);
    // From an API that doesn't count backups yet: nothing is printed for a count it doesn't send.
    assert.equal(
      excludedLine(board.excluded),
      "Not ranked: 48 out or inactive · 74 on bye · 25 with no games to project from · 282 without a projection this week",
    );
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

describe("a captured board that counts the week", () => {
  it("says when it was counted, and how many quarterbacks are behind another", () => {
    assert.ok(!Number.isNaN(Date.parse(counted.signalsAsOf ?? "")), String(counted.signalsAsOf));
    assert.equal(typeof counted.excluded.backups, "number");
    assert.match(excludedLine(counted.excluded) ?? "", / · 43 quarterbacks not expected to start · /);
    for (const row of counted.page.content) assert.equal(row.outOnSleeper, false, row.name);
  });

  it("sends each reason with what it was made from, and they add up to his points", () => {
    const [burrow, gibbs] = counted.page.content;
    const signals = (row: typeof burrow) => (row.reasons ?? []).map((r) => r.signal);
    assert.deepEqual(signals(burrow), ["LINE", "WEATHER", "ROLE"]);
    assert.deepEqual(signals(gibbs), ["ROLE", "EPA"]);
    for (const row of [burrow, gibbs]) {
      const total = [row.usual!, ...row.reasons!.map((r) => r.points ?? 0), row.other!].reduce((sum, p) => sum + Math.round(100 * p), 0);
      assert.equal(total, Math.round(100 * row.points), row.name);
    }
    const role = gibbs.reasons!.find((r) => r.signal === "ROLE")!;
    const epa = gibbs.reasons!.find((r) => r.signal === "EPA")!;
    assert.deepEqual(Object.keys(role.inputs!), ["snapShare", "typicalSnapShare", "snapChange", "chancesRatio"]);
    assert.deepEqual(Object.keys(epa.inputs!), ["perPlay", "typical"]);
  });

  it("is described as what it is, and the one before it as what it was", () => {
    assert.match(typicalMiss(counted.source, counted.signalsAsOf != null).caption ?? "", /on usual points$/);
    assert.notEqual(methodNotes(counted.signalsAsOf != null).counts, null);
    assert.equal(methodNotes(board.signalsAsOf != null).counts, null);
  });
});
