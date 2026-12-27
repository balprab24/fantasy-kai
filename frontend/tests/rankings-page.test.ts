/**
 * The Rankings page, rendered whole from real answers (projection-fixture.test.ts says where they came from): this
 * week's list with its columns and its panel, a season's, the kickers and defenses, and which one an address opens.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { attribute, render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";
import type { GameWeek, InjuredPlayer, InjuryWeek, MemberBoardRow, ProjectionBoard, StreamerWeek } from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { RankingsWorkspace } = await import("../src/components/rankings/RankingsWorkspace.tsx");
const { currentSeason } = await import("../src/lib/season.ts");

const captured = <T = ProjectionBoard>(name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as T;
const counted = captured("projection-board-week-counted");
const before = captured("projection-board");
const [burrow, gibbs] = counted.page.content;

const HALF_PPR = 2;
const SEASON = 2024;
const NOW = currentSeason();

const seasonRow: MemberBoardRow = {
  rank: 1, playerId: 7, name: "A Season Leader", position: "RB", team: "DET", gamesPlayed: 13, points: 312.44, pointsPerGame: 24.03,
  espnId: null, posRank: 1, ppgPosRank: 1, recentPpg: 20, form: -4.03, dataThrough: 18,
  recentWeeks: [{ week: 17, points: null }, { week: 18, points: 21 }],
  usage: { passAtt: 0, passCmp: 0, rushAtt: 201, targets: 60 },
};
const seasonRows = [seasonRow, { ...seasonRow, rank: 2, playerId: 8, name: "Second", posRank: 2, points: 200, form: 3 }];
/** Gibbs's own season, for the columns that stand beside his week. */
const gibbsSeason = { ...seasonRow, playerId: gibbs.playerId, name: gibbs.name, pointsPerGame: 29.5, recentPpg: 13.96 };

interface With {
  board?: ProjectionBoard;
  injuries?: Partial<InjuryWeek>;
  played?: MemberBoardRow[];
  games?: Partial<GameWeek>;
  streamers?: StreamerWeek;
  /** The scoring is the member's own, and this is what it pays against PPR: null when that couldn't be worked out. */
  own?: number | null;
}

function open(query = "", { board = counted, injuries, played = [gibbsSeason], games, streamers, own }: With = {}): string {
  const client = new QueryClient();
  const { page, ...envelope } = board;
  const ours = own === undefined;
  client.setQueryData(["profiles"], [{ id: HALF_PPR, name: ours ? "Half PPR" : "My league", preset: ours }, { id: 3, name: "Full PPR", preset: true }]);
  if (own !== undefined) client.setQueryData(["point-scale", HALF_PPR, NOW - 1], own);
  if (injuries) client.setQueryData(["injuries", HALF_PPR], injuries);
  if (games) client.setQueryData(["games"], games);
  if (streamers) {
    client.setQueryData(["leagues"], []);
    client.setQueryData(["streamers", null], streamers);
  }
  client.setQueryData(["week-board", HALF_PPR, null], { ...envelope, rows: page.content, total: page.content.length });
  const pages = (content: MemberBoardRow[]) => ({ pages: [{ content, page: 0, size: 200, total: content.length, totalPages: 1 }], pageParams: [0] });
  client.setQueryData(["rankings-board", HALF_PPR, NOW, null, "season"], pages(played));
  for (const scope of ["season", "per_game", "last4"]) client.setQueryData(["rankings-board", HALF_PPR, SEASON, null, scope], pages(seasonRows));
  visit("/rankings", query);
  try {
    return render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(RankingsWorkspace))), {});
  } finally {
    // A board stays cached for half an hour, and its timer would hold the whole run open that long.
    client.clear();
  }
}
const rowsOf = (html: string): string[] => html.match(/<tr data-player-row[^]*?<\/tr>/g) ?? [];
const headOf = (html: string) => text(/<thead>[^]*?<\/thead>/.exec(html)![0]);
const panelOf = (html: string) => /<aside[^]*?<\/aside>/.exec(html)?.[0] ?? "";

