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
  accuracyLines, answersFor, firstRows, goodToKnow, kickerLine, listed, parseStreamersParams, pickReasons, pickWords, scoringNote,
  streamersHeadline, streamersSearch, tagOf, unmatchedNote, weekFor,
} = await import("../src/lib/streamers.ts");
const { currentSeason } = await import("../src/lib/season.ts");
const { AuthProvider } = await import("../src/lib/auth.tsx");
const { PickReasons } = await import("../src/components/streamers/PickReasons.tsx");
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
    const two = week.defenses.map((d, i) => ({ ...d, owner: i === 9 || i === 14 ? mine : null }));
    assert.deepEqual(firstRows(two).map((d) => d.rank), [1, 2, 3, 4, 5, 6, 7, 8, 10, 15]);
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
    // Nobody of theirs, everybody taken, and games still to come.
    const taken = { team: "Team 2", mine: false };
    assert.equal(
      say({ defenses: week.defenses.map((d) => ({ ...d, owner: taken })), league: { ...week.league!, ownKickerScoring: false } }),
      "Nobody left to pick up.",
    );
  });
});

describe("the reasons", () => {
  it("add up to the points, as printed, for every one of them", () => {
    for (const pick of [...week.defenses, ...week.kickers]) {
      const sum = pickReasons(pick, undefined).reduce((s, r) => s + Number(r.figure.replace("−", "-")), 0);
      assert.equal(sum.toFixed(1), pick.points.toFixed(1), pick.team);
    }
  });

  it("list no reason that prints as 0.0, on either side of it", () => {
    for (const pick of [...week.defenses, ...week.kickers]) {
      const rows = pickReasons(pick, undefined);
      assert.ok(rows.every((r) => !/^[+−]?0\.0$/.test(r.figure)), pick.team);
      const real = pick.why.moved.filter((m) => Math.abs(m.points) >= 0.051).map((m) => m.reason);
      assert.ok(real.every((reason) => rows.some((r) => r.key === reason)), `${pick.team} lost a reason that counts`);
    }
    const tiny = (points: number) =>
      pickReasons({ ...defense("NO"), points: 7, why: { average: 7, moved: [{ reason: "PACE", points }] } }, undefined).map((r) => r.key);
    assert.deepEqual([0.04, -0.04, 0].map(tiny), [["average"], ["average"], ["average"]]);
    assert.deepEqual(tiny(0.06), ["average", "PACE", "rounding"]);
  });

  it("start each piece where the last one ended, less any that is not listed", () => {
    for (const pick of [...week.defenses, ...week.kickers]) {
      let at = pick.why.average;
      const starts = new Map(pick.why.moved.map(({ reason, points }) => [reason as string, (at += points) - points]));
      for (const r of pickReasons(pick, undefined)) if (starts.has(r.key)) assert.ok(Math.abs(r.from - starts.get(r.key)!) < 1e-9, `${pick.team} ${r.key}`);
    }
  });

  it("say what is not known, and never call it none", () => {
    const blank = {
      ...defense("NO"), opponentPoints: null, pressureAllowed: null, indoors: null, wind: null, temp: null, rainChance: null, startersOut: null,
    };
    // Each worth something, so that each is listed.
    const loud = <T extends DefensePick>(pick: T): T => ({ ...pick, why: { ...pick.why, moved: pick.why.moved.map((m) => ({ ...m, points: 1 })) } });
    const labels = pickReasons(loud(blank), undefined).map((r) => r.label).join("\n");
    assert.match(labels, /no betting line yet/);
    assert.match(labels, /hit: not known yet/);
    assert.match(labels, /The weather: not known yet/);
    assert.match(labels, /Who is out: not known yet/);
    assert.match(pickReasons(loud({ ...blank, startersOut: 0 }), undefined).map((r) => r.label).join("\n"), /No starter of its own is out/);
    assert.match(pickReasons(loud({ ...blank, indoors: false }), undefined).map((r) => r.label).join("\n"), /Outdoors, and no forecast/);
  });

  it("name the opponent in the first of them that is about it, when the line moves nothing", () => {
    const worth = (line: number, change = {}) => {
      const pick = { ...defense("NO"), ...change, why: { average: 7, moved: [
        { reason: "LINE", points: line }, { reason: "OPPONENT", points: 1 }, { reason: "PRESSURE", points: 1 },
      ] } } as DefensePick;
      return pickReasons(pick, undefined).filter((r) => r.key === "OPPONENT" || r.key === "PRESSURE").map((r) => r.label);
    };
    assert.deepEqual(worth(1).map((l) => l.split(" ")[0]), ["They", "Their"]);
    assert.match(worth(0).join("|"), /^The Cardinals allow .*\|Their quarterback/);
    assert.match(worth(1, { opponentPoints: null })[0], /^The Cardinals allow/);
  });

  it("say a roof nobody has called is counted as closed", () => {
    assert.ok(pickReasons(kicker("Brandon Aubrey"), gameOf("DAL")).some((r) => r.label === "The roof can open. We count it as closed"));
    assert.ok(pickReasons(kicker("Charlie Smyth"), gameOf("NO")).some((r) => r.label === "Played indoors"));
  });
});

