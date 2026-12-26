/**
 * The Kickers and defenses page: whom it lists and what it says (lib/streamers.ts), then the page itself,
 * rendered from one real answer (`fixtures/streamers.json`: Week 16 of 2026, asked for with a made-up league).
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";
import type { DefensePick, Game, GameWeek, InjuryWeek, KickerPick, StreamerWeek } from "../src/lib/types.ts";

const {
  answersFor, firstRows, goodToKnow, kickerLine, listed, parseStreamersParams, pickReasons, pickWords, scoringNote,
  streamersHeadline, streamersSearch, tagOf, unmatchedNote, weekFor,
} = await import("../src/lib/streamers.ts");
const { currentSeason } = await import("../src/lib/season.ts");
const { AuthProvider } = await import("../src/lib/auth.tsx");
const { StreamersWorkspace } = await import("../src/components/streamers/StreamersWorkspace.tsx");

const real = JSON.parse(readFileSync(new URL("./fixtures/streamers.json", import.meta.url), "utf8")) as {
  streamers: StreamerWeek;
  games: GameWeek;
  injuries: InjuryWeek;
};
const week = real.streamers;
/** Thursday noon Eastern, before the week's first game, and Saturday noon, after its first four. */
const [THURSDAY, SATURDAY] = [Date.parse("2026-12-24T17:00:00Z"), Date.parse("2026-12-26T17:00:00Z")];
const defense = (team: string) => week.defenses.find((d) => d.team === team)!;
const kicker = (name: string) => week.kickers.find((k) => k.name === name)!;
const gameOf = (team: string) => real.games.games.find((g) => g.home.team === team || g.away.team === team)!;
const teams = (list: readonly { team: string }[]) => list.map((p) => p.team);
const mine = { team: "My Team", mine: true };

describe("the address", () => {
  it("round-trips what was chosen, and leaves the defaults out", () => {
    for (const search of ["", "?show=everyone", "?league=4", "?show=everyone&league=4"]) {
      assert.equal(streamersSearch(parseStreamersParams(new URLSearchParams(search))), search);
    }
    assert.deepEqual(parseStreamersParams(new URLSearchParams("show=nonsense&league=1e3")), { show: "free", league: null });
  });
});

describe("who is listed", () => {
  it("is who the member could add, and their own, best first", () => {
    const free = listed(week.defenses, "free", THURSDAY);
    assert.ok(free.every((d) => d.owner === null || d.owner.mine));
    assert.deepEqual(teams(free).slice(0, 3), ["NO", "BAL", "LAC"]);
    assert.equal(listed(week.defenses, "everyone", THURSDAY).length, 32);
  });

  it("drops a free one whose game has begun, and keeps the member's own", () => {
    const free = teams(listed(week.defenses, "free", SATURDAY));
    assert.ok(teams(listed(week.defenses, "free", THURSDAY)).includes("CHI"));
    assert.ok(!free.includes("CHI"), "the Bears played on Friday");
    assert.ok(free.includes("DEN"), "the member's own played on Friday too");
  });

  it("opens with ten rows and always the member's own", () => {
    const rows = firstRows(listed(week.defenses, "free", THURSDAY));
    assert.equal(rows.length, 10);
    assert.equal(rows.at(-1)!.team, "DEN");
    // Eleventh is the nearest miss: still listed, and in the last place.
    const eleventh = week.defenses.map((d, i) => ({ ...d, owner: i === 10 ? mine : null }));
    assert.deepEqual(firstRows(eleventh).map((d) => d.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 11]);
    const kickers = firstRows(listed(week.kickers, "free", THURSDAY));
    assert.equal(kickers.filter((k) => k.name === "Brandon Aubrey").length, 1);
    assert.equal(kickers.length, 10);
  });
});