describe("Rankings, this week", () => {
  it("is what the bare address opens: his number, his usual one, and what moved it most", () => {
    const html = open();
    assert.match(headOf(html), /^Place Player Game Projected ↓ Usually Change Biggest reason Average Last 4$/);
    const [first, second] = rowsOf(html);
    assert.match(text(first), /^1 CIN Joe Burrow QB\d* Bengals at IND (Sat 4:30|Started) 23\.0 20\.3 \+2\.7 Betting line \+2\.5 – No games this season – No games this season$/);
    assert.match(text(second), /^2 DET Jahmyr Gibbs RB\d* Lions vs NYG Mon 8:15 21\.5 27\.2 −5\.7 Usage −5\.8 29\.5 14\.0$/);
    // What the reason is made of is on it, for a pointer to ask.
    assert.match(second, /title="The average running back would score 28% less with his chances\. On the field for 74% of the snaps[^"]*"/);
    assert.match(attribute(tags(second, "a")[0], "aria-label")!, /kicks off Mon 8:15 PM ET\. .*how he’s being used −5\.8\. how well he’s playing \+0\.1$/);
  });

  it("has every reason in a column of its own", () => {
    const html = open("cols=reasons");
    assert.match(headOf(html), /Projected ↓ Usually Line Weather Injuries Usage Play$/);
    const [first, second] = rowsOf(html);
    assert.match(text(second), /21\.5 27\.2 −5\.8 \+0\.1$/);
    // A roof nobody has spoken for is a dash, and the row says why out loud.
    assert.match(first, /title="Nobody has said if the roof will be open"[^>]*><span aria-hidden="true">–<\/span><span class="sr-only">Nobody has said/);
    assert.match(attribute(tags(first, "a")[0], "aria-label")!, /weather not counted: nobody has said/);
  });

  it("has his usage and his last four weeks, off his season", () => {
    assert.match(headOf(open("cols=advanced")), /Projected ↓ Snaps Targets Carries Passes Average$/);
    // 60 targets and 201 carries over 13 games, and nobody throws who isn't a quarterback.
    assert.match(text(rowsOf(open("cols=advanced"))[1]), /21\.5 74% 4\.6 15\.5 – Not part of his position 29\.5$/);
    assert.match(headOf(open("cols=weeks")), /Average Last 4 Wk 17 Wk 18$/);
    assert.match(text(rowsOf(open("cols=weeks"))[1]), /29\.5 14\.0 – No game that week 21\.0$/);
  });

  it("colors its points by the scoring they are in, and says where the colors change", () => {
    const boxes = (html: string) => rowsOf(html).slice(0, 2).map((row) => /\bbg-(great|good|fair|poor|plain)\b/.exec(row)![1]);
    const legend = (html: string) => /What the colors mean (.*?) These move with the scoring/.exec(text(html))![1];
    // 23.0 and 21.5, by Half PPR's 18, 12 and 7.
    assert.deepEqual(boxes(open()), ["great", "great"]);
    assert.equal(legend(open()), "18+ 12+ 7+ Under 7 Points in a game under Half PPR.");
    // A league that pays more for the same games.
    assert.deepEqual(boxes(open("", { own: 1.1 })), ["great", "good"]);
    assert.equal(legend(open("", { own: 1.1 })), "22+ 15+ 9+ Under 9 Points in a game under My league.");
    assert.equal(legend(open("", { own: null })), "20+ 14+ 8+ Under 8 Points in a game under My league.");
  });

  it("ends with the data's credits, on every board there is", () => {
    for (const html of [open(), open(`season=${SEASON}`)]) assert.match(html, /<\/table><div[^>]*>.*<div data-list-credits="md"[^>]*><p[^>]*>Stats, injuries and lines from/);
  });

  it("opens each player over the board, scored the same way", () => {
    const links = tags(rowsOf(open())[0], "a");
    assert.equal(links.length, 1);
    assert.equal(attribute(links[0], "href"), `/players/${burrow.playerId}?season=2026&amp;profileId=2`);
  });

  it("gives a hurt player's odds, and only this week's", () => {
    const players = [{ player: { id: gibbs.playerId }, injury: "Knee", reason: "PRACTICE", status: null, odds: 0.65, lockedAt: null }] as InjuredPlayer[];
    const html = open("", { injuries: { season: counted.season!, week: 16, players } });
    assert.match(rowsOf(html)[1], /title="65% chance he plays"[^>]*>65%</);
    assert.doesNotMatch(open("", { injuries: { season: counted.season!, week: 15, players } }), /chance he plays/);
  });

  it("lists who is out under everybody else, with why, and never with a number", () => {
    const out = (id: number, name: string, position: string, usual: number) => ({
      player: { id, name, position, team: "ATL" }, opponent: "TB", home: true, kickoff: null, injury: "Knee", status: "OUT", odds: 0,
      reason: "OUT", ifHePlays: { usual, points: usual }, nextMan: null, lockedAt: null, practice: [],
    });
    const players = [out(901, "Out Receiver", "WR", 9), out(902, "Out Back", "RB", 20)] as unknown as InjuredPlayer[];
    const injuries = { season: counted.season!, week: 16, players };
    const rows = rowsOf(open("", { injuries })).map(text);
    assert.match(rows.at(-2)!, /^ATL Out Back Out RB Falcons vs TB knee Out – No games this season/, "the better one first");
    assert.match(rows.at(-1)!, /^ATL Out Receiver/);
    assert.match(text(open("", { injuries })), /Out this week Ruled out, so they get no projection/);
    assert.doesNotMatch(text(open("left=1", { injuries })), /Out this week/, "nobody who is out is still to play");
  });

  it("marks a quarterback only Sleeper has Out, and nobody else", () => {
    const content = counted.page.content.map((row) => ({ ...row, outOnSleeper: row.playerId === burrow.playerId, locked: false }));
    const marked = rowsOf(open("", { board: { ...counted, page: { ...counted.page, content } } })).filter((row) => row.includes("Sleeper"));
    assert.equal(marked.length, 1);
    assert.match(marked[0], new RegExp(`aria-label="[^"]*${burrow.name}[^"]*Out on Sleeper, not official yet`));
    assert.deepEqual(rowsOf(open()).filter((row) => row.includes("Sleeper")), []);
  });

  it("says when nothing moved him, and when his game has begun", () => {
    const quiet = (locked: boolean) => ({
      ...counted, page: { ...counted.page, content: [{ ...gibbs, locked, reasons: [], usual: gibbs.points, other: 0 }] },
    });
    assert.match(text(rowsOf(open("", { board: quiet(false) }))[0]), /Mon 8:15 21\.5 21\.5 0 Nothing new/);
    assert.match(text(rowsOf(open("", { board: quiet(true) }))[0]), /Started 21\.5 21\.5 0 Game started/);
  });

  it("can leave out everybody whose game has begun", () => {
    const content = [{ ...burrow, locked: true }, { ...gibbs, locked: false }];
    const board = { ...counted, page: { ...counted.page, content } };
    assert.equal(rowsOf(open("", { board })).length, 2);
    const left = rowsOf(open("left=1", { board }));
    assert.equal(left.length, 1);
    assert.match(text(left[0]), /^2 DET Jahmyr Gibbs/, "still second");
  });

  it("sorts by any column, and keeps a player's place while it is sorted or searched", () => {
    assert.match(text(rowsOf(open("sort=down"))[0]), /^2 DET Jahmyr Gibbs/);
    assert.match(text(rowsOf(open("sort=usual"))[0]), /^2 DET Jahmyr Gibbs/);
    assert.match(headOf(open("sort=down")), /Change ↑/);
    // Another list's column is not one of this one's.
    assert.match(headOf(open("cols=weeks&sort=line")), /Projected ↓/);
    const found = rowsOf(open("q=burrow&sort=down")).map((r) => text(r));
    assert.equal(found.length, 1);
    assert.match(found[0], /^1 CIN Joe Burrow/);
    assert.match(text(open("q=nobody")), /Nobody called “nobody” in this list\./);
  });
});

