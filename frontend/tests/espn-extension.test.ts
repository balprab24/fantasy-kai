/**
 * The page's side of the ESPN extension (`extension/` is the other): when it is offered, what is asked, and that nothing
 * but what we use goes on to our server. The league is made up, and so is everybody in it.
 */
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement } from "react";
import { attribute, render, tags, text } from "./support/components.ts";
import type { FoundLeague } from "../src/lib/espnMessages.ts";
import { readEspnFile } from "../src/lib/espn.ts";

const ID = "abcdefghijklmnopabcdefghijklmnop";
process.env.NEXT_PUBLIC_ESPN_EXTENSION_ID = ID;
const { EXTENSION_PAGE, ExtensionError, extensionId, findLeagues, notInstalled, readLeague, readLeagues, takesExtension } = await import("../src/lib/espnExtension.ts");
const { GetExtension, PickLeagues } = await import("../src/components/leagues/EspnExtension.tsx");
const { ConnectEspn } = await import("../src/components/leagues/ConnectEspn.tsx");
const { updateWords } = await import("../src/components/leagues/LeagueShell.tsx");
const { leagueError } = await import("../src/components/leagues/leagueError.ts");
const { AuthProvider } = await import("../src/lib/auth.tsx");

const whole = readFileSync(new URL("../../backend/src/test/resources/espn/league.json", import.meta.url), "utf8");
const page = JSON.parse(whole);
const LEAGUE = { id: String(page.id), season: page.seasonId as number };
const trimmed = JSON.parse(JSON.stringify(readEspnFile(whole).league));

/** An extension that answers so, or a browser that says so. */
const sent: { extension: string; message: unknown }[] = [];
function answers(answer: unknown, lastError?: string) {
  sent.length = 0;
  const runtime = {
    lastError: undefined as { message: string } | undefined,
    sendMessage(extension: string, message: unknown, answered: (answer: unknown) => void) {
      sent.push({ extension, message });
      runtime.lastError = lastError === undefined ? undefined : { message: lastError };
      setImmediate(() => answered(answer));
    },
  };
  Object.assign(globalThis, { chrome: { runtime } });
}
afterEach(() => void delete (globalThis as { chrome?: unknown }).chrome);
const why = (asked: Promise<unknown>) => asked.then(() => "answered", (error) => (error instanceof ExtensionError ? error.why : String(error)));

describe("the setting", () => {
  it("is off when it is empty, and refuses what isn't an extension's id", () => {
    assert.equal(extensionId(undefined), null);
    assert.equal(extensionId(""), null);
    assert.equal(extensionId(ID), ID);
    for (const wrong of ["true", ID.slice(1), `${ID}a`, ID.toUpperCase(), `${ID.slice(1)}z`]) assert.throws(() => extensionId(wrong), /isn't an extension's id/, wrong);
  });

  it("is checked by the build", () => {
    assert.match(readFileSync(new URL("../next.config.ts", import.meta.url), "utf8"), /^extensionId\(process\.env\.NEXT_PUBLIC_ESPN_EXTENSION_ID\);$/m);
  });

  it("is the only thing that shows it: nothing names the extension without asking `useEspnExtension`", () => {
    const src = new URL("../src/", import.meta.url);
    const users = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx$/.test(f) && /<(EspnExtension|GetExtension)\b/.test(readFileSync(new URL(f, src), "utf8")));
    assert.deepEqual(users.sort(), ["components/leagues/ConnectEspn.tsx", "components/leagues/EspnExtension.tsx", "components/leagues/LeagueShell.tsx"]);
    for (const file of ["ConnectEspn.tsx", "LeagueShell.tsx"]) assert.match(readFileSync(new URL(`components/leagues/${file}`, src), "utf8"), /const extension = useEspnExtension\(\);/);
  });

  it("is for Chrome, Edge and their like on a computer", () => {
    const of = (mobile: boolean, ...brands: string[]) => ({ userAgentData: { mobile, brands: brands.map((brand) => ({ brand })) } });
    assert.equal(takesExtension(of(false, "Google Chrome", "Not/A)Brand", "Chromium")), true);
    assert.equal(takesExtension(of(false, "Microsoft Edge", "Chromium")), true);
    assert.equal(takesExtension(of(true, "Google Chrome", "Chromium")), false);
    assert.equal(takesExtension({}), false); // Safari and Firefox
  });
});

