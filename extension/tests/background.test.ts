/** A question from our page and its answer, with a made-up ESPN in between. */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { FindAnswer, FoundLeague, ReadAnswer } from "../../frontend/src/lib/espnMessages.ts";
import { PEOPLE, browser, leaguePage, page, start } from "./browser.ts";

await import("../src/background.ts");
const { readEspnFile } = await import("../../frontend/src/lib/espn.ts");

const OURS: MessageSender = { origin: "https://www.fantasykai.com", frameId: 0, documentLifecycle: "active", tab: { id: 1, active: true } };
const ask = <A>(message: unknown, sender = OURS) =>
  // Chrome carries it as JSON.
  new Promise<A>((answered) => void browser.heard!(message, sender, (said) => answered(JSON.parse(JSON.stringify(said)) as A)));
const LINKS = ["https://fantasy.espn.com/football/team", ...["11&teamId=1", "12&teamId=2"].map((of) => `https://fantasy.espn.com/football/team?seasonId=2026&leagueId=${of}`)];

/** Nothing of ESPN's that says who somebody is. */
function namesNobody(said: unknown) {
  const words = JSON.stringify(said);
  assert.ok(PEOPLE.length > 4);
  for (const name of PEOPLE.filter((one) => one.length > 3)) assert.ok(!words.includes(name), name);
  for (const field of ["members", "owners", "primaryOwner", "firstName", "displayName", "logo", "playerPoolEntry"]) assert.ok(!words.includes(`"${field}"`), field);
}

describe("finding a member's leagues", () => {
  it("has each by name, with its teams, theirs, and nobody's own name", async () => {
    start({ looks: [LINKS], league: leaguePage });
    const said = await ask<FindAnswer>({ ask: "find", season: 2026 });
    assert.ok(said.ok);
    assert.deepEqual(said.leagues.map(({ id, season, mine }) => [id, season, mine]), [["11", 2026, "1"], ["12", 2026, "2"]]);
    const kept = readEspnFile(leaguePage("11", ["mSettings", "mTeam"])).league as { settings: { name: string }; teams: { id: number; name: string }[] };
    assert.equal(said.leagues[0].name, kept.settings.name);
    assert.deepEqual(said.leagues[0].teams.map(({ id, name }) => [id, name]), kept.teams.map(({ id, name }) => [String(id), name]));
    namesNobody(said);
  });

  it("asks for the names alone, as the member, and never twice", async () => {
    start({ looks: [LINKS], league: leaguePage });
    await ask({ ask: "find", season: 2026 });
    assert.deepEqual(browser.asked.map(({ url }) => `${url.origin}${url.pathname}${url.search}`), ["11", "12"].map((id) =>
      `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/${id}?view=mSettings&view=mTeam`));
    for (const { init } of browser.asked) assert.deepEqual([init.credentials, init.method, init.headers, init.body], ["include", undefined, undefined, undefined]);
  });

  it("reads all of a league whose members ESPN left out, since a name could be in it", async () => {
    const teams = page.teams as { id: number; name: string }[];
    start({
      looks: [LINKS.slice(0, 2)],
      league: (id, views) => leaguePage(id, views, (said) => {
        if (!views.includes("mRoster")) delete said.members;
        (said.teams as typeof teams)[0].name = `Team ${PEOPLE[1]}`;
      }),
    });
    const said = await ask<FindAnswer>({ ask: "find", season: 2026 });
    assert.ok(said.ok);
    assert.equal(browser.asked.length, 2);
    assert.equal(said.leagues[0].teams[0].name, `Team ${teams[0].id}`);
    assert.ok(said.leagues[0].renamed.includes(`Team ${teams[0].id}`));
    namesNobody(said);
  });

  it("doesn't take ESPN's link for a team that isn't in the league", async () => {
    start({ looks: [[LINKS[0], LINKS[1].replace("teamId=1", "teamId=77")]], league: leaguePage });
    const said = await ask<{ leagues: FoundLeague[] }>({ ask: "find", season: 2026 });
    assert.equal(said.leagues[0].mine, null);
  });

  it("leaves out one that ESPN doesn't show, and says why when that is all of them", async () => {
    start({ looks: [LINKS], league: (id, views) => (id === "11" ? 401 : leaguePage(id, views)) });
    assert.deepEqual((await ask<{ leagues: FoundLeague[] }>({ ask: "find", season: 2026 })).leagues.map(({ id }) => id), ["12"]);
    start({ looks: [LINKS], league: () => 401 });
    assert.deepEqual(await ask({ ask: "find", season: 2026 }), { ok: false, why: "NOT_SHOWN" });
    start({ looks: [LINKS], tab: "closed" });
    assert.deepEqual(await ask({ ask: "find", season: 2026 }), { ok: false, why: "NONE_FOUND" });
  });
});

