/**
 * The Rankings page, rendered whole from real answers (tests/week-counted.test.ts has the pattern):
 * this week's list, a season's, and which one an address opens.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { attribute, render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";
import type { InjuredPlayer, InjuryWeek, MemberBoardRow, ProjectionBoard } from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { RankingsWorkspace } = await import("../src/components/rankings/RankingsWorkspace.tsx");

const captured = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as ProjectionBoard;
const counted = captured("projection-board-week-counted");
const before = captured("projection-board");

const HALF_PPR = 2;
const SEASON = 2024;

const seasonRow: MemberBoardRow = {
  rank: 1, playerId: 7, name: "A Season Leader", position: "RB", team: "DET", gamesPlayed: 13, points: 312.44, pointsPerGame: 24.03,
  espnId: null, posRank: 1, ppgPosRank: 1, recentPpg: 20, form: -4.03, dataThrough: 18,
  recentWeeks: [{ week: 17, points: null }, { week: 18, points: 21 }],
  usage: { passAtt: 0, passCmp: 0, rushAtt: 201, targets: 60 },
};
const seasonRows = [seasonRow, { ...seasonRow, rank: 2, playerId: 8, name: "Second", posRank: 2, points: 200, form: 3 }];

function open(query = "", board = counted, injuries?: Partial<InjuryWeek>): string {
  const client = new QueryClient();
  const { page, ...envelope } = board;
  client.setQueryData(["profiles"], [{ id: HALF_PPR, name: "Half PPR", preset: true }]);
  if (injuries) client.setQueryData(["injuries", HALF_PPR], injuries);
  client.setQueryData(["week-board", HALF_PPR, null], { ...envelope, rows: page.content, total: page.content.length });
  for (const scope of ["season", "per_game"]) {
    client.setQueryData(["rankings-board", HALF_PPR, SEASON, null, scope], {
      pages: [{ content: seasonRows, page: 0, size: 200, total: 2, totalPages: 1 }], pageParams: [0],
    });
  }
  visit("/rankings", query);
  const html = render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(RankingsWorkspace))), {});
  // A board stays cached for half an hour, and its timer would hold the test open that long.
  client.clear();
  return html;
}
const rowsOf = (html: string): string[] => html.match(/<li data-player-row[^]*?<\/li>/g) ?? [];

describe("Rankings, this week", () => {
  it("is what the bare address opens: usual, what moved it, and the total", () => {
    const html = open();
    assert.match(text(html), /What this week changes\./);
    assert.match(
      text(html),
      /then the betting line, the weather, injuries, how he’s being used and how well he’s playing, added up\. Half a point a catch\. Change scoring/,
    );
    assert.match(text(html), /Usually Line Weather Injuries Usage Play Week 16/);
    const [burrow, gibbs] = rowsOf(html);
    assert.match(text(burrow), /^1 Joe Burrow QB , Bengals Bengals at Colts \+2\.7 20\.3 \+2\.5 – \+0\.2 23\.0$/);
    assert.match(text(gibbs), /^2 Jahmyr Gibbs RB , Lions Lions vs Giants −5\.7 27\.2 −5\.8 \+0\.1 21\.5$/);
    // What each figure is made of is on it, for a pointer to ask.
    assert.match(gibbs, /title="The average running back would score 28% less with his chances\. On the field for 74% of the snaps[^"]*"[^>]*>−5\.8</);
    assert.match(attribute(tags(gibbs, "a")[0], "aria-label")!, /how he’s being used −5\.8\. how well he’s playing \+0\.1$/);
    // A roof nobody has spoken for is a dash, and the row says why out loud.
    assert.match(burrow, /title="Nobody has said if the roof will be open"[^>]*>–</);
    assert.match(attribute(tags(burrow, "a")[0], "aria-label")!, /weather not counted: nobody has said/);
  });

  it("opens each player over the board, scored the same way", () => {
    const [first] = rowsOf(open());
    const links = tags(first, "a");
    assert.equal(links.length, 1);
    assert.equal(attribute(links[0], "href"), `/players/${counted.page.content[0].playerId}?season=2026&amp;profileId=2`);
  });

  it("gives a hurt player's odds, and only this week's", () => {
    const { season, page: { content: [, gibbs] } } = counted;
    const players = [{ player: { id: gibbs.playerId }, reason: "PRACTICE", status: null, odds: 0.65, lockedAt: null }] as InjuredPlayer[];
    assert.match(text(open("", counted, { season: season!, week: 16, players })), /vs Giants \. 65% to play/);
    assert.doesNotMatch(text(open("", counted, { season: season!, week: 15, players })), /to play/);
  });

  it("claims no changes on an API that hasn't counted the week", () => {
    const page = text(open("", before));
    assert.match(
      page,
      /What they usually score\. The betting line, the weather, injuries, how he’s being used and how well he’s playing aren.t counted yet\./,
    );
    assert.doesNotMatch(page, /What this week changes|A dash is something/);
  });

  it("sorts by the change, and keeps a player's place while a search narrows the list", () => {
    const down = rowsOf(open("sort=down")).map((r) => text(r));
    assert.match(down[0], /^1 Jahmyr Gibbs/);
    const found = rowsOf(open("q=burrow&sort=down")).map((r) => text(r));
    assert.equal(found.length, 1);
    assert.match(found[0], /^2 Joe Burrow/);
    assert.match(text(open("q=nobody")), /Nobody by that name is projected this week\./);
  });
});

describe("Rankings, a season", () => {
  it("is what an address with a season, a window or a view opens, as it always was", () => {
    const html = open(`season=${SEASON}`);
    assert.match(text(html), /A Season Leader led 2024\. 312\.4 points in 13 games\. Half PPR, 2024 through Week 18, 2 players\./);
    assert.match(text(html), /Per game Last 4 Form Wk 17 Wk 18 Points/);
    const [leader, second] = rowsOf(html);
    assert.match(text(leader), /^1 A Season Leader RB1 , Lions Lions, 13 games 24\.0 24\.0 20\.0 −4\.0 – 21\.0 312\.4$/);
    assert.match(text(second), /\+3\.0/);
    assert.match(attribute(tags(leader, "a")[0], "aria-label")!, /^1, A Season Leader, RB1, Lions, 312\.4 points, 24\.0 per game, 13 games, starter range/);
  });

  it("keeps the usage view and the per-game window", () => {
    const html = open(`season=${SEASON}&view=usage&scope=per_game`);
    assert.match(text(html), /Total Last 4 Form Pass att Carries Targets Per game/);
    assert.match(text(rowsOf(html)[0]), /312\.4 20\.0 −4\.0 0 201 60 24\.0$/);
  });
});
