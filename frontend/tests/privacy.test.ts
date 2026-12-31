/**
 * What the site says it keeps about people (app/privacy/page.tsx), held to the code that keeps it. A new cookie, a new
 * table with a member in it or a new permission for the extension fails here until the page says so.
 */
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType } from "react";
import { attribute, render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";

const { default: PrivacyPage } = await import("../src/app/privacy/page.tsx");
const { default: DeleteAccountPage } = await import("../src/app/delete-account/page.tsx");
const { default: SourcesPage } = await import("../src/app/sources/page.tsx");
const { default: MorePage } = await import("../src/app/(app)/more/page.tsx");
const { default: SiteLayout } = await import("../src/app/(site)/layout.tsx");
const { AuthForm } = await import("../src/components/AuthForm.tsx");
const { AuthProvider } = await import("../src/lib/auth.tsx");
const { MEMBER_HINT, MEMBER_HINT_MAX_AGE, isMemberRoute, routeFor } = await import("../src/lib/memberHint.ts");

const repo = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, repo), "utf8");
/** A page with nobody signed in. */
function open<P extends object>(page: ComponentType<P>, props: P, at: string) {
  visit(at);
  return render(() => createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AuthProvider, null, createElement(page, props))), {});
}
const page = open(PrivacyPage, {}, "/privacy");
const said = text(page).replace(/ ([,.])/g, "$1");
const says = (...words: string[]) => { for (const one of words) assert.ok(said.includes(one), `the page doesn't say "${one}"`); };
const linksOf = (html: string, to = "/privacy") => tags(html, "a").filter((a) => attribute(a, "href") === to).length;

describe("the privacy page", () => {
  it("opens signed out: no gate round it, and nobody is sent to sign in on the way", () => {
    assert.equal(isMemberRoute("/privacy"), false);
    for (const member of [true, false]) assert.equal(routeFor("/privacy", "", member), null);
    says("Privacy", "What Fantasy Kai keeps about you, why, and how to delete it.");
    assert.doesNotMatch(read("frontend/src/app/privacy/page.tsx"), /RequireAccount|"use client"/);
  });

  it("is one press away on the landing page, sign-up, sign-in, More and the data's sources", () => {
    assert.equal(linksOf(open(SiteLayout, { children: null }, "/")), 1, "landing");
    assert.equal(linksOf(open(AuthForm, { mode: "register" }, "/register")), 1, "sign-up");
    assert.equal(linksOf(open(AuthForm, { mode: "sign-in" }, "/login")), 1, "sign-in");
    assert.equal(linksOf(open(MorePage, {}, "/more")), 1, "More");
    assert.equal(linksOf(open(SourcesPage, {}, "/sources")), 1, "Data sources");
  });

  it("gives one address to write to, for somebody who can’t sign in to delete their account", () => {
    const written = tags(page, "a").map((a) => attribute(a, "href")!).filter((href) => href.startsWith("mailto:"));
    assert.deepEqual([...new Set(written)], ["mailto:fantasykai21@gmail.com"]);
    says("You can delete your account with your password.", "If you can’t sign in, email fantasykai21@gmail.com from the address you signed up with, and a person will do it.");
  });
});

describe("deleting an account", () => {
  const html = open(DeleteAccountPage, {}, "/delete-account");

  it("is on a page of its own, one press from Privacy and from More", () => {
    assert.equal(linksOf(page, "/delete-account"), 1, "Privacy");
    assert.equal(linksOf(open(MorePage, {}, "/more"), "/delete-account"), 1, "More");
  });

  it("opens signed out too, for somebody who can’t sign in and for a member whose account has just gone", () => {
    assert.equal(isMemberRoute("/delete-account"), false);
    for (const member of [true, false]) assert.equal(routeFor("/delete-account", "", member), null);
  });

  it("says what goes before it asks for anything", () => {
    for (const words of ["we can’t undo it", "Your email address and password", "Your leagues, with their teams, rosters and schedules", "Scoring you wrote", "Your sign-ins, on every device", "Nothing changes on Sleeper or ESPN."]) {
      assert.ok(text(html).includes(words), `it doesn't say "${words}"`);
    }
    assert.equal(linksOf(html), 1, "how long the backups last is on Privacy");
    // Not before it knows who is asking.
    assert.deepEqual(tags(html, "input"), []);
  });

  it("is what the server does: the member who is signed in, and the password", () => {
    const controller = read("backend/src/main/java/com/fantasykai/auth/AuthController.java");
    assert.match(controller, /@PostMapping\("\/delete-account"\)\s+@PreAuthorize\("isAuthenticated\(\)"\)/);
    assert.match(read("frontend/src/lib/auth.tsx"), /api<void>\("\/api\/v1\/auth\/delete-account", \{ method: "POST", body: \{ password \} \}\)/);
    says("are deleted right away, and you’re signed out everywhere.", "If we ever restore a backup, accounts deleted since it was made come back.");
  });
});

