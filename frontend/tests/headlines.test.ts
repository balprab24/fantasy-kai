/**
 * What each page's headline says (lib/headlines.ts), and the words it is built from
 * (lib/positions.ts, lib/teams.ts). "The headline is the answer. Never the name of the page"
 * (DESIGN.md): every state a page can be in has a sentence of its own here.
 */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { ordinal, positionHue, positionName, positionPlural } from "../src/lib/positions.ts";
import { matchup, teamNickname } from "../src/lib/teams.ts";
import "./support/components.ts";

const { boardHeadline, boardLead, changesHeadline, leaguesHeadline, scoringHeadline, teamHeadline, weekHeadline } = await import(
  "../src/lib/headlines.ts"
);

describe("the season board's headline", () => {
  const board = { leader: "Jahmyr Gibbs", season: 2026, current: 2026, position: null, scope: "season" as const };

  it("says who leads, and at what", () => {
    assert.equal(boardHeadline(board), "Jahmyr Gibbs leads.");
    assert.equal(boardHeadline({ ...board, position: "WR" }), "Jahmyr Gibbs leads the wide receivers.");
    assert.equal(boardHeadline({ ...board, scope: "per_game" }), "Jahmyr Gibbs leads per game.");
    assert.equal(boardHeadline({ ...board, scope: "last4" }), "Jahmyr Gibbs leads the last four weeks.");
  });

  it("puts a season that is over in the past tense, and names it", () => {
    assert.equal(boardHeadline({ ...board, season: 2024 }), "Jahmyr Gibbs led 2024.");
    assert.equal(boardHeadline({ ...board, season: 2024, position: "TE" }), "Jahmyr Gibbs led the tight ends in 2024.");
  });

  it("does not crown anyone on a board with no games", () => {
    assert.equal(boardHeadline({ ...board, leader: null }), "No 2026 games yet.");
  });
});

describe("the line under it", () => {
  const board = {
    top: { points: 312.44, pointsPerGame: 24.03, gamesPlayed: 13 },
    scope: "season" as const,
    ruleset: "Half PPR",
    season: 2026,
    through: 15,
    total: 541,
  };

  it("gives the leader's number, then what the board is made of", () => {
    assert.equal(boardLead(board), "312.4 points in 13 games. Half PPR, 2026 through Week 15, 541 players.");
    assert.equal(
      boardLead({ ...board, scope: "per_game" }),
      "24.0 points a game over 13 games. Half PPR, 2026 through Week 15, 541 players.",
    );
  });

  it("leaves out what is not known instead of printing a gap", () => {
    assert.equal(boardLead({ ...board, ruleset: null, through: null, total: 1 }), "312.4 points in 13 games. 2026, 1 player.");
  });
});

describe("the week's headline", () => {
  const board = { state: "READY" as const, week: 16, rowsWeek: 16, leader: "Jahmyr Gibbs", position: null };

  it("says who should score the most -- should, because it is a projection", () => {
    assert.equal(weekHeadline(board), "Jahmyr Gibbs should top Week 16.");
    assert.equal(weekHeadline({ ...board, position: "RB" }), "Jahmyr Gibbs should top the running backs.");
    assert.equal(weekHeadline({ ...board, rowsWeek: null }), "Jahmyr Gibbs should score the most.");
  });

  it("names the week the rows are for, not the week it is, when the board is stale", () => {
    assert.equal(weekHeadline({ ...board, state: "STALE", rowsWeek: 15 }), "Jahmyr Gibbs should top Week 15.");
  });

  it("says plainly when there is nothing to show, and which kind of nothing", () => {
    assert.equal(weekHeadline({ ...board, state: "UNAVAILABLE", leader: null }), "Week 16 isn't out yet.");
    assert.equal(weekHeadline({ ...board, state: "UNAVAILABLE", leader: null, week: null }), "Projections aren't out yet.");
    assert.equal(weekHeadline({ ...board, leader: null, position: "TE" }), "Nobody to project here.");
    assert.equal(weekHeadline({ ...board, state: "NO_UPCOMING_WEEK", leader: null }), "No games left to project.");
  });
});

