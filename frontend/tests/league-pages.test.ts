/** `lib/leaguePages.ts`, `lib/lastLeague.ts` and the two colors only a league's pages use: the words, without a page. */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import "./support/components.ts";
import type { LeagueMatchup, LeagueMove, LeaguePlayer, LeagueStage, LeagueTeamLine, MatchupSide } from "../src/lib/types.ts";

const { gainTone, rankTone } = await import("../src/lib/bands.ts");
const { lastLeague, leagueToOpen, rememberLeague } = await import("../src/lib/lastLeague.ts");
const {
  MOST_MOVES, added, barWords, doingWords, freeUnder, gained, gapWords, hiddenWords, lineupNote, moveWords, movesSearch, notCountedWords, noteOnSet, pageHint,
  parseMoves, points, pointsCaption, pointsStamp, pointsUnit, roundWords, sideWords, signed, streakWords, totalsWords, viewPath, weekWords, weeksWords,
} = await import("../src/lib/leaguePages.ts");

const STAGE: LeagueStage = { phase: "PLAYING", week: 16, lastWeek: 17, weeks: [16, 17], mine: "PLAYING", playoffs: true, notCounted: [] };
const FINISHED: LeagueStage = { ...STAGE, phase: "FINISHED", week: null, weeks: [], mine: null, playoffs: false };
const player = (over: Partial<LeaguePlayer> = {}): LeaguePlayer => ({
  id: 7, playerId: 7, name: "Quinn Fixture", position: "QB", team: "DAL", opponent: "NYG", home: true, kickoff: "2026-12-27T18:00:00Z", started: false,
  thisWeek: 18, usual: 17, points: 17.5, rank: 9, status: "AVAILABLE", away: null, instead: null, ...over,
});
const side = (total: number, over: Partial<MatchupSide> = {}): MatchupSide => ({
  externalTeamId: "1", name: "Paper Tigers", wins: 9, losses: 5, ties: 0, total, scored: 0, toPlay: 9, waiting: 0, ...over,
});

describe("a figure", () => {
  it("has the comma a season's total needs, and nothing else changes", () => {
    assert.deepEqual([1855.64, 999.96, 1000, 98.55, 0, -1204.3].map(points), ["1,855.6", "1,000.0", "1,000.0", "98.5", "0.0", "−1,204.3"]);
  });

  // 77.85 is a little under in binary, so toFixed prints 77.8 where rounding ten times it gives 77.9.
  it("that is a difference is the difference of the two as printed, so the line adds up", () => {
    assert.equal(gained({ before: 113.54, after: 113.84 }), 0.3);
    assert.equal(gained({ before: 10.04, after: 10.06 }), 0.1);
    assert.equal(gained({ before: 77.85, after: 85.6 }), Number((85.6 - Number(points(77.85))).toFixed(1)));
    const mine = side(77.85), theirs = side(85.6);
    assert.equal(gapWords(mine, theirs).by, `by ${(Number(points(theirs.total)) - Number(points(mine.total))).toFixed(1)}`);
  });

  it("has its sign, and a true minus", () => {
    assert.deepEqual([4.46, -1.24, 0, 0.04, -0.04].map(signed), ["+4.5", "−1.2", "0", "0", "0"]);
  });

  it("is a week's until the season is over", () => {
    assert.equal(pointsUnit(STAGE), "points a week");
    assert.equal(pointsUnit(FINISHED), "points this season");
  });
});

