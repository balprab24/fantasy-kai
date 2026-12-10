/**
 * The words /week says about the projection board (lib/projections.ts): the state notice, the
 * availability badge, the "not ranked" line and the typical-miss figures. Each rule here has a
 * source: docs/projections-slice-6-plan.md §5.4, D6.1 and D6.7, and the 2026-12-06 decision that a
 * Doubtful player is shown loudly.
 */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import {
  availabilityBadge,
  boardNotice,
  excludedLine,
  matchupLabel,
  METHOD_IGNORES,
  typicalMiss,
  weekRowWords,
} from "../src/lib/projections.ts";
import { compactRowName } from "../src/lib/compactRow.ts";
import type { AvailabilityStatus, ErrorFigure, ProjectionSource } from "../src/lib/types.ts";

describe("boardNotice", () => {
  it("says nothing over a ready board", () => {
    assert.equal(boardNotice("READY", 14, 14), null);
  });

  it("says week 1 is built from last season's games", () => {
    assert.equal(boardNotice("READY", 1, 1), "Week 1 projections are built from last season's games.");
  });

  it("names both weeks when the rows are an earlier week's", () => {
    assert.equal(boardNotice("STALE", 14, 13), "Showing Week 13 projections. Week 14 projections aren't out yet.");
  });

  it("calls a same-week stale board out of date rather than naming a week twice", () => {
    assert.equal(boardNotice("STALE", 14, 14), "These projections are out of date.");
  });

  it("says the week's projections are not out yet when none are stored", () => {
    assert.equal(boardNotice("UNAVAILABLE", 14, null), "Week 14 projections aren't out yet.");
  });

  it("never says 'not out yet' when there is no week left to wait for", () => {
    const text = boardNotice("NO_UPCOMING_WEEK", null, null);
    assert.equal(text, "No games left to project. Projections return with next season.");
    assert.doesNotMatch(text ?? "", /not out yet|not generated/i);
  });
});

describe("availabilityBadge", () => {
  const every: AvailabilityStatus[] = [
    "AVAILABLE",
    "QUESTIONABLE",
    "DOUBTFUL",
    "OUT",
    "RESERVE",
    "NOT_ON_ROSTER",
    "UNKNOWN",
  ];

  it("puts no badge on an available player, nor on every player before the report exists", () => {
    assert.equal(availabilityBadge("AVAILABLE"), null);
    assert.equal(availabilityBadge("UNKNOWN"), null);
  });

  it("marks Questionable as a caution", () => {
    assert.deepEqual(availabilityBadge("QUESTIONABLE"), { label: "Questionable", short: "Q", tone: "caution", note: null });
  });

  it("makes Doubtful loud and says the number assumes he plays", () => {
    assert.deepEqual(availabilityBadge("DOUBTFUL"), { label: "Doubtful", short: "D", tone: "alert", note: "if he plays" });
  });

  it("says an unranked player is not ranked", () => {
    for (const status of ["OUT", "RESERVE", "NOT_ON_ROSTER"] as const) {
      assert.equal(availabilityBadge(status)?.note, "not ranked", status);
    }
  });

  it("answers every status the API can send", () => {
    for (const status of every) assert.doesNotThrow(() => availabilityBadge(status), status);
  });
});

describe("excludedLine", () => {
  it("lists every count it knows that is above zero", () => {
    assert.equal(
      excludedLine({ unavailable: 82, noHistory: 25, bye: 74, notProjected: 0 }),
      "Not ranked: 82 out or inactive · 74 on bye · 25 with no games to project from",
    );
  });

  it("never prints 0 for a count the API does not know (D6.7)", () => {
    const line = excludedLine({ unavailable: 3, noHistory: null, bye: null, notProjected: null });
    assert.equal(line, "Not ranked: 3 out or inactive");
    assert.doesNotMatch(line ?? "", /\b0\b/);
  });

  it("says the hole by name: a player with history and no line", () => {
    assert.equal(
      excludedLine({ unavailable: 0, noHistory: 0, bye: 0, notProjected: 6 }),
      "Not ranked: 6 without a projection this week",
    );
  });

  it("says nothing when nobody is left out", () => {
    assert.equal(excludedLine({ unavailable: 0, noHistory: 0, bye: 0, notProjected: 0 }), null);
  });
});