describe("reading the ones they picked", () => {
  it("answers with what we use of each, exactly what a saved file would have given, and nothing about anybody", async () => {
    start({ league: leaguePage });
    const said = await ask<ReadAnswer>({ ask: "read", leagues: [{ id: "11", season: 2026 }, { id: "12", season: 2026 }] });
    assert.ok(said.ok);
    const everything = ["mSettings", "mTeam", "mRoster", "mMatchup", "mStatus"];
    assert.deepEqual(said.leagues, ["11", "12"].map((id) => ({ id, season: 2026, league: JSON.parse(JSON.stringify(readEspnFile(leaguePage(id, everything)).league)) })));
    assert.deepEqual(browser.asked[0].url.searchParams.getAll("view"), everything);
    assert.equal(browser.opened.length, 0, "no tab");
    namesNobody(said);
  });

  it("says for each why it has none", async () => {
    const answers: Record<string, number | string> = {
      "1": 401, "2": 403, "3": 404, "4": 500, "5": "<html>", "6": "{}",
      "7": leaguePage("70", ["mSettings", "mTeam"]), // another league
      "8": leaguePage("8", ["mSettings", "mTeam"], (said) => void (said.seasonId = 2025)),
      "9": leaguePage("9", ["mSettings", "mTeam"], (said) => void delete said.members),
      "10": leaguePage("10", ["mSettings", "mTeam", "mRoster", "mMatchup"]),
    };
    start({ league: (id) => answers[id] });
    const said = await ask<ReadAnswer>({ ask: "read", leagues: Object.keys(answers).map((id) => ({ id, season: 2026 })) });
    assert.ok(said.ok);
    assert.deepEqual(Object.fromEntries(said.leagues.map((one) => [one.id, "why" in one ? one.why : "read"])), {
      "1": "NOT_SHOWN", "2": "NOT_SHOWN", "3": "GONE", "4": "DOWN", "5": "UNREADABLE", "6": "UNREADABLE", "7": "UNREADABLE", "8": "UNREADABLE", "9": "UNREADABLE", "10": "read",
    });
  });
});

describe("the listener", () => {
  it("does nothing until it is asked", () => {
    start();
    assert.deepEqual([browser.opened.length, browser.asked.length], [0, 0]);
  });

  it("turns down anybody else and anything else, and goes nowhere near ESPN for them", async () => {
    start({ looks: [LINKS], league: leaguePage });
    for (const [message, sender] of [
      [{ ask: "find", season: 2026 }, { ...OURS, origin: "https://evil.example" }], [{ ask: "find", season: 2026 }, { ...OURS, tab: { id: 1, active: false } }],
      [{ ask: "read", leagues: [{ id: "11", season: 2026 }] }, { ...OURS, frameId: 2 }], [{ ask: "nothing" }, OURS],
    ] as const) assert.deepEqual(await ask(message, sender), { ok: false, why: "NOT_ALLOWED" });
    assert.deepEqual([browser.opened.length, browser.asked.length], [0, 0]);
  });

  it("takes one question at a time, and the next one after", async () => {
    start({ league: leaguePage });
    const question = { ask: "read", leagues: [{ id: "11", season: 2026 }] };
    const [first, second] = await Promise.all([ask<ReadAnswer>(question), ask(question)]);
    assert.equal(first.ok, true);
    assert.deepEqual(second, { ok: false, why: "BUSY" });
    assert.equal((await ask<ReadAnswer>(question)).ok, true);
  });

  it("answers when something breaks, and still takes the next question", async () => {
    start({ league: () => { throw new TypeError("offline"); } });
    const question = { ask: "read", leagues: [{ id: "11", season: 2026 }] };
    assert.deepEqual(await ask(question), { ok: true, leagues: [{ id: "11", season: 2026, why: "DOWN" }] });
    start({ looks: [LINKS], opened: Object.freeze([]) as never });
    assert.deepEqual(await ask({ ask: "find", season: 2026 }), { ok: false, why: "STOPPED" });
    start({ league: leaguePage });
    assert.equal((await ask<ReadAnswer>(question)).ok, true);
  });
});
