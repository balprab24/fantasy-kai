/**
 * What Games says its points count, the page rendered from a whole real answer: one from an API that counts the
 * week and one from before it did (projection-fixture.test.ts says where they came from). The words are pinned in
 * games.test.ts. This is that the page follows the answer it was given: one that lost `signalsAsOf` on the way
 * would go on saying what isn't true. Rankings has the same checks in rankings-page.test.ts.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType } from "react";
import { onPage, render, text } from "./support/components.ts";
import type { Game, GameSide, ProjectionBoard } from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { GamesWorkspace } = await import("../src/components/games/GamesWorkspace.tsx");

const captured = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as ProjectionBoard;
const before = captured("projection-board");
const counted = captured("projection-board-week-counted");

const HALF_PPR = 2;
const [burrow, gibbs] = counted.page.content;

/** The same board on a day Sleeper has him Out and his team's injury report isn't in yet. */
function outOnSleeper({ playerId }: { playerId: number }): ProjectionBoard {
  const content = counted.page.content.map((row) => ({ ...row, outOnSleeper: row.playerId === playerId }));
  return { ...counted, page: { ...counted.page, content } };
}

/** A page as a member first sees it once its answers are in. */
function whole(Page: ComponentType, board: ProjectionBoard, games: Game[] | null = [], preset = true): string {
  const client = new QueryClient();
  const { page, ...envelope } = board;
  client.setQueryData(["profiles"], [{ id: 1, name: "Full PPR", preset: true }, { id: HALF_PPR, name: "Half PPR", preset }]);
  client.setQueryData(["week-board", HALF_PPR, null], { ...envelope, rows: page.content, total: page.content.length });
  if (games) client.setQueryData(["games"], { season: board.season, week: board.week, games });
  try {
    return render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(Page))), {});
  } finally {
    // An answer stays cached for half an hour, and its timer would hold the whole run open that long.
    client.clear();
  }
}

describe("the players under an open game", () => {
  const side = (team: string, over: Partial<GameSide> = {}): GameSide => ({ team, expected: 24, score: null, quarterback: null, ...over });
  const game = (over: Partial<Game> = {}): Game => ({
    id: 1, kickoff: gibbs.kickoff, away: side(burrow.team!), home: side(gibbs.team!), spreadLine: 0, totalLine: 48,
    stadium: null, abroad: false, roof: "OUTDOORS", ...over,
    forecast: { temp: 30, wind: 18, rainChance: 0, shortText: "Clear", issuedAt: "2026-12-25T09:00:00Z" },
  });

  it("have points that count its line and forecast, and the page says so once they do", () => {
    assert.match(text(whole(GamesWorkspace, counted, [game()])), /under Half PPR\. They already count the betting line and the forecast\./);
    const [player] = before.page.content;
    const old = text(whole(GamesWorkspace, before, [game({ home: side(player.team!) })]));
    assert.match(old, /Projected points under Half PPR\./);
    // A member could act on that, so it is on the page and not only in the dialog.
    assert.match(text(onPage(whole(GamesWorkspace, before, [game({ home: side(player.team!) })]))), /They don.t count the betting line or the weather yet\./);
    assert.doesNotMatch(text(onPage(whole(GamesWorkspace, counted, [game()]))), /count the betting line/);
  });

  it("are colored by the scoring they are in, and the panel says where", () => {
    const html = whole(GamesWorkspace, counted, [game()]);
    assert.match(text(html), /Boxes are green from 12 points, amber from 7 and red under that\./);
    // 19 is over Half PPR's 18 and under PPR's 20.
    const content = counted.page.content.map((row) => (row.playerId === burrow.playerId ? { ...row, points: 19 } : row));
    const nineteen = whole(GamesWorkspace, { ...counted, page: { ...counted.page, content } }, [game()]);
    assert.match(nineteen.split("<li").find((row) => row.includes(`>${burrow.name}<`))!, /\bbg-great\b/);
    // Rates of a member's own have no cut-offs until last season has come, so there is nothing to say of them.
    const own = text(whole(GamesWorkspace, counted, [game()], false));
    assert.match(own, /under Half PPR\./);
    assert.doesNotMatch(own, /Boxes are|null|undefined/);
  });

  it("are followed by one link to the data's sources, and the page holds still for it while it loads", () => {
    const marks = (html: string) => html.match(/data-sources="\w+"/g);
    const html = whole(GamesWorkspace, counted, [game()]);
    // In the panel, and on a big laptop under the map instead. laptop.test.ts looks that one of them shows at every width.
    assert.deepEqual(marks(html), ['data-sources="wide"', 'data-sources="wide"']);
    assert.equal(html.match(/<div data-sources="wide"[^>]*><a[^>]*href="\/sources"[^>]*>Data sources<\/a><\/div>/g)?.length, 2);
    const loading = whole(GamesWorkspace, counted, null);
    assert.deepEqual(marks(loading), ['data-sources="wide"']);
    assert.doesNotMatch(text(loading), /Data sources|nflverse/);
  });

  it("say it on the quarterback's row when only Sleeper has him Out and the chart names nobody", () => {
    const rows = whole(GamesWorkspace, outOnSleeper(burrow), [game()]).split("<li").map(text);
    const noted = rows.filter((row) => row.includes("Out on Sleeper, not official yet"));
    assert.equal(noted.length, 1);
    assert.match(noted[0], new RegExp(burrow.name));
    assert.doesNotMatch(text(whole(GamesWorkspace, counted, [game()])), /Sleeper/);
  });

  it("say it on the regular quarterback's own row when either could start", () => {
    const chart = { quarterback: { playerId: 1, name: "The One The Chart Has" }, returningQuarterback: { playerId: burrow.playerId, name: burrow.name } };
    const rows = whole(GamesWorkspace, counted, [game({ away: side(burrow.team!, chart) })]).split("<li").map(text);
    const noted = rows.filter((row) => row.includes("Either quarterback could start"));
    assert.equal(noted.length, 1);
    assert.match(noted[0], new RegExp(burrow.name));
    assert.ok(rows.some((row) => row.includes("The One The Chart Has") && row.includes("No projection yet")));

    const over = [game({ away: side(burrow.team!, { ...chart, score: 20 }), home: side(gibbs.team!, { score: 23 }) })];
    // With every game over the page opens on the first one, so he is still on screen.
    assert.match(text(whole(GamesWorkspace, counted, over)), new RegExp(burrow.name));
    assert.doesNotMatch(text(whole(GamesWorkspace, counted, over)), /could start/);
  });
});