describe("what a row says", () => {
  it("tags whose he is, or how many leagues have him, and never makes up a number for a defense", () => {
    assert.equal(tagOf(defense("NO"), true, THURSDAY), "Free");
    assert.equal(tagOf(defense("NO"), false, THURSDAY), null);
    assert.equal(tagOf(defense("HOU"), true, THURSDAY), "Taken");
    assert.equal(tagOf(defense("HOU"), true, SATURDAY), "Kicked off");
    assert.equal(tagOf(defense("DEN"), true, THURSDAY), "Yours");
    assert.equal(tagOf(defense("DEN"), true, SATURDAY), "Yours, kicked off");
    assert.equal(tagOf(kicker("Charlie Smyth"), true, THURSDAY), "1% rostered");
    assert.equal(tagOf({ ...kicker("Charlie Smyth"), rosteredPct: 0.4 }, true, THURSDAY), "Under 1% rostered");
    assert.equal(tagOf({ ...kicker("Charlie Smyth"), rosteredPct: null }, true, THURSDAY), "Free");
  });

  it("names the weather for a kicker only when it is loud, and says when there is no line", () => {
    const k = { ...kicker("Cameron Dicker"), teamPoints: 23.5 };
    const at = (rainChance: number) => ({ ...gameOf("LAC"), forecast: { ...gameOf("LAC").forecast!, rainChance } }) as Game;
    assert.equal(kickerLine(k, at(26)), "Chargers should score 24, outdoors");
    assert.equal(kickerLine(k, at(60)), "Chargers should score 24, rain");
    assert.equal(kickerLine({ ...k, wind: 15 }, at(60)), "Chargers should score 24, 15 mph wind");
    assert.equal(kickerLine({ ...k, teamPoints: null }, undefined), "Chargers, no line yet, outdoors");
  });

  it("is one sentence for a screen reader", () => {
    assert.equal(
      pickWords(defense("NO"), gameOf("NO"), true, THURSDAY),
      "Saints, 9.1 points. vs Cardinals, Sun 1:00 PM. The Cardinals should score 19, and they allow 3.0 sacks and 1.0 picks a game. Free.",
    );
  });
});

describe("the answer", () => {
  const say = (change: { defenses?: DefensePick[]; kickers?: KickerPick[]; league?: StreamerWeek["league"] }, now = THURSDAY, team: string | null = "My Team") =>
    streamersHeadline(answersFor({ ...week, ...change }, team, now));
  const own = <T extends { team: string; owner: unknown }>(list: T[], team: string | null) =>
    list.map((p) => ({ ...p, owner: p.team === team ? mine : (p.owner as typeof mine | null)?.mine ? null : p.owner })) as T[];

  it("adds a free defense worth more than half a point over theirs, and keeps the kicker", () => {
    assert.equal(say({}), "Pick up the Saints. Keep your kicker.");
    // The Ravens' 9.1 is no better than the Saints' 9.1.
    assert.equal(say({ defenses: own(week.defenses, "BAL") }), "Keep your defense and your kicker.");
  });

  it("only ever adds a kicker to a roster without one: he is close to a coin flip", () => {
    assert.equal(say({ kickers: own(week.kickers, "PHI") }), "Pick up the Saints. Keep your kicker.");
    assert.equal(say({ kickers: own(week.kickers, null) }), "Pick up the Saints and Charlie Smyth.");
  });

  it("doesn't tell anybody to change what has already kicked off", () => {
    assert.equal(say({}, SATURDAY), "Your defense is set. Keep your kicker.");
    assert.equal(say({ kickers: own(week.kickers, "PHI") }, SATURDAY), "Your kicker and defense are set.");
  });

  it("gives no advice where it can't: no league, no team of theirs, or a side the league doesn't score", () => {
    const league = { ...week.league!, ownDefenseScoring: false };
    assert.equal(say({ league: null }), "The Texans should top the defenses.");
    assert.equal(say({}, THURSDAY, null), "The Texans should top the defenses.");
    assert.equal(say({ league }), "Keep your kicker.");
    assert.equal(say({ league: null }, Date.parse("2027-01-01T00:00:00Z")), "Every game has kicked off.");
  });
});

