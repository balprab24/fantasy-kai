/**
 * What /week and Games say their points count, each page rendered from a whole real answer: one from an
 * API that counts the week and one from before it did (projection-fixture.test.ts says where they came
 * from). The words are pinned in projections.test.ts and games.test.ts. This is that each page follows
 * the answer it was given: a page that lost `signalsAsOf` on the way would go on saying what isn't true.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType } from "react";
import { render, text } from "./support/components.ts";
import type { Game, GameSide, ProjectionBoard } from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { WeekWorkspace } = await import("../src/components/week/WeekWorkspace.tsx");
const { GamesWorkspace } = await import("../src/components/games/GamesWorkspace.tsx");

const captured = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as ProjectionBoard;
const before = captured("projection-board");
const counted = captured("projection-board-week-counted");

const HALF_PPR = 2;
const [burrow, gibbs] = counted.page.content;
const rowsOf = (html: string): string[] => html.match(/<li data-player-row[^]*?<\/li>/g) ?? [];

/** The same board on a day Sleeper has him Out and his team's injury report isn't in yet. */
function outOnSleeper({ playerId }: { playerId: number }): ProjectionBoard {
  const content = counted.page.content.map((row) => ({ ...row, outOnSleeper: row.playerId === playerId }));
  return { ...counted, page: { ...counted.page, content } };
}

/** A page as a member first sees it once its answers are in. */
function open(Page: ComponentType, board: ProjectionBoard, games: Game[] = []): string {
  const client = new QueryClient();
  const { page, ...envelope } = board;
  client.setQueryData(["profiles"], [{ id: HALF_PPR, name: "Half PPR", preset: true }]);
  client.setQueryData(["week-board", HALF_PPR, null], { ...envelope, rows: page.content, total: page.content.length });
  client.setQueryData(["games"], { season: board.season, week: board.week, games });
  return render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(Page))), {});
}

describe("/week", () => {
  it("says what the week changes, and whose miss its figures are, once the week counts", () => {
    const page = text(open(WeekWorkspace, counted));
    assert.match(page, /Typical miss about 5\.5 pts \(PPR\) on usual points, availability checked/);
    assert.match(page, /the week counts too: what the betting line expects his team to score, the weather, .* how he.s being used, and how well he.s playing\./);
    assert.match(page, /How he.s being used is his share of the snaps, whether it changed in his last two games,/);
    assert.match(page, /How far off his usual points have been About 5\.5 points \(PPR\) if he plays\./);
    assert.match(page, /It doesn.t look at how the opponent defends his position/);
    assert.match(page, /Not ranked: 111 out or inactive · 43 quarterbacks not expected to start · /);
    assert.match(page, /our backtest followed played\. A Doubtful quarterback isn.t ranked\. The healthy one behind him is\./);
    assert.match(page, /“Out on Sleeper” can be last week.s news, so he stays ranked until his team.s injury report is in\./);
    assert.doesNotMatch(page, /doesn.t look at matchups, betting lines, weather/);
  });

  it("says under each beam what moved him, and says it out loud", () => {
    const [first, second] = rowsOf(open(WeekWorkspace, counted));
    assert.match(text(first), /23\.0 Betting line \+2\.5, how he’s being used \+0\.2 \(chances high for his points\)$/);
    assert.match(text(second), /21\.5 How he’s being used −5\.8 \(chances low for his points\), how well he’s playing \+0\.1$/);
    assert.match(second, /aria-label="[^"]*kicks off Mon 8:15 PM ET, How he’s being used −5\.8 [^"]*"/);
  });

  it("says when nothing did, but not of a game that has started, nor before the week counts", () => {
    const quiet = (locked: boolean) => ({
      ...counted, page: { ...counted.page, content: [{ ...gibbs, locked, reasons: [], usual: gibbs.points, other: 0 }] },
    });
    assert.match(text(rowsOf(open(WeekWorkspace, quiet(false)))[0]), /21\.5 Nothing new$/);
    assert.match(text(rowsOf(open(WeekWorkspace, quiet(true)))[0]), /21\.5$/);
    for (const row of rowsOf(open(WeekWorkspace, before))) assert.doesNotMatch(text(row), /Nothing new|Betting line/);
  });

  it("marks a quarterback only Sleeper has Out, and nobody else", () => {
    // Each row alone: the note under them says "Out on Sleeper" too.
    const marked = (board: ProjectionBoard) => rowsOf(open(WeekWorkspace, board)).filter((row) => row.includes("Sleeper"));
    const rows = marked(outOnSleeper(burrow));
    assert.equal(rows.length, 1);
    assert.match(rows[0], new RegExp(`aria-label="[^"]*${burrow.name}[^"]*, Out on Sleeper, not official yet, Betting line `));
    assert.match(rows[0], /title="Out on Sleeper: not official yet"[^>]*>Out on Sleeper</);
    assert.deepEqual(marked(counted), []);
  });

  it("says it looks at neither the line nor the weather until then", () => {
    const page = text(open(WeekWorkspace, before));
    assert.match(page, /Typical miss about 5\.5 pts \(PPR\), availability checked/);
    assert.match(page, /How far off it has been About 5\.5 points/);
    assert.match(page, /doesn.t look at matchups, betting lines, weather/);
    assert.match(page, /Doubtful \(D\) players are projected as if they play/);
    assert.doesNotMatch(page, /usual points|the week counts|expected to start|Doubtful quarterback|Sleeper|undefined/);
  });
});