describe("the weeks a figure is over", () => {
  it("are named", () => {
    assert.deepEqual([[], [17], [16, 17], [14, 15, 16, 17]].map(weeksWords), ["", "week 17", "weeks 16 and 17", "weeks 14 to 17"]);
    assert.equal(totalsWords(STAGE), "The totals are an average of weeks 16 and 17, each with the best lineup of its week, byes and injuries counted.");
    // One week is no average.
    assert.equal(totalsWords({ ...STAGE, week: 17, weeks: [17] }), "The totals are for week 17, with each team’s best lineup.");
    assert.equal(totalsWords(FINISHED), "The totals are the season’s, to its last week.");
  });

  it("are explained when the lineup under Try a move isn't this week's", () => {
    const move = { add: player(), drop: null };
    assert.equal(weekWords({ stage: STAGE, week: 16, moves: [] }), null);
    assert.equal(weekWords({ stage: STAGE, week: 16, moves: [move] }), null);
    assert.equal(weekWords({ stage: STAGE, week: 17, moves: [] }), "It’s too late to change week 16, so this is week 17.");
    for (const mine of ["BYE", "NO_GAME"] as const) assert.equal(weekWords({ stage: { ...STAGE, mine }, week: 17, moves: [] }), "You have no game in week 16, so this is week 17.");
    assert.equal(weekWords({ stage: STAGE, week: 17, moves: [move] }), "Week 17 is the first you can still change with him in it.");
    assert.match(weekWords({ stage: STAGE, week: 17, moves: [move, move] })!, /with all of them in it\.$/);
    assert.equal(weekWords({ stage: FINISHED, week: null, moves: [] }), null);
  });

  it("decide what is said after a starter's name", () => {
    const line = { slot: "QB", label: "QB", player: player(), points: 18, scored: false, counted: true, unknown: false, added: false };
    assert.equal(lineupNote(line, true), null);
    assert.equal(lineupNote({ ...line, player: player({ started: true }) }, true), "started");
    assert.equal(lineupNote({ ...line, player: player({ started: true }), scored: true }, true), "scored");
    assert.equal(lineupNote({ ...line, player: player({ started: true, away: "OUT" }) }, true), "out");
    // His game this week says nothing about the next one.
    assert.equal(lineupNote({ ...line, player: player({ started: true }) }, false), null);
    for (const thisWeek of [true, false]) assert.equal(lineupNote({ ...line, scored: true, counted: false }, thisWeek), "not counted");
    assert.equal(lineupNote({ ...line, player: null, points: null }, true), null);
  });
});

describe("the line beside My Teams", () => {
  const matchup = (over: Partial<LeagueMatchup>) => ({ stage: STAGE, week: 16, theirs: null, doing: "PLAYING", consolation: false, ...over }) as LeagueMatchup;

  it("says what each page is", () => {
    assert.equal(pageHint(null, STAGE, null), "Teams ranked by the points a week their best lineup should score.");
    assert.equal(pageHint("roster", STAGE, null), "Your best lineup, and what to do next.");
    assert.equal(pageHint("waivers", STAGE, null), "Free players in this league, by what they add to your best lineup.");
    assert.equal(pageHint("matchup", STAGE, matchup({ theirs: side(1, { name: "Salt Flats" }) })), "Week 16, you against Salt Flats.");
  });

  it("waits for the page", () => {
    assert.equal(pageHint(null, null, null), null);
    assert.equal(pageHint("matchup", STAGE, null), null);
  });

  it("says a knocked-out team's season is over, on every page", () => {
    const stage: LeagueStage = { ...STAGE, mine: "OUT" };
    for (const segment of [null, "roster", "waivers"] as const) assert.match(pageHint(segment, stage, null)!, /^Your season is over\. /);
    assert.equal(pageHint("matchup", stage, matchup({ stage, doing: "OUT" })), "Week 16. Your season is over.");
    assert.equal(
      pageHint("matchup", stage, matchup({ stage, theirs: side(1, { name: "Salt Flats" }), consolation: true })),
      "Your season is over. Week 16 is a consolation game against Salt Flats.",
    );
  });

  it("says a finished league's season is over, on every page", () => {
    for (const segment of [null, "roster", "waivers"] as const) assert.match(pageHint(segment, FINISHED, null)!, /^This league’s season is over\. /);
    assert.equal(
      pageHint("matchup", FINISHED, matchup({ stage: FINISHED, week: 15, theirs: side(1, { name: "Salt Flats" }) })),
      "This league’s season is over. Your last game was week 15, against Salt Flats.",
    );
    assert.equal(pageHint("matchup", FINISHED, matchup({ stage: FINISHED, week: null })), "This league’s season is over.");
  });

  it("says a week off is one, and never that somebody plays who doesn't", () => {
    assert.equal(pageHint("matchup", STAGE, matchup({ doing: "BYE" })), "Week 16. You have the week off.");
    assert.equal(pageHint(null, { ...STAGE, phase: "NOT_STARTED" }, null), "This season hasn’t started.");
    assert.match(doingWords("BYE"), /play in the next round/);
    assert.match(doingWords("OUT"), /out of the playoffs/);
  });
});