describe("good to know, not counted", () => {
  const facts = (pick: DefensePick | KickerPick, game: Game | undefined = gameOf(pick.team), now = THURSDAY) => goodToKnow(pick, game, real.injuries.players, now);
  const none = { goesForIt: null, goesForItNormal: null, accuracy: null };
  const dicker = { ...kicker("Cameron Dicker"), notCounted: none };

  it("says the regular quarterback is out only when the API does, and never guesses who he is", () => {
    // Deshaun Watson is on Cleveland's reserve list, but the API doesn't say that he is the one it means.
    assert.deepEqual(facts(defense("BAL")), ["The Browns’ regular quarterback is out or doubtful. Shedeur Sanders is set to start."]);
    assert.deepEqual(goodToKnow(defense("BAL"), undefined, [], THURSDAY), ["The Browns’ regular quarterback is out or doubtful."]);
    // Lamar Jackson has been out for months, and Gardner Minshew was a stand-in: neither is news.
    assert.deepEqual(facts(defense("CLE")), []);
    assert.deepEqual(facts(defense("NO")), []);
    assert.deepEqual(facts({ ...defense("BAL"), notCounted: { opponentBackupQuarterback: null } }), []);
  });

  it("names one nobody has ruled out yet who will more likely sit than play", () => {
    assert.deepEqual(facts(defense("NYJ")), ["Drake Maye has a 12% chance to play, as it stands. Tommy DeVito is set to start for the Patriots."]);
    const maye = real.injuries.players.find((p) => p.player.name === "Drake Maye")!;
    const say = (change: object) => goodToKnow(defense("NYJ"), gameOf("NYJ"), [{ ...maye, ...change }], THURSDAY);
    assert.equal(say({}).length, 1);
    // The hurt man is the stand-in, or we can't tell: his chance is not news about the other team's starter.
    assert.deepEqual(say({ ifHePlays: { usual: 9, points: 9 } }), []);
    assert.deepEqual(say({ nextMan: { ...maye.nextMan!, usual: null } }), []);
    assert.deepEqual(say({ odds: 0.6 }), []);
  });

  it("says nothing about before a game once it has begun", () => {
    const SUNDAY = Date.parse("2026-12-28T04:00:00Z");
    assert.deepEqual(facts(defense("NYJ"), undefined, SUNDAY), []);
    assert.deepEqual(goodToKnow(defense("NYJ"), gameOf("NYJ"), real.injuries.players, SUNDAY), []);
    assert.deepEqual(goodToKnow(defense("BAL"), gameOf("BAL"), [], SUNDAY), ["The Browns’ regular quarterback was out or doubtful at kickoff."]);
    const wet = { ...gameOf("LAC"), forecast: { ...gameOf("LAC").forecast!, rainChance: 90 } } as Game;
    assert.deepEqual([goodToKnow(dicker, wet, [], THURSDAY).length, goodToKnow(dicker, wet, [], SUNDAY).length], [1, 0]);
  });

  it("says how often a kicker's team goes for it, only beside what is normal", () => {
    assert.deepEqual(facts(kicker("Charlie Smyth")), ["The Saints go for it on 32% of fourth downs in field goal range. 38% is normal."]);
    for (const half of [{ goesForIt: 0.3 }, { goesForItNormal: 0.3 }]) assert.deepEqual(facts({ ...dicker, notCounted: { ...none, ...half } }), []);
    assert.match(facts({ ...dicker, notCounted: { ...none, goesForIt: 0, goesForItNormal: 0.3 } })[0], /go for it on 0% /);
  });

  it("gives his makes and tries where he has tried too few for a percentage", () => {
    const from = (tries: number, made = tries) =>
      accuracyLines({ ...dicker, notCounted: { ...none, accuracy: [{ distance: "40-49", made, tries, normal: 0.804 }] } })[0].made;
    assert.equal(from(19, 15), "15 of 19");
    assert.equal(from(20, 15), "75% of 20 tries, 80% is normal");
    assert.equal(from(2, 0), "0 of 2");
    assert.equal(from(300, 299), "99% of 300 tries, 80% is normal");
    assert.equal(from(300), "100% of 300 tries, 80% is normal");
    assert.deepEqual(accuracyLines(kicker("Brandon Aubrey")), [
      { from: "20 to 29 yards", made: "100% of 30 tries, 98% is normal" },
      { from: "30 to 39 yards", made: "88% of 34 tries, 94% is normal" },
      { from: "40 to 49 yards", made: "92% of 37 tries, 80% is normal" },
      { from: "50 to 59 yards", made: "81% of 42 tries, 71% is normal" },
      { from: "60 yards or more", made: "7 of 13" },
    ]);
  });

  it("leaves his accuracy out when we have none, and has none for a defense", () => {
    assert.deepEqual(accuracyLines(dicker), []);
    assert.deepEqual(accuracyLines({ ...dicker, notCounted: { ...none, accuracy: [] } }), []);
    assert.deepEqual(accuracyLines(defense("NO")), []);
  });

  it("has rain, cold and Denver for a kicker, and none of the weather under a roof", () => {
    const wet = { ...gameOf("LAC"), stadium: { id: "DEN00", name: "" }, forecast: { ...gameOf("LAC").forecast!, temp: 39, rainChance: 60 } } as Game;
    assert.deepEqual(facts(dicker, wet), [
      "60% chance of rain or snow.", "It should be 39° at kickoff.", "It’s in Denver, where the air is thin and kicks carry.",
    ]);
    assert.deepEqual(facts(dicker), []);
    assert.deepEqual(facts({ ...dicker, indoors: true }, { ...wet, stadium: null }), []);
  });

  it("never puts any of it among the reasons", () => {
    for (const pick of [...week.defenses, ...week.kickers]) {
      const labels = pickReasons(pick, gameOf(pick.team)).map((r) => r.label).join(" ");
      assert.doesNotMatch(labels, /go for it|fourth down|regular quarterback|yards|normal/i, pick.team);
    }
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
  const open = ({ query = "", data = week, leagues = [LEAGUE], extras = true, now = THURSDAY, stale = false }: {
    query?: string; data?: StreamerWeek | "failed"; leagues?: (typeof LEAGUE)[] | "failed"; extras?: boolean; now?: number; stale?: boolean;
  }) => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    const fail = (key: unknown[]) => client.getQueryCache().build(client, { queryKey: key }).setState({ status: "error", error: new Error("500") });
    if (leagues === "failed") fail(["leagues"]);
    else client.setQueryData(["leagues"], leagues);
    if (stale) client.getQueryCache().find({ queryKey: ["leagues"] })!.setState({ status: "error", error: new Error("500") });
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

  // The numbers are docs/perf/streamers.md's: +1.93 a week over 133 weeks, then -1.47 over 15.
  const RECORD =
    "From 2018 to 2025, an earlier version’s top undrafted pick beat the average drafted defense by 1.9 points a week. " +
    "In 2026, through Week 15, it trailed by 1.5. Next season is the real test, against the betting line alone.";

  it("gives both results against drafted defenses and claims no more, and says kickers are close to a coin flip", () => {
    for (const html of [open({}), open({ query: "show=everyone" }), open({ leagues: [], data: none })]) {
      assert.equal(text(html).split(RECORD).length, 2);
      assert.doesNotMatch(text(html).replace(RECORD, ""), /drafted|beat|average[ds]? \d/i);
      assert.match(text(html), /Kickers are close to a coin flip\./);
    }
  });

  it("shows ten of each, each opening on its own reasons, and says once what isn't counted", () => {
    const html = open({});
    assert.equal(tags(html, "button").filter((b) => b.includes("aria-expanded") && b.includes("text-left")).length, 20);
    assert.match(text(html), /Pick up the Saints\. Keep your kicker\. .* Press a name to see why\./);
    assert.match(text(html), /a backup quarterback on the other team\. For a kicker, it is how often his team goes for it on fourth down, his accuracy,/);
  });

  /** What a row opens on. */
  const reasons = (pick: DefensePick | KickerPick, total: string) => {
    const game = real.games.games.find((g) => g.home.team === pick.team || g.away.team === pick.team);
    return text(render(PickReasons, { pick, game, hurt: real.injuries.players, now: THURSDAY, total }));
  };
  const aubrey = week.kickers.find((k) => k.name === "Brandon Aubrey")!;

  it("gives a pick's reasons and what we know and don't count", () => {
    const saints = reasons(defense("NO"), "Saints defense this week");
    assert.match(saints, /Saints defense this week 9\.1$/);
    // The Saints have no facts, so only the kicker has the heading.
    assert.doesNotMatch(saints, /Good to know/);
    const his = reasons(aubrey, "Brandon Aubrey this week");
    assert.match(his, /Brandon Aubrey this week 8\.4 Good to know, not counted/);
    assert.match(his, /The Cowboys go for it on 31% of fourth downs in field goal range\. 29% is normal\./);
    assert.match(his, /60 yards or more 7 of 13/);
  });

  it("has no heading and no empty table when no fact is known", () => {
    const blank = reasons({ ...aubrey, notCounted: { goesForIt: null, goesForItNormal: null, accuracy: null } }, "Brandon Aubrey this week");
    assert.doesNotMatch(blank, /Good to know, not counted|Field goals he has made|Nothing else|null|NaN/);
    assert.match(blank, /Brandon Aubrey this week 8\.4/);
  });

  it("lists everybody without a league, and never says who is free", () => {
    const page = text(open({ leagues: [], data: none }));
    assert.match(page, /Connect your league on My Teams to see who is free in it\./);
    assert.doesNotMatch(page, /Free in my league|Yours|Taken/);
  });

  it("keeps the points when the leagues, the games or the injuries fail, and says so for the leagues", () => {
    assert.match(text(open({ leagues: "failed", data: none })), /Your leagues didn’t load\..*Texans/);
    assert.match(text(open({ extras: false })), /Pick up the Saints\./);
    // A refresh of the list that failed leaves the one we had, and who is free with it.
    const kept = text(open({ stale: true }));
    assert.match(kept, /Free in my league/);
    assert.doesNotMatch(kept, /leagues didn’t load/);
  });

  it("says it when nothing came, when nothing is out yet, and when the season is over", () => {
    assert.match(text(open({ data: "failed" })), /didn’t load\. .*Try again/);
    assert.match(text(open({ data: { ...week, defenses: [], kickers: [] } })), /Nothing is projected for Week 16 yet\./);
    assert.match(text(open({ data: { ...week, week: null, defenses: [], kickers: [] } })), /return with next season’s schedule/);
  });
});

describe("the league's own pages", () => {
  it("throw away who is free when a sync, a new team or an import may have changed it", () => {
    const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    for (const file of ["components/leagues/useLeagueImported.ts", "components/leagues/LeagueShell.tsx"]) {
      assert.match(read(file), /invalidateQueries\(\{ queryKey: \["streamers"\] \}\)/, file);
    }
    for (const file of ["ConnectSleeper.tsx", "ConnectEspn.tsx"]) {
      assert.match(read(`components/leagues/${file}`), /onSuccess: imported,/, file);
    }
  });
});