describe("asking the extension", () => {
  it("sends the one with that id a question with nothing else in it", async () => {
    answers({ ok: true, leagues: [] });
    await findLeagues(2026);
    await readLeagues([{ ...LEAGUE, name: "Not needed" } as never]);
    assert.deepEqual(sent, [{ extension: ID, message: { ask: "find", season: 2026 } }, { extension: ID, message: { ask: "read", leagues: [LEAGUE] } }]);
  });

  it("knows when it isn't there: no extension at all, or none with that id", async () => {
    assert.equal(await why(findLeagues(2026)), "NOT_INSTALLED");
    Object.assign(globalThis, { chrome: {} });
    assert.equal(await why(findLeagues(2026)), "NOT_INSTALLED");
    answers(undefined, "Could not establish connection. Receiving end does not exist.");
    const missing = await findLeagues(2026).catch((error) => error);
    assert.equal(notInstalled(missing), true);
    answers(undefined, "The message port closed before a response was received.");
    assert.equal(await why(findLeagues(2026)), "STOPPED");
  });

  it("says why it has nothing, in words, and doesn't believe an answer it can't read", async () => {
    answers({ ok: false, why: "NONE_FOUND" });
    const error = await findLeagues(2026).catch((e) => e);
    assert.match(leagueError(error, "espn"), /^We didn’t find a football league on your ESPN page\. Sign in to ESPN/);
    for (const odd of [undefined, null, "yes", {}, { ok: true }, { ok: true, leagues: "5" }, { ok: false }, { ok: false, why: "constructor" }]) {
      answers(odd);
      assert.equal(await why(findLeagues(2026)), "STOPPED", JSON.stringify(odd));
    }
  });
});

describe("a league from the extension", () => {
  it("is what a saved file gives, once more cut down here", async () => {
    answers({ ok: true, leagues: [{ ...LEAGUE, league: trimmed }] });
    assert.deepEqual(JSON.parse(JSON.stringify((await readLeague(LEAGUE)).league)), trimmed);
    // Whatever the extension says, only what we use goes on.
    answers({ ok: true, leagues: [{ ...LEAGUE, league: page }] });
    assert.deepEqual(JSON.parse(JSON.stringify((await readLeague(LEAGUE)).league)), trimmed);
  });

  it("is the one that was asked for, or an error in its place", async () => {
    const other = { id: "5", season: LEAGUE.season };
    answers({ ok: true, leagues: [{ ...other, why: "GONE" }, { ...LEAGUE, league: trimmed }] });
    const [first, second] = await readLeagues([LEAGUE, other]);
    assert.ok(!(first instanceof ExtensionError));
    assert.equal((second as InstanceType<typeof ExtensionError>).why, "GONE");
    const reasons: [unknown, string][] = [
      [[], "STOPPED"], [[{ ...LEAGUE, why: "NOT_SHOWN" }], "NOT_SHOWN"], [[{ ...LEAGUE, why: "toString" }], "STOPPED"], [[{ ...LEAGUE, league: {} }], "UNREADABLE"],
      [[{ ...LEAGUE, league: { ...trimmed, id: 5 } }], "UNREADABLE"], [[{ ...LEAGUE, league: { ...trimmed, seasonId: 2019 } }], "UNREADABLE"],
    ];
    for (const [leagues, reason] of reasons) {
      answers({ ok: true, leagues });
      assert.equal(await why(readLeague(LEAGUE)), reason, JSON.stringify(leagues).slice(0, 80));
    }
  });
});