describe("the panel beside the list", () => {
  const field = { id: "DET00", name: "Ford Field" };
  const games = { season: 2026, week: 16, games: [{ id: 1, home: { team: "DET" }, away: { team: "NYG" }, stadium: field }] } as unknown as GameWeek;
  const later = { ...counted, page: { ...counted.page, content: [{ ...burrow, locked: true }, gibbs] } };

  it("opens on the first one still to play, with his number and everything it is made of", () => {
    const panel = panelOf(open("", { board: later, games }));
    assert.match(text(panel), /Jahmyr Gibbs RB Lions , vs Giants, Mon 8:15 PM/);
    assert.match(text(panel), /21\.5 should score RB\d* in Week 16 What he usually scores 27\.2 How he’s being used .* −5\.8 How well he’s playing .* \+0\.1/);
    assert.match(text(panel), /Wk 17 – Wk 18 21\.0/);
    const [link] = tags(panel, "a").filter((a) => attribute(a, "href")!.startsWith("/players/"));
    assert.equal(attribute(link, "href"), `/players/${gibbs.playerId}?season=2026&amp;profileId=2`);
  });

  it("never draws a stadium without saying whose photo it is", () => {
    const panel = panelOf(open("", { board: later, games }));
    assert.equal(attribute(tags(panel, "img")[0], "src"), "/stadium/DET00.webp");
    assert.match(text(panel), /Ford Field\. Photo: Mikerussell , CC BY-SA 3\.0 , cropped/);
    const elsewhere = { ...games, games: [{ ...games.games[0], stadium: { id: "LON00", name: "Wembley Stadium" } }] };
    assert.doesNotMatch(panelOf(open("", { board: later, games: elsewhere })), /<img|Photo/);
  });
});