describe("the reasons", () => {
  it("add up to the points, as printed, for every one of them", () => {
    for (const pick of [...week.defenses, ...week.kickers]) {
      const sum = pickReasons(pick, undefined).reduce((s, r) => s + Number(r.figure.replace("−", "-")), 0);
      assert.equal(sum.toFixed(1), pick.points.toFixed(1), pick.team);
    }
  });

  it("start each piece where the last one ended", () => {
    const rows = pickReasons(defense("HOU"), gameOf("HOU"));
    rows.slice(1).forEach((r, i) => assert.equal(r.from, rows[i].to));
  });

  it("say what is not known, and never call it none", () => {
    const blank = {
      ...defense("NO"), opponentPoints: null, pressureAllowed: null, indoors: null, wind: null, temp: null, rainChance: null, startersOut: null,
    };
    const labels = pickReasons(blank, undefined).map((r) => r.label).join("\n");
    assert.match(labels, /no betting line yet/);
    assert.match(labels, /hit: not known yet/);
    assert.match(labels, /The weather: not known yet/);
    assert.match(labels, /Who is out: not known yet/);
    assert.match(pickReasons({ ...blank, startersOut: 0 }, undefined).map((r) => r.label).join("\n"), /No starter of its own is out/);
    assert.match(pickReasons({ ...blank, indoors: false }, undefined).map((r) => r.label).join("\n"), /Outdoors, and no forecast/);
  });

  it("say a roof nobody has called is counted as closed", () => {
    assert.ok(pickReasons(kicker("Brandon Aubrey"), gameOf("DAL")).some((r) => r.label === "The roof can open. We count it as closed"));
    assert.ok(pickReasons(kicker("Charlie Smyth"), gameOf("NO")).some((r) => r.label === "Played indoors"));
  });
});

describe("good to know, not counted", () => {
  const facts = (pick: DefensePick | KickerPick, game: Game | undefined = gameOf(pick.team)) => goodToKnow(pick, game, real.injuries.players);

  it("names the quarterback a defense won't face, when he is worth more than the one it will", () => {
    assert.deepEqual(facts(defense("NYJ")), ["Drake Maye has a 12% chance to play. Tommy DeVito is set to start for the Patriots."]);
    assert.deepEqual(facts(defense("CLE")), ["Lamar Jackson is out. Jacoby Brissett is set to start for the Ravens."]);
    // Gardner Minshew is on a reserve list, and worth what Carson Beck is.
    assert.deepEqual(facts(defense("NO")), []);
  });

  it("has rain, cold and Denver for a kicker, and none of the weather under a roof", () => {
    const wet = { ...gameOf("LAC"), stadium: { id: "DEN00", name: "" }, forecast: { ...gameOf("LAC").forecast!, temp: 39, rainChance: 60 } } as Game;
    assert.deepEqual(facts(kicker("Cameron Dicker"), wet), [
      "60% chance of rain or snow.", "It should be 39° at kickoff.", "It’s in Denver, where the air is thin and kicks carry.",
    ]);
    assert.deepEqual(facts(kicker("Cameron Dicker")), []);
    assert.deepEqual(facts({ ...kicker("Cameron Dicker"), indoors: true }, { ...wet, stadium: null }), []);
  });

  it("says nothing when the games didn't load", () => {
    assert.deepEqual(goodToKnow(defense("NYJ"), undefined, real.injuries.players), []);
  });
});