describe("on My Teams", () => {
  const league = (over: Partial<FoundLeague> = {}): FoundLeague => ({
    id: "11", season: 2026, name: "Porch Light League", mine: "2", renamed: [],
    teams: [{ id: "1", name: "Paper Tigers", wins: 9, losses: 5, ties: 0 }, { id: "2", name: "Salt Flats", wins: 8, losses: 6, ties: 0 }], ...over,
  });
  const draw = (what: ReactElement, own: object[] = []) => {
    const client = new QueryClient();
    client.setQueryData(["leagues"], own);
    const html = render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, what)), {});
    client.clear();
    return html;
  };
  const ticked = (html: string) => tags(html, "input").map((input) => / checked=/.test(input));

  it("says what the extension is and can't do, where to get it, and what to press after", () => {
    const html = draw(createElement(GetExtension, { press: "Update" }));
    assert.match(text(html), /for Chrome and Edge .*only when you press a button here\. It can’t see your password or your cookies.*real names.* come back here and press Update again\.$/);
    // Google wants what is sent said before anybody installs it.
    assert.match(text(html), /It sends us only the leagues you pick: name, scoring, lineup spots, teams, records, rosters and schedule\./);
    const links = tags(html, "a").map((link) => [attribute(link, "href"), attribute(link, "rel")]);
    assert.deepEqual(links, [["/privacy", null], [EXTENSION_PAGE, "noopener noreferrer"]]);
    assert.equal(EXTENSION_PAGE, `https://chromewebstore.google.com/detail/${ID}`);
  });

  it("lists the leagues by name, none of them ticked, unless there is only one", () => {
    const html = draw(createElement(PickLeagues, { found: [league(), league({ id: "12", name: "Corner Office Cup" })] }));
    assert.deepEqual(ticked(html), [false, false]);
    assert.match(text(html), /Porch Light League 2 teams, 2026 .*Corner Office Cup 2 teams, 2026/);
    assert.equal(tags(html, "select").length, 0);
    assert.deepEqual(ticked(draw(createElement(PickLeagues, { found: [league()] }))), [true]);
  });

  it("has their team picked when we know it, and asks when we don't", () => {
    const chosen = (mine: string | null) => /<option value="(\d*)" selected/.exec(draw(createElement(PickLeagues, { found: [league({ mine })] })))?.[1];
    assert.equal(chosen("2"), "2");
    assert.equal(chosen(null), "");
  });

  it("asks nothing about a league they have, and says that it is brought up to date", () => {
    const own = { id: 4, platform: "espn", externalLeagueId: "11", season: 2026 };
    const html = draw(createElement(PickLeagues, { found: [league()] }), [own]);
    assert.match(text(html), /You have it already, so this brings it up to date\./);
    assert.equal(tags(html, "select").length, 0);
    for (const other of [{ ...own, season: 2025 }, { ...own, platform: "sleeper" }]) assert.equal(tags(draw(createElement(PickLeagues, { found: [league()] }), [other]), "select").length, 1);
  });

  it("says which names stand in for one with somebody's real name in it", () => {
    const say = (...renamed: string[]) => text(draw(createElement(PickLeagues, { found: [league({ renamed })] })));
    assert.match(say("Team 4"), /One name had somebody’s real name in it, so it’s written as Team 4\./);
    assert.match(say("Team 4", "Team 7", "ESPN league 11"), /3 names had somebody’s real name in them, so they’re written as Team 4, Team 7 and ESPN league 11\./);
    assert.doesNotMatch(say(), /real name/);
  });

  it("is not in the page until the browser is known to take it: the link and the file are as they were", () => {
    const html = draw(createElement(ConnectEspn, { coming: false }));
    assert.doesNotMatch(text(html), /Connect ESPN|extension/i);
    assert.match(text(html), /^Paste the link to your league\. If it’s private, we’ll show you how to bring it in with a file\./);
  });
});

describe("the button that brings a league up to date", () => {
  it("is one press with the extension, a file without it, and a sync for a league that anybody can see", () => {
    const say = (fromFile: boolean, extension: boolean) => [false, true].map((updating) => updateWords({ fromFile, extension, updating }));
    assert.deepEqual(say(true, false), ["Upload a new file", "Upload a new file"]);
    assert.deepEqual(say(true, true), ["Update", "Updating…"]);
    assert.deepEqual(say(false, true), ["Sync now", "Syncing…"]);
    assert.deepEqual(say(false, false), ["Sync now", "Syncing…"]);
  });
});
