/**
 * A season's row in words (lib/compactRow.ts and lib/board.ts), and how a row of any board opens a player
 * (components/rankings/BoardTable.tsx, rendered).
 */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { boardFigures, figureLabels, gamesLabel } from "../src/lib/board.ts";
import { compactRowName, moveWords } from "../src/lib/compactRow.ts";
import { attribute, render, tags, text } from "./support/components.ts";

const { BoardTable } = await import("../src/components/rankings/BoardTable.tsx");

const bijan = {
  rank: 1,
  name: "Bijan Robinson",
  position: "RB",
  posRank: 1,
  team: "Falcons",
  ...boardFigures({ points: 312.4, pointsPerGame: 26 }, "points"),
  move: null,
};

describe("a season row's labels", () => {
  it("name the figure the board is sorted by first: Points then Per game, or Per game then Total", () => {
    assert.deepEqual(figureLabels("points"), { primary: "Points", secondary: "Per game" });
    assert.deepEqual(figureLabels("pointsPerGame"), { primary: "Per game", secondary: "Total" });
    assert.deepEqual(boardFigures({ points: 312.4, pointsPerGame: 26 }, "points"), {
      primary: { value: "312.4", label: "Points" },
      secondary: { value: "26.0", label: "Per game" },
    });
    assert.deepEqual(boardFigures({ points: 312.4, pointsPerGame: 26 }, "pointsPerGame"), {
      primary: { value: "26.0", label: "Per game" },
      secondary: { value: "312.4", label: "Total" },
    });
  });

  it("format a figure the way the table does, with a real minus sign", () => {
    const { primary, secondary } = boardFigures({ points: -1.24, pointsPerGame: -0.04 }, "points");
    assert.equal(primary.value, "−1.2");
    assert.equal(secondary.value, "0.0");
  });

  it("say games played as a count", () => {
    assert.equal(gamesLabel(12), "12 games");
    assert.equal(gamesLabel(1), "1 game");
    assert.equal(gamesLabel(0), "0 games");
  });
});

describe("a season row's accessible name", () => {
  it("reads the row as one line: rank, name, position rank, team, then each figure and its name", () => {
    assert.equal(compactRowName(bijan), "1, Bijan Robinson, RB1, Falcons, 312.4 points, 26.0 per game");
    assert.equal(
      compactRowName({ ...bijan, ...boardFigures({ points: 312.4, pointsPerGame: 26 }, "pointsPerGame") }),
      "1, Bijan Robinson, RB1, Falcons, 26.0 per game, 312.4 total",
    );
  });

  it("leaves out a null secondary", () => {
    assert.equal(compactRowName({ ...bijan, secondary: null }), "1, Bijan Robinson, RB1, Falcons, 312.4 points");
  });

  it("leaves out a null move, and says a shown one as Movement does", () => {
    assert.equal(moveWords(null), null);
    assert.doesNotMatch(compactRowName(bijan), /up|down|change|outside/);
    assert.equal(moveWords({ delta: 3, baseline: 200 }), "up 3");
    assert.equal(moveWords({ delta: -2, baseline: 200 }), "down 2");
    assert.equal(moveWords({ delta: 0, baseline: 200 }), "no change");
    assert.equal(moveWords({ delta: null, baseline: 200 }), "previously outside the top 200");
    assert.equal(
      compactRowName({ ...bijan, move: { delta: -2, baseline: 200 } }),
      "1, Bijan Robinson, RB1, Falcons, 312.4 points, 26.0 per game, down 2",
    );
  });

  it("keeps the letters when a position rank cannot be known, and says when there is no team", () => {
    assert.equal(
      compactRowName({ ...bijan, posRank: null, team: null }),
      "1, Bijan Robinson, RB, no team, 312.4 points, 26.0 per game",
    );
  });
});

describe("a row of the table", () => {
  const cells = [{ tone: "great" as const, figure: "23.6" }, { tone: "none" as const, figure: "–", spoken: "No game that week", title: "No game that week" }];
  const player = {
    id: "p7", place: 3, team: "ATL", name: "Bijan Robinson", href: "/players/7?season=2026&profileId=2", words: "3, Bijan Robinson, in words",
    mark: { short: "65%", words: "65% chance he plays" }, under: "RB1 Falcons", game: { who: "vs NYG", when: "Mon 8:15" }, cells, dim: false,
  };
  const table = (over: object = {}, rows: object[] = [player]) =>
    render(BoardTable, {
      label: "Players", caption: "Who leads", who: "Player", withGames: true, sort: "points", onSort: () => {}, selected: "p7", beside: true,
      columns: [{ key: "points", label: "Projected", lead: true }, { key: "w3", label: "Wk 15" }],
      groups: [{ key: "a", name: "Blazing", note: "1 player, 23.6 points", lamp: 1, rows }],
      onSelect: () => {}, onPress: () => {}, onOpen: () => {}, busy: false, stale: false, ...over,
    } as Parameters<typeof BoardTable>[0]);

  /** The table without what is under it, which has the credits' links. */
  const rows = (html: string) => /<table[^]*<\/table>/.exec(html)![0];

  it("is one link to his page, named by the whole row in words", () => {
    const links = tags(rows(table()), "a");
    assert.equal(links.length, 1);
    assert.equal(attribute(links[0], "href"), "/players/7?season=2026&amp;profileId=2");
    assert.equal(attribute(links[0], "aria-label"), "3, Bijan Robinson, in words");
    assert.equal(attribute(links[0], "aria-current"), "true", "the panel is about him");
    assert.equal(attribute(tags(table({ selected: null }), "a")[0], "aria-current"), null);
  });

  it("is a button for a defense, which has no page", () => {
    const html = table({ onSort: undefined }, [{ ...player, id: "dATL", href: null }]);
    assert.equal(tags(rows(html), "a").length, 0);
    assert.equal(attribute(tags(html, "button")[0], "aria-label"), "3, Bijan Robinson, in words");
  });

  it("names its columns, says which one it is sorted by, and why a box is a dash", () => {
    const html = table();
    assert.deepEqual(tags(html, "th").map((t) => attribute(t, "scope")), ["col", "col", "col", "col", "col", "rowgroup"]);
    assert.deepEqual(tags(html, "th").map((t) => attribute(t, "aria-sort")).filter(Boolean), ["descending"]);
    assert.deepEqual(tags(table({ sort: "w3-asc" }), "th").map((t) => attribute(t, "aria-sort")).filter(Boolean), ["ascending"]);
    assert.match(html, /<span aria-hidden="true">–<\/span><span class="sr-only">No game that week<\/span>/);
    assert.match(text(html), /Blazing 1 player, 23\.6 points 3 ATL Bijan Robinson 65% RB1 Falcons vs NYG Mon 8:15 23\.6/);
  });

  it("scrolls in a frame a keyboard can reach, which says what the arrow keys do", () => {
    const [frame] = tags(table(), "div");
    assert.equal(attribute(frame, "role"), "region");
    assert.equal(attribute(frame, "tabindex"), "0");
    assert.match(attribute(frame, "aria-label")!, /^Players\. Up and down arrows/);
  });
});