describe("what it says is kept", () => {
  const migrations = "backend/src/main/resources/db/migration/";
  const sql = readdirSync(new URL(migrations, repo)).filter((name) => name.endsWith(".sql")).map((name) => read(migrations + name).replace(/--.*$/gm, "")).join("\n");
  const tables = [...sql.matchAll(/CREATE TABLE (\w+) \(([^;]*)\);/g)].map(([, name, columns]) => ({ name, columns }));

  it("is every table with a member in it", () => {
    assert.ok(tables.length > 20, "the migrations weren't read");
    assert.deepEqual(tables.filter(({ name, columns }) => name === "users" || /\buser_id\b/.test(columns)).map(({ name }) => name).sort(), [
      "league_byes", "league_connections", "league_matchups", "league_rosters", "league_teams", "leagues", "refresh_tokens", "scoring_profiles", "users",
    ]);
    assert.doesNotMatch(sql, /ALTER TABLE (users|refresh_tokens) ADD|ADD COLUMN\s+user_id/);
    says(
      "we store your email address, the date, and your password", "we store the time of each renewal",
      "its name, scoring, lineup spots, teams, records, rosters and schedule, and which team is yours",
      "your Sleeper account number, and the display name of every manager in the league", "any scoring you write yourself",
    );
  });

  it("goes with the account: each of those tables is emptied of a member who is deleted", () => {
    for (const { name, columns } of tables.filter(({ name, columns }) => name !== "users" && /\buser_id\b/.test(columns))) {
      const owner = [...columns.matchAll(/REFERENCES (?:users|leagues|league_teams) \([^)]*\)(?:\s+ON DELETE \w+)?/g)].map(([reference]) => reference);
      assert.ok(owner.length > 0, `${name} belongs to nobody`);
      for (const reference of owner) assert.match(reference, /ON DELETE CASCADE$/, name);
    }
    says("Your email address, password, leagues, scoring and sign-in times are deleted right away");
  });

  it("has how long a sign-in time is kept: 30 days until it runs out, and a day until the clean-up", () => {
    const settings = read("backend/src/main/resources/application.yml");
    assert.match(settings, /refresh-token-ttl: 30d/);
    assert.match(settings, /token-cleanup-cron: "\d+ \d+ \d+ \* \* \*"/);
    says("Each one is deleted within 31 days.");
  });

  it("is all that a browser keeps: these cookies, for this long, and these five things", () => {
    const src = new URL("../src/", import.meta.url);
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name));
    const holding = (pattern: RegExp) => files.filter((name) => pattern.test(readFileSync(new URL(name, src), "utf8"))).sort();
    assert.deepEqual(holding(/localStorage\.setItem/), ["lib/lastLeague.ts", "lib/useTheme.ts", "lib/weekProfile.ts"]);
    assert.deepEqual(holding(/sessionStorage\.setItem/), ["lib/boardReturn.ts", "lib/boardSequence.ts"]);
    assert.deepEqual(holding(/document\.cookie = /), ["lib/auth.tsx"]);
    assert.deepEqual(holding(/indexedDB|cookieStore|caches\.open|sendBeacon/), []);
    assert.equal(MEMBER_HINT, "fk_member");
    assert.equal(MEMBER_HINT_MAX_AGE, 30 * 86_400);
    says("There are two cookies.", "Both last 30 days from your last visit", "your theme, the league and scoring you had open last and, until you close the tab, your place in a list");
  });

  it("has what the extension may read, and what it never does", () => {
    const { permissions, host_permissions } = JSON.parse(read("extension/manifest.json"));
    assert.deepEqual([permissions, host_permissions], [["scripting"], ["https://fantasy.espn.com/*", "https://lm-api-reads.fantasy.espn.com/*"]]);
    says(
      "It works only when you press a button on Fantasy Kai.", "the real names of the people in them, which it takes out in your browser",
      "It never reads your password, your cookies or any other site, and it stores nothing itself.",
      // Google asks for this sentence on the extension's own site.
      "follows the Chrome Web Store User Data Policy, including the Limited Use requirements",
    );
  });
});