describe("the league pages' headlines", () => {
  it("say whether the leagues came in", () => {
    assert.equal(leaguesHeadline("loading", 0), "Getting your leagues.");
    assert.equal(leaguesHeadline("failed", 0), "Your leagues didn’t load.");
    assert.equal(leaguesHeadline("coming", 0), "League import is on its way.");
    assert.equal(leaguesHeadline("ready", 0), "Bring in your league.");
    assert.equal(leaguesHeadline("ready", 1), "Your league is in.");
    assert.equal(leaguesHeadline("ready", 3), "Your 3 leagues are in.");
  });

  it("say where the member's team stands", () => {
    const team = { name: "Night Shift", place: 3, wins: 8, losses: 4, ties: 0 };
    assert.equal(teamHeadline(team, 12), "You’re 3rd of 12 at 8–4.");
    assert.equal(teamHeadline({ ...team, ties: 1 }, 12), "You’re 3rd of 12 at 8–4–1.");
    // Before a game is played the standings are alphabetical, so a place in them means nothing.
    assert.equal(teamHeadline({ ...team, wins: 0, losses: 0 }, 12), "Night Shift hasn’t played yet.");
    assert.equal(teamHeadline(null, 12), "Which team is yours?");
  });

  it("say what there is of the member's own to score with", () => {
    assert.equal(scoringHeadline("loading", 0), "Getting your rulesets.");
    assert.equal(scoringHeadline("failed", 0), "Your rulesets didn’t load.");
    assert.equal(scoringHeadline("ready", 0), "Score it like your league does.");
    assert.equal(scoringHeadline("ready", 1), "Your ruleset is ready.");
    assert.equal(scoringHeadline("ready", 2), "Your 2 rulesets are ready.");
  });
});

describe("a position", () => {
  it("has a name, a plural and a colour of its own", () => {
    assert.equal(positionName("TE"), "tight end");
    assert.equal(positionPlural("QB"), "quarterbacks");
    assert.equal(new Set(["QB", "RB", "WR", "TE"].map(positionHue)).size, 4);
  });

  it("the product does not rank still has a name, and is drawn in plain light", () => {
    assert.equal(positionName("K"), "kicker");
    assert.equal(positionName("UNK"), "UNK");
    assert.equal(positionName("constructor"), "constructor");
    assert.equal(positionPlural("K"), "players");
    assert.equal(positionPlural(null), "players");
    assert.equal(positionHue("K"), "var(--color-soft)");
    // A name every object has must not be mistaken for a position.
    assert.equal(positionHue("constructor"), "var(--color-soft)");
  });
});

it("a place in words gets the teens right", () => {
  const said = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(ordinal);
  assert.deepEqual(said, ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th", "112th"]);
});

describe("a team", () => {
  it("is what people call it, for all 32 -- and the Rams under either abbreviation", () => {
    // nflverse's 32, as the loaded database has them (measured 2026-12-24).
    const teams = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS";
    const names = teams.split(" ").map(teamNickname);
    assert.equal(new Set(names).size, 32);
    for (const name of names) assert.doesNotMatch(name, /^[A-Z]{2,3}$/, "an abbreviation came back");
    assert.equal(teamNickname("LAR"), teamNickname("LA"));
  });

  it("that nobody listed keeps its abbreviation, rather than a guess", () => {
    assert.equal(teamNickname("XYZ"), "XYZ");
    assert.equal(teamNickname("toString"), "toString");
  });

  it("reads the venue off home, and never guesses when it is unknown", () => {
    assert.equal(matchup("NO", true), "vs Saints");
    assert.equal(matchup("BUF", false), "at Bills");
    assert.equal(matchup("NYJ", null), "Jets");
    assert.equal(matchup(null, true), "–");
  });
});

describe("Rankings' headline", () => {
  const board = { state: "READY" as const, week: 16, rowsWeek: 16, counted: true };

  it("says the week changed things only when the week is in the points", () => {
    assert.equal(changesHeadline(board), "What this week changes.");
    assert.equal(changesHeadline({ ...board, counted: false }), "What they usually score.");
  });

  it("names an older week's rows as that week's", () => {
    assert.equal(changesHeadline({ ...board, state: "STALE", rowsWeek: 15 }), "What Week 15 changed.");
  });

  it("says when there is nothing to show, as /week does", () => {
    assert.equal(changesHeadline({ ...board, state: "UNAVAILABLE", rowsWeek: null, counted: false }), "Week 16 isn't out yet.");
    assert.equal(changesHeadline({ ...board, state: "NO_UPCOMING_WEEK", counted: false }), "No games left to project.");
  });
});