describe("what Rankings says its points are", () => {
  it("says what the week changes, and whose miss its figures are, once the week counts", () => {
    const page = text(open());
    assert.match(page, /Typical miss about 5\.5 pts \(PPR\) on usual points, availability checked/);
    assert.match(page, /the week counts too: what the betting line expects his team to score, the weather, .* how he.s being used, and how well he.s playing\./);
    assert.match(page, /How he.s being used is his share of the snaps, whether it changed in his last two games,/);
    assert.match(page, /How far off his usual points have been About 5\.5 points \(PPR\) if he plays\./);
    assert.match(page, /It doesn.t look at how the opponent defends his position/);
    assert.match(page, /Not ranked: 111 out or inactive · 43 quarterbacks not expected to start · /);
    assert.match(page, /our backtest followed played\. A Doubtful quarterback isn.t ranked\. The healthy one behind him is\./);
    assert.match(page, /“Out on Sleeper” can be last week.s news, so he stays ranked until his team.s injury report is in\./);
    assert.doesNotMatch(page, /doesn.t look at matchups, betting lines, weather|aren’t counted yet/);
  });

  it("says it looks at neither the line nor the weather until then", () => {
    // All of it but the credits, which name Sleeper for its ids.
    const page = text(open("", { board: before }).replace(/<div data-list-credits[^]*?<\/div>/, ""));
    assert.match(page, /Typical miss about 5\.5 pts \(PPR\), availability checked/);
    assert.match(page, /How far off it has been About 5\.5 points/);
    assert.match(page, /doesn.t look at matchups, betting lines, weather/);
    assert.match(page, /Doubtful \(D\) players are projected as if they play/);
    assert.match(page, /The betting line, the weather, injuries, how he’s being used and how well he’s playing aren.t counted yet\./);
    assert.doesNotMatch(page, /usual points|the week counts|expected to start|Doubtful quarterback|Sleeper|undefined/);
  });
});

describe("Rankings, a season", () => {
  it("is what an address with a season, a window or a view opens, as it always was", () => {
    const html = open(`season=${SEASON}`);
    assert.match(text(html), /A Season Leader led 2024\. 312\.4 points in 13 games\. Half PPR, 2024 through Week 18, 2 players\./);
    assert.match(headOf(html), /^Place Player Points ↓ Games Average Last 4 Change Wk 17 Wk 18$/);
    const [leader, second] = rowsOf(html);
    assert.match(text(leader), /^1 DET A Season Leader RB1 Lions 312\.4 13 24\.0 20\.0 −4\.0 – No game that week 21\.0$/);
    assert.match(text(second), /\+3\.0/);
    assert.match(attribute(tags(leader, "a")[0], "aria-label")!, /^1, A Season Leader, RB1, Lions, 312\.4 points, 24\.0 per game, 13 games, starter range/);
    assert.match(text(panelOf(html)), /312\.4 points in 13 games RB1 in 2024 Points a game RB1 by points a game, starter range 24\.0/);
    // A phone has no Usage columns, so what he has been given is in here too.
    assert.match(text(panelOf(html)), /Against his season −4\.0 Targets 60 Carries 201/);
  });

  it("keeps the usage view and the per-game window", () => {
    const html = open(`season=${SEASON}&view=usage&scope=per_game`);
    assert.match(headOf(html), /Average ↓ Games Points Last 4 Change Passes Carries Targets$/);
    assert.match(text(rowsOf(html)[0]), /24\.0 13 312\.4 20\.0 −4\.0 0 201 60$/);
  });
});

describe("Rankings, kickers and defenses", () => {
  const saved = captured<{ streamers: StreamerWeek }>("streamers").streamers;
  // The API sends each pick's `parts` too, and the saved answer leaves them out. These are made up.
  const parts = [{ stat: "sacks", value: 2.8, rate: 1, points: 2.8 }, { stat: "interceptions", value: 0.7, rate: 2, points: 1.4 }];
  const streamers = {
    ...saved, defenses: saved.defenses.map((d) => ({ ...d, parts })), kickers: saved.kickers.map((k) => ({ ...k, parts: [] })),
  };

  it("lists them by their points, against each other, and explains the first", () => {
    const html = open("pos=DEF", { streamers });
    assert.match(headOf(html), /^Place Defense Game Projected ↓ Points allowed Sacks Interceptions$/);
    assert.equal(rowsOf(html).length, streamers.defenses.length);
    assert.equal(tags(rowsOf(html).join(""), "a").length, 0, "a defense has no page to open");
    assert.match(text(panelOf(html)), /An average defense/);
    assert.match(text(html), /Points use Sleeper’s default scoring\./);
  });

  it("has a kicker's team and how many leagues have him", () => {
    const html = open("pos=K", { streamers });
    assert.match(headOf(html), /^Place Kicker Game Projected ↓ Team points Rostered$/);
    assert.match(text(panelOf(html)), /An average kicker/);
  });

  it("finds one by name", () => {
    const rows = rowsOf(open("pos=DEF&q=saints", { streamers }));
    assert.equal(rows.length, 1);
    assert.match(text(rows[0]), /Saints DEF/);
  });
});