describe("the notes", () => {
  it("say whose scoring it is, and when a league has none for a side", () => {
    const own = (d: boolean, k: boolean) => scoringNote({ ...week.league!, ownDefenseScoring: d, ownKickerScoring: k }, "Home League");
    assert.equal(scoringNote(null, null), "Points use Sleeper’s default scoring.");
    assert.equal(own(true, true), "Points use Home League’s own scoring.");
    assert.match(own(false, true), /^Points for kickers use Home League’s own scoring\. It doesn’t score defenses/);
    assert.match(own(false, false), /^Home League doesn’t score kickers or defenses/);
    assert.equal(unmatchedNote(0), null);
    assert.match(unmatchedNote(1)!, /1 roster spot, so/);
    assert.equal(weekFor(16, { name: "Home League", myTeamName: "J.K." }), "Week 16 for J.K.");
    assert.equal(weekFor(16, { name: "Home League", myTeamName: null }), "Week 16 in Home League.");
  });
});

describe("the page", () => {
  const LEAGUE = {
    id: 1, platform: "sleeper", externalLeagueId: "1", season: currentSeason(), name: "Home League", numTeams: 12, myTeamName: "My Team",
    syncedAt: "2026-12-24T15:00:00Z",
  };
  const open = ({ query = "", data = week, leagues = [LEAGUE], extras = true, now = THURSDAY }: {
    query?: string; data?: StreamerWeek | "failed"; leagues?: (typeof LEAGUE)[] | "failed"; extras?: boolean; now?: number;
  }) => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    const fail = (key: unknown[]) => client.getQueryCache().build(client, { queryKey: key }).setState({ status: "error", error: new Error("500") });
    if (leagues === "failed") fail(["leagues"]);
    else client.setQueryData(["leagues"], leagues);
    const key = ["streamers", leagues === "failed" || leagues.length === 0 ? null : 1];
    if (data === "failed") fail(key);
    else client.setQueryData(key, data, { updatedAt: now });
    if (extras) {
      client.setQueryData(["games"], real.games);
      client.setQueryData(["injuries", null], real.injuries);
    }
    visit("/streamers", query);
    const html = render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(StreamersWorkspace))), {});
    client.clear();
    return html;
  };
  const none = { ...week, league: null, defenses: week.defenses.map((d) => ({ ...d, owner: null })), kickers: week.kickers.map((k) => ({ ...k, owner: null })) };

  it("never says our picks beat drafted ones, and says kickers are close to a coin flip", () => {
    for (const html of [open({}), open({ query: "show=everyone" }), open({ leagues: [], data: none })]) {
      assert.doesNotMatch(text(html), /drafted|beat|average[ds]? \d/i);
      assert.match(text(html), /Kickers are close to a coin flip\./);
    }
  });

  it("shows ten of each, with the reasons and the facts for the two it leads with", () => {
    const html = open({});
    assert.equal(tags(html, "button").filter((b) => b.includes("aria-expanded") && b.includes("text-left")).length, 20);
    const page = text(html);
    assert.match(page, /Pick up the Saints\. Keep your kicker\./);
    assert.match(page, /Saints defense this week 9\.1/);
    assert.match(page, /Brandon Aubrey this week 8\.4/);
    assert.equal(page.match(/Good to know, not counted/g)!.length, 2);
  });

  it("lists everybody without a league, and never says who is free", () => {
    const page = text(open({ leagues: [], data: none }));
    assert.match(page, /Connect your league on My Teams to see who is free in it\./);
    assert.doesNotMatch(page, /Free in my league|Yours|Taken/);
  });

  it("keeps the points when the leagues, the games or the injuries fail, and says so for the leagues", () => {
    assert.match(text(open({ leagues: "failed", data: none })), /Your leagues didn’t load\..*Texans/);
    assert.match(text(open({ extras: false })), /Pick up the Saints\./);
  });

  it("says it when nothing came, when nothing is out yet, and when the season is over", () => {
    assert.match(text(open({ data: "failed" })), /didn’t load\. .*Try again/);
    assert.match(text(open({ data: { ...week, defenses: [], kickers: [] } })), /Nothing is projected for Week 16 yet\./);
    assert.match(text(open({ data: { ...week, week: null, defenses: [], kickers: [] } })), /return with next season’s schedule/);
  });
});