describe("a matchup", () => {
  it("is a gap in points, and never a chance of winning", () => {
    assert.deepEqual(gapWords(side(118.2), side(107.1)), { words: "You’re ahead", by: "by 11.1" });
    assert.deepEqual(gapWords(side(99.2), side(113.6)), { words: "You’re behind", by: "by 14.4" });
    assert.deepEqual(gapWords(side(100), side(107.9)), { words: "Close one, you’re behind", by: "by 7.9" });
    assert.deepEqual(gapWords(side(100), side(108)), { words: "You’re behind", by: "by 8.0" });
    assert.deepEqual(gapWords(side(100.04), side(100)), { words: "You’re level", by: null });
  });

  it("is over once nobody is left to play or to be counted, and is still not called a win", () => {
    const done = { toPlay: 0, waiting: 0 };
    assert.deepEqual(gapWords(side(85.7, done), side(119, done)), { words: "You finished behind", by: "by 33.3" });
    assert.equal(gapWords(side(119, done), side(85.7, done)).words, "You finished ahead");
    assert.equal(gapWords(side(119, done), side(119, done)).words, "You finished level");
    // One man's game has begun and we don't have his points: nothing is finished.
    assert.equal(gapWords(side(119, done), side(85.7, { toPlay: 0, waiting: 1 })).words, "You’re ahead");
  });

  it("says what has been scored and who is left", () => {
    assert.equal(sideWords(side(1, { scored: 61.84, toPlay: 4, waiting: 2 })), "61.8 scored, 4 to play, 2 started");
    assert.equal(sideWords(side(1, { scored: 85.7, toPlay: 0, waiting: 0 })), "85.7 scored, 0 to play");
    assert.equal(sideWords(side(1, { scored: 0, toPlay: 0, waiting: 3 })), "0.0 scored, 3 started");
  });

  it("says which week of a two-week round it is, and that the other isn't in it", () => {
    assert.equal(roundWords({ week: 16, otherWeek: null }), null);
    assert.match(roundWords({ week: 16, otherWeek: 17 })!, /week 16’s points, and week 17 counts too/);
    assert.match(roundWords({ week: 17, otherWeek: 16 })!, /week 17’s points, without what week 16 added/);
  });
});

describe("what is under a man's points", () => {
  it("is scored, started, projected, or why he has none", () => {
    assert.equal(pointsCaption(true, player({ started: true })), "scored");
    assert.equal(pointsCaption(false, player({ started: true })), "started");
    assert.equal(pointsCaption(false, player()), "projected");
    assert.equal(pointsCaption(false, player({ started: true, away: "OUT" })), "out");
    assert.equal(pointsCaption(false, player({ away: "BYE" })), "bye");
    assert.equal(pointsCaption(false, player({ away: "RESERVE" })), "on IR");
    assert.equal(pointsCaption(false, player({ away: "BACKUP" })), "not starting");
  });

  it("says when points come in, and never that they are live", () => {
    assert.equal(pointsStamp(null), "Points come in the morning after a game.");
    assert.equal(pointsStamp("2026-12-27T18:50:47Z"), "Points come in the morning after a game. Last updated Sun 1:50 PM ET.");
  });
});

describe("what is left out of a total", () => {
  it("is said, and why", () => {
    assert.equal(notCountedWords([]), null);
    assert.match(notCountedWords(["K"])!, /^Kickers aren’t in any team’s total here/);
    assert.match(notCountedWords(["D/ST", "K"])!, /^Kickers and defenses aren’t/);
    assert.equal(notCountedWords(["LB", "DB"]), "LB, DB spots aren’t in any total: we don’t project those positions.");
    assert.match(notCountedWords(["D/ST", "LB"])!, /^Defenses aren’t .* LB spots aren’t/);
  });
});

