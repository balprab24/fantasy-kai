/** A league's roster, rendered: who is in which slot, and how good a week from him is. */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { attribute, render, tags, text } from "./support/components.ts";
import type { PointBands } from "../src/lib/bands.ts";
import type { LeagueTeam, RosterSpot, TeamNeedsView } from "../src/lib/types.ts";

const { Roster } = await import("../src/components/leagues/Roster.tsx");
const { BOX_TONE } = await import("../src/components/ui/StatBox.tsx");

const spot = (slot: string, name: string | null, position: string | null, team: string | null, over: Partial<RosterSpot> = {}): RosterSpot => ({
  externalPlayerId: name ?? "4241478", slot, kind: name === null ? "UNMATCHED" : "PLAYER", playerId: name === null ? null : 7, name, position, team, espnId: null, ...over,
});
const ROSTER = [
  spot("BENCH", null, null, null),
  spot("DST", "HOU D/ST", "DST", "HOU", { kind: "TEAM_DEFENSE", playerId: null }),
  spot("K", "Kai Fixture", "K", "CIN"),
  spot("QB", "Quinn Fixture", "QB", "DAL"),
  spot("RB", "Ravi Fixture", "RB", "DET"),
  spot("TE", "Tess Fixture", "TE", "SEA"),
  spot("BENCH", "Wes Fixture", "WR", null),
  spot("IR", "Ivo Fixture", "RB", "NYJ"),
];
const POINTS: Record<string, number | null> = { "HOU D/ST": 24, "Kai Fixture": 3, "Quinn Fixture": 22.2, "Ravi Fixture": 7.96, "Tess Fixture": 14, "Wes Fixture": 7.9, "Ivo Fixture": 0 };
const NEEDS = { players: Object.entries(POINTS).map(([externalPlayerId, perWeek]) => ({ externalPlayerId, perWeek })) } as unknown as TeamNeedsView;

const roster = ({ platform = "espn", needs = NEEDS, bands = [20, 14, 8] }: { platform?: string; needs?: TeamNeedsView | null; bands?: PointBands | null } = {}) =>
  render(Roster, { team: { roster: ROSTER } as unknown as LeagueTeam, platform, season: 2026, profileId: 9, needs, bands });
const rows = (html: string) => html.split("<li").slice(1);
const row = (html: string, name: string) => rows(html).find((r) => text(`<li${r}`).includes(name))!;
const tone = (html: string, name: string) => {
  const box = tags(row(html, name), "span").find((t) => attribute(t, "class")?.includes("h-[46px]"))!;
  return Object.entries(BOX_TONE).find(([, look]) => attribute(box, "class")!.includes(look))?.[0];
};

describe("a league's roster", () => {
  it("is in lineup order, each with his slot, his position and his team", () => {
    const said = rows(roster()).map((r) => text(`<li${r.split("</li>")[0]}`));
    assert.deepEqual(said, [
      "QB DAL Quinn Fixture QB Cowboys 22.2 expected points a week",
      "RB DET Ravi Fixture RB Lions 8.0 expected points a week",
      "TE SEA Tess Fixture TE Seahawks 14.0 expected points a week",
      "K CIN Kai Fixture K Bengals 3.0 expected points a week",
      "D/ST HOU HOU D/ST D/ST Texans 24.0 expected points a week",
      "Bench – Not matched (ESPN player 4241478) – not projected",
      "Bench – Wes Fixture WR No team 7.9 expected points a week",
      "IR NYJ Ivo Fixture RB Jets 0.0 expected points a week",
    ]);
  });

  it("names a player we couldn't match by where the league is from", () => {
    assert.match(text(roster({ platform: "sleeper" })), /Not matched \(Sleeper player 4241478\)/);
  });

  it("judges a player's points by the league's own scoring, as his box prints them", () => {
    const html = roster();
    assert.deepEqual(["Quinn", "Tess", "Ravi", "Wes", "Ivo"].map((name) => tone(html, `${name} Fixture`)), ["great", "good", "fair", "poor", "poor"]);
    assert.equal(tone(roster({ bands: [30, 22, 12] }), "Quinn Fixture"), "good");
    assert.match(text(html), /Boxes are green from 14 points, amber from 8 and red under that\. Kickers and defenses aren’t judged\./);
  });

  it("doesn't judge a kicker, a defense, somebody without a number, or anybody before the bands are known", () => {
    const html = roster();
    assert.deepEqual(["Kai Fixture", "HOU D/ST", "Not matched"].map((name) => tone(html, name)), ["plain", "plain", "none"]);
    assert.equal(tone(roster({ bands: null }), "Quinn Fixture"), "plain");
    assert.doesNotMatch(text(roster({ bands: null })), /Boxes are/);
  });

  it("gives no points, and no words about them, until there are some", () => {
    assert.doesNotMatch(text(roster({ needs: null })), /points|projected|Boxes/);
  });

  it("opens a player from anywhere on his row, under the league's scoring, and nobody else", () => {
    const links = tags(roster(), "a").map((a) => [attribute(a, "href"), attribute(a, "class")!.includes("covers-row")]);
    assert.deepEqual(links, Array(6).fill(["/players/7?season=2026&amp;profileId=9", true]));
    for (const r of rows(roster())) assert.match(r, /^ class="relative /);
  });
});