describe("typicalMiss", () => {
  const plays: ErrorFigure = {
    kind: "IF_HE_PLAYS",
    value: 5.5,
    population: "each week's most-used skill players (top 32 QB, 64 RB, 96 WR, 32 TE by opportunity) who played",
    measured: [{ season: 2025, weeks: null, mae: 5.512, n: 3807 }],
  };
  const sat: ErrorFigure = {
    kind: "BEFORE_KICKOFF",
    value: 5.9,
    population: "the same players, chosen before kickoff, counting each who then did not play as a zero",
    measured: [{ season: 2025, weeks: null, mae: 5.887, n: 3808 }],
  };
  const source = (figures: ErrorFigure[]): ProjectionSource => ({
    id: "weighted-average-v1",
    label: "Fantasy-Kai Baseline",
    summary: "A weighted average of the player's recent games.",
    typicalError: { metric: "PPR MAE", figures },
  });

  it("puts the if-he-plays figure in the caption, labelled PPR", () => {
    assert.equal(typicalMiss(source([plays, sat])).caption, "typical miss about 5.5 pts (PPR)");
  });

  it("gives the popover both figures, the second worded as D6.1 says", () => {
    const { figures } = typicalMiss(source([plays, sat]));
    assert.deepEqual(
      figures.map((f) => f.text),
      [
        "About 5.5 points (PPR) if he plays.",
        "About 5.9 points (PPR) counting every player who then sat as a zero.",
      ],
    );
    assert.equal(figures[1].population, sat.population);
    assert.doesNotMatch(figures[1].text, /surprise/i);
  });

  it("finds a figure by its kind, not by its place in the list", () => {
    assert.equal(typicalMiss(source([sat, plays])).caption, "typical miss about 5.5 pts (PPR)");
  });

  it("leaves out a figure the API does not send rather than inventing one", () => {
    const { caption, figures } = typicalMiss(source([sat]));
    assert.equal(caption, null);
    assert.equal(figures.length, 1);
  });

  it("prints the API's number with one decimal, whatever it is", () => {
    assert.equal(typicalMiss(source([{ ...plays, value: 5 }])).caption, "typical miss about 5.0 pts (PPR)");
  });
});

it("says what the method ignores, the betting line included", () => {
  for (const word of [/matchups/, /betting lines/, /weather/, /official report/]) assert.match(METHOD_IGNORES, word);
});

describe("a /week row's words", () => {
  const row = { home: false, opponent: "CLE", locked: false, status: "AVAILABLE" as const };

  it("names the matchup the way a box score does", () => {
    assert.equal(matchupLabel(false, "CLE"), "@ CLE");
    assert.equal(matchupLabel(true, "DAL"), "vs DAL");
  });

  it("reads where and when he plays", () => {
    assert.deepEqual(weekRowWords(row, "Sun 1:00 PM ET"), ["away at CLE", "kicks off Sun 1:00 PM ET"]);
  });

  it("reads a lock instead of a kickoff once the game has started", () => {
    assert.deepEqual(weekRowWords({ ...row, locked: true }, "Sun 1:00 PM ET"), [
      "away at CLE",
      "locked, his game has kicked off",
    ]);
  });

  it("says a missing kickoff rather than skipping it", () => {
    assert.deepEqual(weekRowWords(row, null), ["away at CLE", "kickoff time to be decided"]);
  });

  it("reads the badge in words, the Doubtful qualifier included", () => {
    assert.deepEqual(weekRowWords({ ...row, status: "DOUBTFUL" }, "Sun 1:00 PM ET").at(-1), "Doubtful, if he plays");
    assert.deepEqual(weekRowWords({ ...row, status: "QUESTIONABLE" }, "Sun 1:00 PM ET").at(-1), "Questionable");
  });

  it("ends a compact row's name with them, and leaves the season board's name as it was", () => {
    const base = {
      rank: 33,
      name: "Ja'Marr Chase",
      position: "WR",
      posRank: 6,
      team: "CIN",
      primary: { value: "15.1", label: "Projected points" },
      secondary: null,
      move: null,
    };
    assert.equal(compactRowName(base), "33, Ja'Marr Chase, WR6, CIN, 15.1 projected points");
    assert.equal(
      compactRowName({ ...base, extra: weekRowWords(row, "Sun 1:00 PM ET") }),
      "33, Ja'Marr Chase, WR6, CIN, 15.1 projected points, away at CLE, kicks off Sun 1:00 PM ET",
    );
  });
});
