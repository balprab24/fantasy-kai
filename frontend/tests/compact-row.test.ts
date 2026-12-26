/**
 * The phone row (components/rankings/CompactRow.tsx) and the board below md. node --test runs
 * TypeScript but not JSX, so the row's words are checked through the two pure modules it draws
 * them from -- lib/compactRow.ts and lib/board.ts -- and its wiring is read as text, the way
 * tests/a11y.test.ts reads components. Every source rule first proves it found what it checks.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { boardFigures, figureLabels, gamesLabel } from "../src/lib/board.ts";
import { compactRowName, moveWords } from "../src/lib/compactRow.ts";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const row = read("components/rankings/CompactRow.tsx");
const list = read("components/rankings/CompactList.tsx");
const board = read("components/RankingsBoard.tsx");

const bijan = {
  rank: 1,
  name: "Bijan Robinson",
  position: "RB",
  posRank: 1,
  team: "Falcons",
  ...boardFigures({ points: 312.4, pointsPerGame: 26 }, "points"),
  move: null,
};

describe("the compact row's labels", () => {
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

  it("are the table's labels too: both label bands read the one definition", () => {
    const headers = read("components/rankings/TierHeader.tsx");
    assert.match(headers, /const labels = figureLabels\(perGame \? "pointsPerGame" : "points"\);/);
    assert.match(headers, /className=\{COL\.primary\}>\{labels\.primary\}<\/th>/);
    assert.match(headers, /className=\{COL\.secondary\}>\{labels\.secondary\}<\/th>/);
    assert.match(list, /const labels = figureLabels\(metric\);/);
    assert.match(list, /\{labels\.primary\}<\/span> · \{labels\.secondary\}/);
  });

  it("say games played as a count", () => {
    assert.equal(gamesLabel(12), "12 games");
    assert.equal(gamesLabel(1), "1 game");
    assert.equal(gamesLabel(0), "0 games");
  });
});

describe("the compact row's accessible name", () => {
  it("reads the row as one line: rank, name, position rank, team, then each figure and its name", () => {
    assert.equal(compactRowName(bijan), "1, Bijan Robinson, RB1, Falcons, 312.4 points, 26.0 per game");
    assert.equal(
      compactRowName({ ...bijan, ...boardFigures({ points: 312.4, pointsPerGame: 26 }, "pointsPerGame") }),
      "1, Bijan Robinson, RB1, Falcons, 26.0 per game, 312.4 total",
    );
  });

  it("leaves out a null secondary, and the row then draws one figure", () => {
    assert.equal(compactRowName({ ...bijan, secondary: null }), "1, Bijan Robinson, RB1, Falcons, 312.4 points");
    assert.match(row, /\{secondary && \(\s*<span data-figure="secondary"/);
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
    assert.match(row, /\{move && <Movement delta=\{move\.delta\} baseline=\{move\.baseline\} size="sm" \/>\}/);
  });

  it("keeps the letters when a position rank cannot be known, and says when there is no team", () => {
    assert.equal(
      compactRowName({ ...bijan, posRank: null, team: null }),
      "1, Bijan Robinson, RB, no team, 312.4 points, 26.0 per game",
    );
  });

  it("is the link's name, and the drawing inside is hidden so nothing is read twice", () => {
    const link = /<Link\b[\s\S]*?\n {6}>/.exec(row)?.[0] ?? "";
    // `extra` carries what a caller drew beyond the row's fields (/week's matchup, kickoff, badge).
    assert.match(
      link,
      /aria-label=\{compactRowName\(\{ rank, name, position, posRank, team, primary, secondary, move, extra: extraName \}\)\}/,
    );
    // The rank and move, the name and position line, and the figures: each hidden.
    assert.equal(row.match(/<span aria-hidden className=/g)?.length, 3);
  });
});

describe("the compact row opens a player the way the table row does", () => {
  it("is one Link with the row's href, scroll={false} and onOpen -- never a router write", () => {
    const link = /<Link\b[\s\S]*?\n {6}>/.exec(row)?.[0] ?? "";
    assert.match(link, /href=\{href\}/);
    assert.match(link, /onClick=\{onOpen\}/);
    assert.match(link, /scroll=\{false\}/);
    // Code only: the doc comment names router.replace to warn against it.
    const code = row.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.match(code, /<Link\b/, "the comment stripping ate the code");
    assert.doesNotMatch(code, /useRouter|router\.|replaceState|pushState/);
    // The table row opens the same way, so the overlay's interception sees one kind of link.
    const table = read("components/rankings/PlayerRow.tsx");
    assert.match(table, /onClick=\{onOpen\}/);
    assert.match(table, /scroll=\{false\}/);
  });

  it("takes plain props, so the week's projections can reuse it: no board row type", () => {
    assert.doesNotMatch(row, /from "@\/lib\/(board|types)"/);
    assert.doesNotMatch(row, /MemberBoardRow|BoardRow|RankingRow/);
    // Its whole board-specific mapping lives in the list instead.
    assert.match(list, /line=\{`\$\{team \?\? "No team"\}, \$\{gamesLabel\(row\.gamesPlayed\)\}`\}/);
  });

  it("is told the team by name on both lists, so its spoken name never spells out letters", () => {
    assert.match(list, /const team = row\.team === null \? null : teamNickname\(row\.team\);/);
    assert.match(list, /\bteam=\{team\}/);
    const week = read("components/week/WeekList.tsx");
    assert.match(week, /\bteam=\{teamNickname\(row\.team\)\}/);
    assert.match(week, /opponent: teamNickname\(row\.opponent\)/);
  });
});

describe("below md the board is the compact list", () => {
  it("switches at Tailwind's own md breakpoint, in Tailwind's own unit", () => {
    const theme = readFileSync(new URL("../node_modules/tailwindcss/theme.css", import.meta.url), "utf8");
    const md = /--breakpoint-md:\s*([\d.]+rem);/.exec(theme)?.[1];
    assert.equal(md, "48rem", "Tailwind's md breakpoint moved");
    assert.doesNotMatch(read("app/globals.css"), /--breakpoint-md/, "the project overrides md");
    assert.match(board, new RegExp(`BOARD_TABLE_QUERY = "\\(min-width: ${md}\\)"`));
    assert.match(board, /const wide = useMediaQuery\(BOARD_TABLE_QUERY, true\);/);
    assert.match(board, /: !wide \? \(\s*<CompactList\b/);
  });

  it("hides the View control below md: the phone row has no Overview or Usage detail", () => {
    const view = /<Select label="View"[^>]*>/.exec(read("components/rankings/FilterBar.tsx"))?.[0] ?? "";
    assert.ok(view, "the View control was not found");
    assert.match(view, /\bmax-md:hidden\b/);
  });

  it("loads with the list's own shape below md and the table's from md, switched in CSS", () => {
    const skeleton = board.slice(board.indexOf("export function BoardSkeleton"));
    assert.match(skeleton, /<div aria-hidden className="md:hidden">/);
    assert.match(skeleton, /<div aria-hidden className="max-md:hidden">/);
  });
});