describe("the players under an open game", () => {
  const side = (team: string, over: Partial<GameSide> = {}): GameSide => ({ team, expected: 24, score: null, quarterback: null, ...over });
  const game = (over: Partial<Game> = {}): Game => ({
    id: 1, kickoff: gibbs.kickoff, away: side(burrow.team!), home: side(gibbs.team!), spreadLine: 0, totalLine: 48,
    stadium: null, abroad: false, roof: "OUTDOORS", ...over,
    forecast: { temp: 30, wind: 18, rainChance: 0, shortText: "Clear", issuedAt: "2026-12-25T09:00:00Z" },
  });

  it("have points that count its line and forecast, and the page says so once they do", () => {
    assert.match(text(open(GamesWorkspace, counted, [game()])), /under Half PPR\. They already count the betting line and the forecast\./);
    const [player] = before.page.content;
    const old = text(open(GamesWorkspace, before, [game({ home: side(player.team!) })]));
    assert.match(old, /under Half PPR\. They don.t count the betting line or the weather yet\./);
  });

  it("say it on the quarterback's row when only Sleeper has him Out and the chart names nobody", () => {
    const rows = open(GamesWorkspace, outOnSleeper(burrow), [game()]).split("<li").map(text);
    const noted = rows.filter((row) => row.includes("Out on Sleeper, not official yet"));
    assert.equal(noted.length, 1);
    assert.match(noted[0], new RegExp(burrow.name));
    assert.doesNotMatch(text(open(GamesWorkspace, counted, [game()])), /Sleeper/);
  });

  it("say it on the regular quarterback's own row when either could start", () => {
    const chart = { quarterback: { playerId: 1, name: "The One The Chart Has" }, returningQuarterback: { playerId: burrow.playerId, name: burrow.name } };
    const rows = open(GamesWorkspace, counted, [game({ away: side(burrow.team!, chart) })]).split("<li").map(text);
    const noted = rows.filter((row) => row.includes("Either quarterback could start"));
    assert.equal(noted.length, 1);
    assert.match(noted[0], new RegExp(burrow.name));
    assert.ok(rows.some((row) => row.includes("The One The Chart Has") && row.includes("No projection yet")));

    const over = [game({ away: side(burrow.team!, { ...chart, score: 20 }), home: side(gibbs.team!, { score: 23 }) })];
    // With every game over the page opens on the first one, so he is still on screen.
    assert.match(text(open(GamesWorkspace, counted, over)), new RegExp(burrow.name));
    assert.doesNotMatch(text(open(GamesWorkspace, counted, over)), /could start/);
  });
});