describe("a team", () => {
  it("has its bar in words, for somebody who can't see it", () => {
    const team = { points: 1130.2, others: 14.1, parts: [{ position: "QB", points: 20.3, rank: 4 }, { position: "RB", points: 30, rank: 1 }] } as unknown as LeagueTeamLine;
    assert.equal(barWords(team, "points a week"), "1,130.2 points a week: QB 20.3, 4th in the league; RB 30.0, 1st in the league; kicker and defense 14.1");
    assert.doesNotMatch(barWords({ ...team, others: null }, "points a week"), /kicker/);
  });

  it("has a streak when the league says one", () => {
    assert.deepEqual([null, 0, 1, 3, -1, -4].map(streakWords), [null, null, "Won the last one", "Won 3 in a row", "Lost the last one", "Lost 4 in a row"]);
  });
});

describe("what to do next", () => {
  const he = player(), other = player({ id: 8, name: "Ravi Fixture", position: "RB", thisWeek: 12.04 });
  const move = (over: Partial<LeagueMove>): LeagueMove => ({ kind: "START", player: he, other, odds: null, week: 16, points: null, ...over });

  it("replaces a man who won't play, with why and what it adds", () => {
    const words = moveWords(move({ kind: "REPLACE", player: player({ away: "BYE" }), points: { before: 90.02, after: 102.06 } }));
    assert.deepEqual(words, { title: "Start Ravi Fixture for Quinn Fixture", body: "Quinn Fixture has the week off. Ravi Fixture adds 12.1 points this week." });
    const said = (over: Partial<LeaguePlayer>) => moveWords(move({ kind: "REPLACE", player: player(over), other: null })).body;
    assert.match(said({ away: "OUT" }), /won’t play this week\. Nobody on your bench can start for him\./);
    assert.match(said({ away: "RESERVE" }), /on injured reserve/);
    assert.match(said({ away: "NO_TEAM" }), /isn’t on a team/);
    assert.match(said({ away: "BACKUP", instead: "Tess Fixture" }), /^Tess Fixture is starting instead of Quinn Fixture\./);
  });

  it("starts the better man, has a backup ready, and picks somebody up", () => {
    assert.deepEqual(moveWords(move({ points: { before: 90, after: 91.5 } })), { title: "Start Quinn Fixture over Ravi Fixture", body: "Adds 1.5 points this week." });
    assert.deepEqual(moveWords(move({ other: null, points: { before: 90, after: 101.5 } })), {
      title: "Start Quinn Fixture", body: "Adds 11.5 points this week. You have an empty spot he can fill.",
    });
    assert.deepEqual(moveWords(move({ kind: "BACKUP", odds: 0.62 })), {
      title: "Have a backup ready for Quinn Fixture",
      body: "Quinn Fixture is 62% to play. Ravi Fixture is your best option still to play, 12.0 points.",
    });
    assert.deepEqual(moveWords(move({ kind: "PICKUP", week: 17, points: { before: 113.5, after: 115 } })), {
      title: "Pick up Quinn Fixture, drop Ravi Fixture", body: "Adds 1.5 points to your best lineup in week 17.",
    });
    assert.match(moveWords(move({ kind: "PICKUP", other: null, points: { before: 113.5, after: 115 } })).body, /You have an open spot\.$/);
  });

  it("says what the lineup they set is short of, and nothing when it isn't", () => {
    assert.equal(noteOnSet(118.2, 111.94, "ESPN"), "The lineup set on ESPN comes to 111.9, 6.3 short of this one.");
    assert.equal(noteOnSet(118.2, 118.2, "ESPN"), null);
  });
});

