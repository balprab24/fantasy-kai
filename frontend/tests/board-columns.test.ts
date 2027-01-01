/**
 * The columns of the boards, without drawing one: which there are, what each box prints and is colored, and what
 * pressing its name sorts by. A figure the API didn't send is a dash that says why, never a zero.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import "./support/components.ts";
import type { BoardColumn } from "../src/lib/boardColumns.ts";
import type { BoardRow } from "../src/lib/board.ts";
import type { MemberBoardRow, ProjectionBoard, StreamerWeek } from "../src/lib/types.ts";

const {
  DEFENSE_COLUMNS, KICKER_COLUMNS, inOrder, pickCell, pickValue, seasonBoardCell, seasonBoardColumns, seasonBoardValue, seasonCell,
  weekBoardColumns, weekCell, weekValue,
} = await import("../src/lib/boardColumns.ts");
const { sortOf } = await import("../src/lib/boardParams.ts");

const captured = <T>(name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as T;
const { content } = captured<ProjectionBoard>("projection-board-week-counted").page;
const labels = (columns: readonly BoardColumn[]) => columns.map((c) => c.label);
const WEEKS = [13, 14, 15, 16];
const PPR = [20, 14, 8] as const;
const HALF = [18, 12, 7] as const;

const season: BoardRow & MemberBoardRow = {
  rank: 1, playerId: 7, name: "A Runner", position: "RB", team: "DET", gamesPlayed: 13, points: 312.44, pointsPerGame: 24.03, value: 312.44,
  espnId: null, posRank: 1, ppgPosRank: 1, recentPpg: 12, form: -4.03, dataThrough: 16,
  recentWeeks: [{ week: 13, points: 7.96 }, { week: 14, points: null }, { week: 15, points: 21 }, { week: 16, points: 0 }],
  usage: { passAtt: 0, passCmp: 0, rushAtt: 201, targets: 60 },
} as BoardRow & MemberBoardRow;

describe("a board's columns", () => {
  it("lead with the figure the list is about, and only one does: a phone shows that one alone", () => {
    const boards = [
      ...(["overview", "reasons", "advanced", "weeks"] as const).map((c) => weekBoardColumns(c, WEEKS, null)),
      ...(["season", "per_game", "last4"] as const).flatMap((s) => (["overview", "usage"] as const).map((v) => seasonBoardColumns(s, v, WEEKS))),
      DEFENSE_COLUMNS, KICKER_COLUMNS,
    ];
    for (const columns of boards) {
      assert.deepEqual(columns.map((c) => Boolean(c.lead)), columns.map((_, i) => i === 0), labels(columns).join());
      assert.equal(new Set(columns.map((c) => c.key)).size, columns.length, "two columns with one key");
      assert.equal(new Set(labels(columns)).size, columns.length, "two columns with one name");
      // An address can name every one of them, or a shared link would open in another order.
      for (const { key } of columns) assert.equal(sortOf(key).key, key);
    }
  });

  it("leave out what is only dashes for the position: a runner's passes, a quarterback's targets", () => {
    assert.deepEqual(labels(weekBoardColumns("advanced", WEEKS, "RB")), ["Projected", "Snaps", "Targets", "Carries", "Average"]);
    assert.deepEqual(labels(weekBoardColumns("advanced", WEEKS, "QB")), ["Projected", "Passes", "Carries", "Average"]);
    assert.deepEqual(labels(weekBoardColumns("advanced", WEEKS, null)), ["Projected", "Snaps", "Targets", "Carries", "Passes", "Average"]);
  });

  it("name the weeks they hold, and have none before the season is here", () => {
    assert.deepEqual(labels(weekBoardColumns("weeks", WEEKS, null)).slice(3), ["Wk 13", "Wk 14", "Wk 15", "Wk 16"]);
    assert.deepEqual(labels(weekBoardColumns("weeks", [], null)), ["Projected", "Average", "Last 4"]);
  });

  it("don't say the same thing twice: a game's points lead Per game, and the last four weeks lead Last 4", () => {
    assert.deepEqual(labels(seasonBoardColumns("per_game", "usage", WEEKS)).slice(0, 3), ["Average", "Games", "Points"]);
    assert.ok(!labels(seasonBoardColumns("last4", "usage", WEEKS)).includes("Last 4"));
  });
});

describe("a week's figures", () => {
  it("are what they are sorted by, for every row the API sent us", () => {
    assert.ok(content.length >= 2);
    for (const row of content) {
      for (const key of ["points", "usual"] as const) {
        assert.equal(weekCell({ row, season: undefined }, key, PPR).figure, weekValue({ row, season: undefined }, key)!.toFixed(1), `${row.name} ${key}`);
      }
    }
  });

  it("lose their color once his game has begun, and nothing else", () => {
    const [row] = content;
    const at = (locked: boolean) => weekCell({ row: { ...row, locked }, season: undefined }, "points", PPR);
    assert.equal(at(true).tone, "none");
    assert.notEqual(at(false).tone, "none");
    assert.equal(at(true).figure, at(false).figure);
  });

  it("say there is no season yet, not that it was worth nothing", () => {
    const cell = weekCell({ row: content[0], season: undefined }, "average", PPR);
    assert.deepEqual([cell.figure, cell.tone, cell.spoken], ["–", "none", "No games this season"]);
    assert.equal(weekValue({ row: content[0], season: undefined }, "average"), null);
  });
});

describe("a season's figures", () => {
  it("tell no game that week from a game with no points", () => {
    assert.deepEqual([seasonCell(season, "RB", "w1", PPR).figure, seasonCell(season, "RB", "w1", PPR).tone], ["–", "none"]);
    assert.deepEqual([seasonCell(season, "RB", "w3", PPR).figure, seasonCell(season, "RB", "w3", PPR).tone], ["0.0", "poor"]);
  });

  it("are colored as printed: 7.96 is written 8.0, so it is judged as 8.0", () => {
    assert.deepEqual([seasonCell(season, "RB", "w0", PPR).figure, seasonCell(season, "RB", "w0", PPR).tone], ["8.0", "fair"]);
  });

  it("are colored for the scoring they are in, on every column that is a game's points", () => {
    const row = { ...season, value: 304, points: 304, pointsPerGame: 18.5, recentPpg: 12.5, recentWeeks: [{ week: 16, points: 7.2 }] };
    const tones = (bands: typeof PPR | typeof HALF) => [
      seasonBoardCell(row, "points", "season", bands), seasonBoardCell({ ...row, value: 18.5 }, "points", "per_game", bands), seasonBoardCell(row, "total", "per_game", bands),
      ...(["average", "last4", "w0"] as const).map((key) => seasonBoardCell(row, key, "season", bands)),
    ].map((cell) => cell.tone);
    assert.deepEqual(tones(PPR), ["good", "good", "good", "good", "fair", "poor"]);
    assert.deepEqual(tones(HALF), ["great", "great", "great", "great", "good", "fair"]);
    const week = { row: { ...content[0], points: 18.5, locked: false }, season: undefined };
    assert.deepEqual([weekCell(week, "points", PPR).tone, weekCell(week, "points", HALF).tone], ["good", "great"]);
  });

  it("are totals in the usage view, and a game's worth beside a week", () => {
    assert.equal(seasonBoardCell(season, "carries", "season", PPR).figure, "201");
    assert.equal(seasonBoardValue(season, "carries"), 201);
    assert.equal(seasonCell(season, "RB", "carries", PPR).figure, "15.5");
    assert.equal(seasonCell(season, "RB", "passes", PPR).spoken, "Not part of his position");
  });

  it("have a dash for usage the API left out, and for a change with too few games", () => {
    assert.equal(seasonBoardCell({ ...season, usage: null }, "targets", "season", PPR).figure, "–");
    assert.equal(seasonBoardCell({ ...season, form: null }, "change", "season", PPR).figure, "–");
  });
});

describe("a kicker's and a defense's figures", () => {
  const { streamers } = captured<{ streamers: StreamerWeek }>("streamers");
  // The API sends `parts` with each, which the saved answer was made without. These are made up.
  const defenses = streamers.defenses.map((d, i) => ({ ...d, parts: [{ stat: "sacks", value: 1 + i / 10, rate: 1, points: 1 + i / 10 }] }));
  const kickers = streamers.kickers.map((k) => ({ ...k, parts: [] }));

  it("are judged against the others listed, and fewer points allowed is better", () => {
    const by = inOrder(defenses.filter((d) => d.opponentPoints !== null), (d) => d.opponentPoints, true);
    assert.equal(pickCell(by[0], "allowed", defenses, false).tone, "great");
    assert.equal(pickCell(by.at(-1)!, "allowed", defenses, false).tone, "poor");
    const sacked = inOrder(defenses, (d) => pickValue(d, "sacks"), false);
    assert.equal(pickCell(sacked[0], "sacks", defenses, false).tone, "great");
  });

  it("are a dash for a line that isn't out and a stat that wasn't sent", () => {
    assert.equal(pickCell({ ...defenses[0], opponentPoints: null }, "allowed", defenses, false).spoken, "No betting line yet");
    assert.equal(pickCell(defenses[0], "picks", defenses, false).spoken, "Not projected");
  });

  it("don't call a kicker somebody owns nobody's", () => {
    const owned = (rosteredPct: number | null) => pickCell({ ...kickers[0], rosteredPct }, "rostered", kickers, false).figure;
    assert.deepEqual([0, 0.4, 0.6, 41.6, null].map(owned), ["0%", "<1%", "<1%", "42%", "–"]);
  });
});

describe("inOrder", () => {
  const items = [{ n: 2 }, { n: null }, { n: 5 }, { n: 2, second: true }];
  it("keeps whoever has no figure last either way round, and ties as they were", () => {
    const n = (i: { n: number | null }) => i.n;
    assert.deepEqual(inOrder(items, n, false), [items[2], items[0], items[3], items[1]]);
    assert.deepEqual(inOrder(items, n, true), [items[0], items[3], items[2], items[1]]);
  });
});
