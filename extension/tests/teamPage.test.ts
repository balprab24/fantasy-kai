/** Which leagues ESPN's own page links to, and the tab it is read in. */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { browser, start } from "./browser.ts";

const { TEAM_PAGE, leaguesIn, leaguesOnTeamPage } = await import("../src/teamPage.ts");
const TEAM = "https://fantasy.espn.com/football/team";
const waits: number[] = [];
const find = () => leaguesOnTeamPage(2026, async (ms) => void waits.push(ms));

describe("the leagues in the links", () => {
  it("are each there once, with their season, and the member's team where every link is to the same one", () => {
    assert.deepEqual(
      leaguesIn([TEAM, `${TEAM}?leagueId=11&teamId=4&seasonId=2025`, `${TEAM}?leagueId=11&teamId=4&seasonId=2025`, `${TEAM}?leagueId=12&teamId=1`, `${TEAM}?leagueId=12&teamId=2`, `https://fantasy.espn.com/football/league?leagueId=13`], 2026),
      [{ id: "11", season: 2025, mine: "4" }, { id: "12", season: 2026, mine: null }, { id: "13", season: 2026, mine: null }],
    );
  });

  it("have the member's team when ESPN went to it by itself, whoever else is linked to", () => {
    assert.deepEqual(leaguesIn([`${TEAM}?leagueId=12&teamId=9&seasonId=2026`, `${TEAM}?leagueId=12&teamId=2`], 2026), [{ id: "12", season: 2026, mine: "9" }]);
  });

  it("are football ones, on ESPN, with a number and a season a league can have", () => {
    assert.deepEqual(
      leaguesIn([
        TEAM, "https://fantasy.espn.com/baseball/team?leagueId=5", "https://evil.example/football/team?leagueId=5", "https://fantasy.espn.com.evil.example/football/team?leagueId=5",
        "http://fantasy.espn.com/football/team?leagueId=5", `${TEAM}?leagueId=5x`, `${TEAM}?leagueId=99999999999`, `${TEAM}?leagueId=5&seasonId=2015`, "javascript:void 5", "nothing",
      ], 2026),
      [],
    );
    assert.deepEqual(leaguesIn([], 2026), []);
  });
});

describe("the tab", () => {
  const linked = [TEAM, `${TEAM}?leagueId=11&teamId=4&seasonId=2026`];

  it("opens behind the member's own, is looked at until a league is there and once more, and closes", async () => {
    start({ looks: [null, [TEAM], linked, [...linked, `${TEAM}?leagueId=12&teamId=1&seasonId=2026`]] });
    assert.deepEqual((await find()).map(({ id }) => id), ["11", "12"]);
    assert.deepEqual(browser.opened, [{ url: TEAM_PAGE, active: false }]);
    assert.equal(browser.closed, 1);
  });

  it("closes when there is nothing to find, after 15 seconds", async () => {
    start({ looks: [[TEAM]] });
    waits.length = 0;
    assert.deepEqual(await find(), []);
    assert.equal(waits.reduce((all, ms) => all + ms, 0), 15_000);
    assert.equal(browser.closed, 1);
  });

  it("is left alone once the member is in it, to sign in", async () => {
    start({ looks: [[TEAM]], tab: "in front" });
    await find();
    assert.equal(browser.closed, 0);
  });

  it("is waited for no longer once the member has closed it", async () => {
    start({ looks: [[TEAM]], tab: "closed" });
    waits.length = 0;
    assert.deepEqual(await find(), []);
    assert.deepEqual([waits.length, browser.closed], [1, 0]);
  });
});