describe("the moves in an address", () => {
  const read = (search: string) => parseMoves(new URLSearchParams(search));

  it("are read back as they were written, a defense's below zero with them", () => {
    const moves = ["344:12", "-9", "500:-3"];
    assert.deepEqual(read(movesSearch(moves)), moves);
    assert.equal(movesSearch([]), "");
    assert.deepEqual(moves.map(added), [344, -9, 500]);
  });

  it("are left out when they aren't moves, and stop at what the API takes", () => {
    assert.deepEqual(read("?try=0&try=abc&try=1:&try=1:0&try=1%2F..&try=12345678901&try=5&other=6"), ["5"]);
    assert.equal(read(movesSearch(Array.from({ length: 14 }, (_, i) => `${i + 1}`))).length, MOST_MOVES);
  });
});

describe("who is free", () => {
  const free = [...Array(12).keys()].flatMap((i) => ["QB", "RB", "WR", "TE", "K", "DST"].map((position) => ({ player: player({ id: i, position }), week: 16, points: 9, lastThree: null, snapShare: null })));

  it("under All is nine at each of the three deep positions and three at the others, in the order they came", () => {
    const listed = freeUnder(free, null);
    const count = (position: string) => listed.filter((p) => p.player.position === position).length;
    assert.deepEqual(["QB", "RB", "WR", "TE", "K", "DST"].map(count), [3, 9, 9, 9, 3, 3]);
    assert.deepEqual(listed, free.filter((p) => listed.includes(p)));
  });

  it("under a position is everybody at it", () => {
    assert.equal(freeUnder(free, "K").length, 12);
    assert.deepEqual(freeUnder(free, "LB"), []);
  });

  it("says who was left out because he may be on a team", () => {
    assert.equal(hiddenWords(0, 1, "espn"), null);
    assert.equal(hiddenWords(1, 1, "espn"), "One player isn’t listed, because we can’t be sure they’re free: ESPN has somebody on a roster we couldn’t match.");
    assert.match(hiddenWords(4, 2, "sleeper")!, /^4 players aren’t .* Sleeper has people /);
  });
});

describe("the two colors", () => {
  it("of a place at a position go by how many of them start", () => {
    assert.deepEqual([1, 6, 7, 12, 13, 20, 21].map((rank) => rankTone("QB", rank)), ["great", "great", "good", "good", "fair", "fair", "poor"]);
    assert.equal(rankTone("RB", null), "none");
    assert.equal(rankTone("K", 1), "plain");
    assert.equal(rankTone("DST", 30), "plain");
  });

  it("of a gain are green from one point, as it is printed", () => {
    assert.deepEqual([2, 1.96, 1, 0.94, 0.1, 0].map(gainTone), ["great", "great", "good", "fair", "fair", "none"]);
  });
});

describe("the league My Teams opens on", () => {
  const leagues = [{ id: 3 }, { id: 8 }];
  const stored = new Map<string, string>();
  const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
  const withStorage = <T,>(localStorage: object, run: () => T): T => {
    const before = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", { value: { get localStorage() { return localStorage; } }, configurable: true });
    try {
      return run();
    } finally {
      if (before) Object.defineProperty(globalThis, "window", before);
      else Reflect.deleteProperty(globalThis, "window");
    }
  };

  it("is the last one that was open, and the first when that one is gone", () => {
    assert.equal(leagueToOpen(leagues, 8), 8);
    assert.equal(leagueToOpen(leagues, 9), 3);
    assert.equal(leagueToOpen(leagues, null), 3);
    assert.equal(leagueToOpen([], 8), null);
  });

  it("is remembered, and a browser that keeps nothing opens the first", () => {
    withStorage(storage, () => {
      assert.equal(lastLeague(), null);
      rememberLeague(8);
      assert.equal(lastLeague(), 8);
      stored.set("fk_league", "eight");
      assert.equal(lastLeague(), null);
    });
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    withStorage(blocked, () => {
      rememberLeague(8);
      assert.equal(lastLeague(), null);
    });
  });
});

describe("a view's address", () => {
  it("is the league's own, and the first view has no more than that", () => {
    assert.equal(viewPath(2, null), "/teams/2");
    assert.equal(viewPath(2, "waivers"), "/teams/2/waivers");
  });
});
