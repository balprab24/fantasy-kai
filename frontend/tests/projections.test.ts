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
  methodNotes,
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

  it("names Sleeper when only Sleeper has him Out, in words at every width", () => {
    const badge = { label: "Out on Sleeper", short: "O", tone: "alert", note: "not official yet" };
    assert.deepEqual(availabilityBadge("AVAILABLE", true), badge);
    assert.deepEqual(availabilityBadge("UNKNOWN", true), badge);
    assert.equal(availabilityBadge("AVAILABLE", false), null);
  });
});

describe("excludedLine", () => {
  it("lists every count it knows that is above zero", () => {
    assert.equal(
      excludedLine({ unavailable: 82, backups: 40, noHistory: 25, bye: 74, notProjected: 0 }),
      "Not ranked: 82 out or inactive · 40 quarterbacks not expected to start · 74 on bye · 25 with no games to project from",
    );
  });

  it("counts one quarterback as one, and none at a position that has none", () => {
    const at = (backups: number) => excludedLine({ unavailable: 3, backups, noHistory: 0, bye: 0, notProjected: 0 });
    assert.equal(at(1), "Not ranked: 3 out or inactive · 1 quarterback not expected to start");
    assert.equal(at(0), "Not ranked: 3 out or inactive");
  });

  it("never prints 0 for a count the API does not know (D6.7)", () => {
    const line = excludedLine({ unavailable: 3, backups: 0, noHistory: null, bye: null, notProjected: null });
    assert.equal(line, "Not ranked: 3 out or inactive");
    assert.doesNotMatch(line ?? "", /\b0\b/);
  });

  it("says the hole by name: a player with history and no line", () => {
    assert.equal(
      excludedLine({ unavailable: 0, backups: 0, noHistory: 0, bye: 0, notProjected: 6 }),
      "Not ranked: 6 without a projection this week",
    );
  });

  it("says nothing when nobody is left out", () => {
    assert.equal(excludedLine({ unavailable: 0, backups: 0, noHistory: 0, bye: 0, notProjected: 0 }), null);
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
    assert.equal(typicalMiss(source([plays, sat]), false).caption, "typical miss about 5.5 pts (PPR)");
  });

  it("gives the popover both figures, the second worded as D6.1 says", () => {
    const { heading, figures } = typicalMiss(source([plays, sat]), false);
    assert.equal(heading, "How far off it has been");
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
    assert.equal(typicalMiss(source([sat, plays]), false).caption, "typical miss about 5.5 pts (PPR)");
  });

  it("leaves out a figure the API does not send rather than inventing one", () => {
    const { caption, figures } = typicalMiss(source([sat]), false);
    assert.equal(caption, null);
    assert.equal(figures.length, 1);
  });

  it("prints the API's number with one decimal, whatever it is", () => {
    assert.equal(typicalMiss(source([{ ...plays, value: 5 }]), false).caption, "typical miss about 5.0 pts (PPR)");
  });

  it("says the same figures are for his usual points once the week counts too", () => {
    const { caption, heading, figures } = typicalMiss(source([plays, sat]), true);
    assert.equal(caption, "typical miss about 5.5 pts (PPR) on usual points");
    assert.equal(heading, "How far off his usual points have been");
    assert.deepEqual(figures, typicalMiss(source([plays, sat]), false).figures);
    assert.equal(typicalMiss(source([sat]), true).caption, null);
  });
});

describe("what the method counts", () => {
  it("says it ignores the betting line and the weather until the week has been counted", () => {
    const { counts, ignores } = methodNotes(false);
    assert.equal(counts, null);
    for (const word of [/matchups/, /betting lines/, /weather/, /official report/]) assert.match(ignores, word);
  });

  it("then names the six things that count, what the last two are, and no longer says it ignores them", () => {
    const { counts, ignores } = methodNotes(true);
    for (const word of [/betting line/, /weather/, /first game back/, /teammate who is out/, /how he's being used/, /how well he's playing/]) {
      assert.match(counts ?? "", word);
    }
    // A raise stopped counting for everyone but a quarterback in week-signals-v2.
    assert.match(counts ?? "", /A bad betting line lowers everyone\. A good one only lifts a quarterback\.$/);
    for (const word of [/share of the snaps/, /last two games/, /with his chances/, /worth to his team/]) assert.match(methodNotes(true).role ?? "", word);
    assert.equal(methodNotes(false).role, null);
    assert.match(counts ?? "", /Once he has played three games/);
    assert.doesNotMatch(ignores, /betting|weather|official report/);
    for (const word of [/opponent/, /game script/, /reports we read/]) assert.match(ignores, word);
  });

  it("says a Doubtful quarterback isn't ranked only where he isn't, and what a mark means either way", () => {
    const marks = /^Questionable \(Q\) and Doubtful \(D\) players are projected as if they play\. In 2025, none of the 11 Doubtful players our backtest followed played\./;
    for (const counted of [false, true]) assert.match(methodNotes(counted).statuses, marks);
    assert.doesNotMatch(methodNotes(false).statuses, /quarterback/);
    assert.match(methodNotes(true).statuses, / A Doubtful quarterback isn't ranked\. The healthy one behind him is\. /);
    assert.match(methodNotes(true).statuses, /\. “Out on Sleeper” can be last week's news, so he stays ranked until his team's injury report is in\.$/);
  });
});

describe("a /week row's words", () => {
  const row = { home: false, opponent: "Browns", locked: false, status: "AVAILABLE" as const };

  it("reads where and when he plays", () => {
    assert.deepEqual(weekRowWords(row, "Sun 1:00 PM ET"), ["away at Browns", "kicks off Sun 1:00 PM ET"]);
  });

  it("reads a lock instead of a kickoff once the game has started", () => {
    assert.deepEqual(weekRowWords({ ...row, locked: true }, "Sun 1:00 PM ET"), [
      "away at Browns",
      "locked, his game has kicked off",
    ]);
  });

  it("says a missing kickoff rather than skipping it", () => {
    assert.deepEqual(weekRowWords(row, null), ["away at Browns", "kickoff time to be decided"]);
  });

  it("reads the badge in words, the Doubtful qualifier included", () => {
    assert.deepEqual(weekRowWords({ ...row, status: "DOUBTFUL" }, "Sun 1:00 PM ET").at(-1), "Doubtful, if he plays");
    assert.deepEqual(weekRowWords({ ...row, status: "QUESTIONABLE" }, "Sun 1:00 PM ET").at(-1), "Questionable");
    assert.deepEqual(weekRowWords({ ...row, outOnSleeper: true }, "Sun 1:00 PM ET").at(-1), "Out on Sleeper, not official yet");
  });

  it("ends a compact row's name with them, and leaves the season board's name as it was", () => {
    const base = {
      rank: 33,
      name: "Ja'Marr Chase",
      position: "WR",
      posRank: 6,
      team: "Bengals",
      primary: { value: "15.1", label: "Projected points" },
      secondary: null,
      move: null,
    };
    assert.equal(compactRowName(base), "33, Ja'Marr Chase, WR6, Bengals, 15.1 projected points");
    assert.equal(
      compactRowName({ ...base, extra: weekRowWords(row, "Sun 1:00 PM ET") }),
      "33, Ja'Marr Chase, WR6, Bengals, 15.1 projected points, away at Browns, kicks off Sun 1:00 PM ET",
    );
  });
});
