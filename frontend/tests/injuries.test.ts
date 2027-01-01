/** Who the Injuries page lists and what it says of each (lib/injuries.ts), and the table and panel drawn from it. */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { attribute, render, tags, text } from "./support/components.ts";
import type { InjuredPlayer, League, LeagueSummary, ProjectionRow } from "../src/lib/types.ts";

const {
  backupsToAdd, byDoubt, byWorth, forkLine, gainOf, groupByDay, injuriesSearch, injuryTitle, injuryWord, isOut, leaguesOf,
  matchupOf, nextManOf, oddsLabel, oddsOf, openPlayer, outWords, parseInjuriesParams, planFor, practiceDays, practiceOn,
  reportDay, reportDays, reportNote, rosteredLine, rowWords, splitOut, standIn, statusLine, updatedWords, whoHas,
} = await import("../src/lib/injuries.ts");
const { chanceTone } = await import("../src/lib/bands.ts");
const { bulbLight } = await import("../src/lib/light.ts");
const { settleNextMen } = await import("../src/lib/weekChanges.ts");
const { InjuryTable } = await import("../src/components/injuries/InjuryTable.tsx");
const { InjuryPanel } = await import("../src/components/injuries/InjuryPanel.tsx");

const person = (id: number, name: string, position = "RB", team = "CIN") => ({ id, name, position, team });
const day = (seenOn: string, practice: "FULL" | "LIMITED" | "NONE" | null) => ({ seenOn, practice, injury: "Ankle", status: null });

/** Chase Brown as the API sent him on 2026-12-24, the ordinary midweek case. */
const hurt = (over: Partial<InjuredPlayer> = {}): InjuredPlayer => ({
  player: person(1, "Chase Brown"),
  rosteredPct: 93.9,
  opponent: "IND",
  home: false,
  kickoff: "2026-12-26T21:30:00Z",
  injury: "Ankle",
  status: null,
  odds: 0.7638308804030761,
  reason: "PRACTICE",
  note: null,
  cases: 379,
  afterPractice: { full: { odds: 0.973, cases: 496 }, limited: { odds: 0.764, cases: 379 }, none: { odds: 0.116, cases: 275 } },
  practice: [day("2026-12-24", "LIMITED")],
  ifHePlays: { usual: 11.74, points: 11.74 },
  nextMan: { player: person(2, "Samaje Perine"), rosteredPct: 53.3, usual: 5.64, ifHeSits: 9.2, hurt: true },
  reportUrl: "https://www.nfl.com/injuries/league/2026/reg16",
  updatedAt: "2026-12-24T22:41:50Z",
  lockedAt: null,
  ...over,
});
const settled = { afterPractice: null } as const;
const OUT = hurt({ ...settled, status: "RESERVE", reason: "RESERVE", odds: 0, cases: 0, practice: [] });
const EARLY = hurt({ odds: null, reason: "NO_PRACTICE", cases: 0, practice: [] });
const UNDER = hurt({
  ...settled, odds: null, reason: "LOW_USUAL", cases: 0, nextMan: null, ifHePlays: { usual: 5.64, points: null },
  note: "We only give odds for players who usually score 7 or more points in Half PPR.",
});
const NAMED = hurt({ nextMan: { player: person(3, "Bo Melton", "WR"), rosteredPct: null, usual: 2.06, ifHeSits: null, hurt: false } });
const THIN = hurt({ nextMan: { player: person(4, "Will Howard", "QB"), rosteredPct: 2.4, usual: null, ifHeSits: null, hurt: false } });

describe("the address", () => {
  const parse = (search: string) => parseInjuriesParams(new URLSearchParams(search));

  it("keeps the filter, the player and the league, and leaves the defaults out", () => {
    for (const search of ["", "?show=matchup", "?player=20474", "?show=backups&player=none&league=3"]) {
      assert.equal(injuriesSearch(parse(search)), search);
    }
  });

  it("falls back on anything it does not know", () => {
    assert.deepEqual(parse("?show=<b>&player=1e9&league=-4"), { show: "everyone", player: null, league: null });
  });
});

describe("his odds", () => {
  it("say 'as it stands' while they rest on a practice, and not once his team has spoken", () => {
    assert.deepEqual(oddsOf(hurt()), { kind: "chance", percent: 76, words: "chance he plays, as it stands" });
    for (const reason of ["QUESTIONABLE", "DOUBTFUL", "CLEARED"] as const) {
      const odds = oddsOf(hurt({ reason, status: reason, odds: 0.5 }));
      assert.equal(odds.kind, "chance");
      assert.doesNotMatch(odds.words, /as it stands/, reason);
    }
  });

  it("say it over the day's column too, unless every status is in", () => {
    const cleared = hurt({ reason: "CLEARED", status: "CLEARED", odds: 0.97 });
    assert.equal(oddsLabel([cleared, hurt()]), "Chance he plays, as it stands");
    assert.equal(oddsLabel([cleared, EARLY]), "Chance he plays");
    assert.equal(oddsLabel([hurt({ lockedAt: "2026-12-26T21:30:00Z" })]), "Chance he had at kickoff");
  });

  it("are out for a man who is out, even one who scores too little for odds", () => {
    assert.deepEqual(oddsOf({ ...UNDER, status: "RESERVE" }), { kind: "out", words: "on injured reserve" });
    assert.deepEqual(oddsOf({ ...UNDER, status: "OUT" }), { kind: "out", words: "his team has ruled him out" });
  });

  it("are three different things when there is no number: too early, none given, and out", () => {
    assert.deepEqual([EARLY, UNDER, OUT].map((p) => oddsOf(p).kind), ["early", "none", "out"]);
    // True of a player whose team has practiced without him on the report, as well as one whose has not.
    assert.equal(oddsOf(EARLY).words, "Too early to say. No practice has been reported for him yet this week.");
    assert.equal(oddsOf(UNDER).words, UNDER.note);
  });

  it("stop being about the future at kickoff", () => {
    assert.equal(oddsOf(hurt({ lockedAt: "2026-12-26T21:30:00Z" })).words, "chance he had at kickoff");
  });

  it("name what they are counted from", () => {
    assert.equal(forkLine(hurt()), "Chance he plays after each kind of last practice, from 1,150 cases like his:");
    assert.match(forkLine(hurt({ reason: "QUESTIONABLE" }))!, /from 1,150 other questionable players:$/);
    assert.equal(statusLine(hurt()), null, "the three chances already say it");
    assert.match(statusLine(hurt({ ...settled, reason: "CLEARED", cases: 4411 }))!, /4,411 cases since 2015/);
    assert.equal(statusLine(OUT), null, "a rule is not counted from anything");
  });
});

describe("the next man", () => {
  it("has both numbers and the gain between the two as they are printed", () => {
    const next = nextManOf(hurt());
    assert.deepEqual(next, {
      kind: "number", name: "Samaje Perine", line: "5.6 to 9.2", whenHeSits: true, hurt: true, points: "9.2", from: "from 5.6", gain: "+3.6",
    });
    // 5.64 prints as 5.6 and 9.16 as 9.2. The gain is 3.6, the difference between those, not its own 3.52.
    const shown = nextManOf(hurt({ nextMan: { ...hurt().nextMan!, usual: 5.64, ifHeSits: 9.16 } }));
    assert.ok(shown.kind === "number");
    assert.deepEqual([shown.from, shown.points, shown.gain], ["from 5.6", "9.2", "+3.6"]);
  });

  it("is 'either way' for half a point or less, with no gain drawn", () => {
    const by = (gain: number) => nextManOf(hurt({ nextMan: { ...hurt().nextMan!, hurt: false, usual: 9, ifHeSits: 9 + gain } }));
    for (const gain of [0, 0.5]) {
      const next = by(gain);
      assert.ok(next.kind === "number");
      assert.deepEqual([next.line, next.gain], ["9.0 either way", null]);
    }
    const more = by(0.6);
    assert.ok(more.kind === "number" && more.gain === "+0.6");
  });

  it("can be a name without a number, and says why: a receiver's we do not guess, a newcomer's we cannot", () => {
    const [receiver, newcomer] = [nextManOf(NAMED), nextManOf(THIN)];
    assert.ok(receiver.kind === "named" && newcomer.kind === "named");
    assert.equal(receiver.line, "usually 2.1");
    assert.equal(receiver.why, "Usually 2.1. For a backup receiver we can’t do better than that.");
    assert.equal(newcomer.line, "no number yet");
    assert.match(newcomer.why, /played too little/);
    assert.equal(gainOf(NAMED), null);
    // A quarterback with a line too thin to use: his -0.3 is not a number worth showing.
    const thin = nextManOf(hurt({ nextMan: { player: person(5, "Behren Morton", "QB"), rosteredPct: null, usual: -0.3, ifHeSits: null, hurt: false } }));
    assert.equal(thin.kind === "named" && thin.line, "no number yet");
  });

  it("has only his usual points behind a starter who is on reserve and on no report", () => {
    const behind = (position: string, usual: number, over: Partial<InjuredPlayer> = {}) =>
      hurt({
        ...settled, status: "RESERVE", reason: "RESERVE", odds: 0, cases: 0, practice: [], ...over,
        nextMan: { player: person(5, "Shedeur Sanders", position), rosteredPct: 3, usual, ifHeSits: null, hurt: false },
      });
    for (const position of ["QB", "RB"]) {
      const p = behind(position, 10.14);
      const next = nextManOf(p);
      assert.ok(next.kind === "named");
      assert.equal(next.line, "usually 10.1");
      assert.match(next.why, /^Usually 10\.1\. We haven’t tested/);
      assert.deepEqual(backupsToAdd([p], null), [], "no gain, so he is not one to add");
      assert.match(rowWords(p), /In his place: Shedeur Sanders, usually 10\.1\.$/);
    }
    // On the report, a missing number means what it did before: he has barely played. So does -0.3.
    for (const p of [behind("QB", 10.14, { practice: [day("2026-12-24", "NONE")] }), behind("QB", -0.3)]) {
      const next = nextManOf(p);
      assert.equal(next.kind === "named" && next.line, "no number yet");
    }
  });

  it("can be nobody", () => {
    assert.deepEqual(nextManOf(hurt({ nextMan: null })), { kind: "nobody" });
  });

  it("is on a share of leagues, and an unlisted one is not on none", () => {
    assert.equal(rosteredLine(53.3), "rostered in 53% of leagues");
    assert.equal(rosteredLine(null), null);
  });
});

describe("the injury and the report", () => {
  it("is one plain word", () => {
    const words = ["Quadricep", "Quadriceps", "Knee - MCL", "Not injury related - resting player", "Not injury related - personal matter", "Neck", " ", null];
    assert.deepEqual(words.map(injuryWord), ["Quad", "Quad", "Knee", "Day off", "Personal", "Neck", null, null]);
    assert.deepEqual(["Neck", "Illness", "Concussion", null].map(injuryTitle), ["Neck injury", "Illness", "Concussion", "Injury not given"]);
  });

  it("is our own line about the newest report", () => {
    const note = (over: Partial<InjuredPlayer>, injury = "Ankle") =>
      reportNote(hurt({ injury, ...over, practice: (over.practice ?? hurt().practice).map((d) => ({ ...d, injury })) }));
    assert.equal(note({}), "Limited in practice with an ankle injury.");
    assert.equal(note({ practice: [day("2026-12-23", "LIMITED"), day("2026-12-24", "NONE")] }, "Knee"), "Didn’t practice with a knee injury.");
    assert.equal(note({ practice: [day("2026-12-24", "FULL")], status: "CLEARED" }, "Glute"), "Practiced in full with a glute injury. No game status.");
    assert.equal(note({ practice: [day("2026-12-24", "NONE")] }, "Not injury related - resting player"), "Rested instead of practicing. He isn’t hurt.");
    assert.equal(note({ practice: [] }, "Ribs"), "Listed with a rib injury. No practice reported yet.");
    assert.equal(note({ status: "RESERVE", practice: [] }, "Achilles"), "On injured reserve with an Achilles injury.");
    assert.equal(note({ status: "QUESTIONABLE" }, "Illness"), "Listed as questionable with an illness.");
  });

  it("is dated the day we read it, Eastern", () => {
    assert.equal(reportDay(hurt()), "Thu, Dec 24");
    // 01:30 UTC on Friday is Thursday evening in New York.
    assert.equal(reportDay(hurt({ practice: [], updatedAt: "2026-12-25T01:30:00Z" })), "Thu, Dec 24");
    assert.deepEqual(
      ["2026-12-23T11:30:00Z", "2026-12-23T17:30:00Z", "2026-12-24T01:30:00Z"].map(updatedWords),
      ["Wednesday morning, December 23", "Wednesday afternoon, December 23", "Wednesday evening, December 23"],
    );
  });

  it("has a lamp for each day a practice was named, and none for a day without one", () => {
    const days = practiceDays({ practice: [day("2026-12-22", null), day("2026-12-23", "NONE"), day("2026-12-24", "FULL")] });
    assert.deepEqual(days, [{ day: "Wed", practice: "none" }, { day: "Thu", practice: "full" }]);
  });
});

describe("the lists", () => {
  it("go by day, and a game that has kicked off goes last", () => {
    const thursday = hurt({ kickoff: "2026-12-25T01:15:00Z", lockedAt: "2026-12-25T01:15:00Z" });
    const groups = groupByDay([thursday, hurt(), hurt({ kickoff: null })]);
    assert.deepEqual(groups.map((g) => g.title), ["Saturday", "Day to be decided", "Already kicked off"]);
  });

  it("have the days in the order they are played, whoever is most in doubt", () => {
    // Week 17 as it was on December 30: the likeliest to sit plays on Saturday, and the next on Monday.
    const plays = (name: string, kickoff: string | null, odds: number | null) => hurt({ player: person(name.length, name), kickoff, odds });
    const [thursday, saturday, sunday, monday] = ["2027-01-01T01:15:00Z", "2027-01-02T21:30:00Z", "2027-01-03T18:00:00Z", "2027-01-05T01:15:00Z"];
    const over = { ...plays("Over", "2026-12-30T18:00:00Z", 0.05), lockedAt: "2026-12-30T18:00:00Z" };
    const week = [
      plays("Sunday, sure", sunday, 0.97), plays("Unknown", null, 0.1), plays("Saturday", saturday, 0.42), plays("Thursday, sure", thursday, 0.97),
      plays("Monday", monday, 0.5), over, plays("Thursday, unsure", thursday, 0.71), plays("Sunday, early", sunday, null), plays("Sunday, unsure", sunday, 0.6),
    ];
    const listed = groupByDay(byDoubt(week)).map((g) => [g.title, g.players.map((p) => p.player.name)]);
    assert.deepEqual(listed, [
      ["Thursday", ["Thursday, unsure", "Thursday, sure"]],
      ["Saturday", ["Saturday"]],
      ["Sunday", ["Sunday, unsure", "Sunday, sure", "Sunday, early"]],
      ["Monday", ["Monday"]],
      ["Day to be decided", ["Unknown"]],
      ["Already kicked off", ["Over"]],
    ]);
    assert.deepEqual(groupByDay([...week].reverse()).map((g) => g.title), listed.map(([title]) => title), "whatever order they come in");
  });

  it("put those ruled out apart, a low scorer among them, and keep a doubtful one in the list", () => {
    const low = { ...UNDER, status: "RESERVE" as const };
    const doubtful = hurt({ status: "DOUBTFUL", reason: "DOUBTFUL", odds: 0.011 });
    assert.deepEqual([OUT, low, doubtful, hurt(), EARLY, UNDER].map(isOut), [true, true, false, false, false, false]);
    assert.deepEqual(oddsOf(doubtful), { kind: "chance", percent: 1, words: "chance he plays, listed as doubtful" });
    assert.equal(splitOut([OUT, hurt()]).listed.length, 1);
    assert.deepEqual([outWords(OUT), outWords(OUT, true), outWords({ ...OUT, status: "OUT" }), outWords({ ...OUT, injury: null })],
      ["Ankle, injured reserve", "Ankle, IR", "Ankle, out", "Injured reserve"]);
  });

  const spot = (playerId: number | null) => ({ playerId }) as League["teams"][number]["roster"][number];
  const league = {
    name: "Sunday Table", myTeamExternalId: "3",
    teams: [
      { externalTeamId: "3", name: "Night Shift", roster: [spot(1), spot(null)] },
      { externalTeamId: "7", name: "Flea Flicker", roster: [spot(2)] },
      { externalTeamId: "9", name: "Bye Week", roster: [spot(9)] },
    ],
    schedule: [{ week: 16, opponentExternalTeamId: "7", opponentName: "Flea Flicker" }],
  } as unknown as League;

  it("know my matchup: my roster, theirs, and nobody else's", () => {
    const { team, opponent, sideOf } = matchupOf(league, 16);
    assert.deepEqual([team, opponent], ["Night Shift", "Flea Flicker"]);
    assert.deepEqual([1, 2, 9].map(sideOf), ["mine", "theirs", null]);
    const alone = matchupOf(league, 17);
    assert.deepEqual([alone.opponent, alone.sideOf(1), alone.sideOf(2)], [null, "mine", null]);
    assert.equal(matchupOf({ ...league, myTeamExternalId: null }, 16).team, null);
  });

  it("use this season's leagues, the chosen one first", () => {
    const all = [{ id: 1, season: 2025 }, { id: 2, season: 2026 }, { id: 3, season: 2026 }] as LeagueSummary[];
    const pick = (chosen: number | null) => leaguesOf(all, 2026, chosen).current?.id;
    assert.deepEqual([pick(null), pick(3), pick(1)], [2, 3, 2]);
    assert.equal(leaguesOf([], 2026, null).current, null);
  });

  it("offer a backup who is free and gains, and those behind a man already out", () => {
    const names = (players: InjuredPlayer[], of: League | null) => backupsToAdd(players, of).map((p) => p.nextMan!.player.name);
    const behind = (id: number, name: string, rosteredPct: number | null, over: Partial<InjuredPlayer> = {}) =>
      hurt({ ...over, nextMan: { player: person(id, name), rosteredPct, usual: 4, ifHeSits: 8, hurt: false } });
    // With a league, only its rosters count: 2 is taken there, 80% of Sleeper is not.
    assert.deepEqual(names([behind(2, "taken", 1), behind(40, "free", 80)], league), ["free"]);
    // Without one, fewer than half of Sleeper's teams. Not listed at all is as free as it gets.
    assert.deepEqual(names([behind(5, "half", 50), behind(6, "some", 49.9), behind(7, "unlisted", null)], null), ["some", "unlisted"]);
    assert.deepEqual(names([behind(8, "sure", 3, { status: "OUT", reason: "OUT" })], null), ["sure"]);
    assert.deepEqual(names([NAMED, THIN, hurt({ nextMan: null }), behind(9, "too late", 1, { lockedAt: "2026-12-25T01:15:00Z" })], null), []);
  });

  it("list a backup once, under whoever may still play, and then whoever is on the report", () => {
    const behind = (id: number, over: Partial<InjuredPlayer>) =>
      hurt({ ...over, player: person(id, `starter ${id}`), nextMan: { player: person(40, "Tanner McKee", "QB"), rosteredPct: 2, usual: 5.8, ifHeSits: 10, hurt: false } });
    const under = (...players: InjuredPlayer[]) => backupsToAdd(players, null).map((p) => p.player.id);
    const reserve: Partial<InjuredPlayer> = { status: "RESERVE", reason: "RESERVE", odds: 0, practice: [] };
    // Hurts, on reserve and no report, then Milton, on reserve and on it.
    const [hurts, milton] = [behind(1, reserve), behind(2, { ...reserve, practice: [day("2026-12-24", "NONE")] })];
    assert.deepEqual(under(hurts, milton), [2]);
    assert.deepEqual(under(milton, hurts), [2]);
    const [limited, none, early] = [behind(3, { odds: 0.71 }), behind(4, { odds: 0.12 }), behind(5, { odds: null })];
    assert.deepEqual(under(milton, none), [4]);
    assert.deepEqual(under(limited, none, milton), [3]);
    assert.deepEqual(under(limited, early), [5]);
    // Another backup of the same day is not in it, and the order stays the API's.
    const other = hurt({ player: person(6, "starter 6"), nextMan: { ...hurts.nextMan!, player: person(41, "Someone else") } });
    assert.deepEqual(under(hurts, other, milton), [6, 2]);
  });

  it("open the one in the address, else the first still to play", () => {
    const over = hurt({ player: person(7, "Done"), lockedAt: "2026-12-25T01:15:00Z" });
    const all = [over, hurt(), hurt({ player: person(8, "Third") })];
    assert.equal(openPlayer(all, 8)?.player.name, "Third");
    assert.equal(openPlayer(all, null)?.player.name, "Chase Brown");
    assert.equal(openPlayer(all, 999)?.player.name, "Chase Brown", "someone the filter leaves out");
    assert.equal(openPlayer(all, "none"), null);
    assert.equal(openPlayer([], null), null);
  });
});

describe("the light", () => {
  it("is the design's own bulb: Barkley at 17 percent, Watson at 71", () => {
    assert.deepEqual([0.17, 0.71].map(bulbLight), [0.049, 0.559]);
  });

  it("never quite leaves the bulb, and never goes past full", () => {
    assert.deepEqual([bulbLight(null), bulbLight(0), bulbLight(1), bulbLight(2)], [0.02, 0.02, 1, 1]);
  });
});

describe("the order", () => {
  it("has the likeliest to sit first, and one with no number last", () => {
    const at = (id: number, odds: number | null) => hurt({ player: person(id, `p${id}`), odds });
    assert.deepEqual(byDoubt([at(1, null), at(2, 0.97), at(3, 0), at(4, 0.4)]).map((p) => p.player.id), [3, 4, 2, 1]);
  });

  it("has the backup worth most today first: what he gains, times the chance the starter sits", () => {
    const behind = (id: number, odds: number | null, gain: number, over: Partial<InjuredPlayer> = {}) =>
      hurt({ ...over, player: person(id, `p${id}`), odds, nextMan: { player: person(id + 50, "b"), rosteredPct: 1, usual: 4, ifHeSits: 4 + gain, hurt: false } });
    // 5 points at 10% is half a point; 2 at 60% is more; 3 behind a man who is out is all of it.
    const out = behind(3, 0, 3, { status: "OUT", reason: "OUT" });
    assert.deepEqual(byWorth([behind(1, 0.9, 5), behind(2, 0.4, 2), out]).map((p) => p.player.id), [3, 2, 1]);
    // Two nobody can put a chance on stay in the order of their gain.
    assert.deepEqual(byWorth([behind(4, null, 2), behind(5, null, 6)]).map((p) => p.player.id), [5, 4]);
    // And after one who may well sit: too early to say is not a chance that he does.
    assert.deepEqual(byWorth([behind(5, null, 6), behind(1, 0.9, 5)]).map((p) => p.player.id), [1, 5]);
  });
});

describe("the practice columns", () => {
  it("are the last three days a report named somebody still to play, oldest first", () => {
    const days = ["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"].map((on) => day(on, "FULL"));
    const early = hurt({ practice: days.slice(0, 2) });
    const late = hurt({ practice: [day("2026-12-24", "NONE"), day("2026-12-25", null), day("2026-12-26", "FULL")] });
    assert.deepEqual(reportDays([early, late]).map((d) => d.day), ["Wed", "Thu", "Sat"]);
    // A finished game's reports are not a column of the games still to come.
    assert.deepEqual(reportDays([{ ...early, lockedAt: "2026-12-25T01:15:00Z" }, late]).map((d) => d.on), ["2026-12-24", "2026-12-26"]);
    assert.deepEqual(reportDays([UNDER, EARLY].map((p) => ({ ...p, practice: [] }))), []);
  });

  it("tell a day he missed from a day nobody reported him", () => {
    const p = { practice: [day("2026-12-23", "NONE"), day("2026-12-24", null)] };
    assert.deepEqual(["2026-12-23", "2026-12-24", "2026-12-25"].map((on) => practiceOn(p, on)), ["none", null, null]);
  });
});

describe("what to do about him", () => {
  const at = (odds: number) => planFor(hurt({ odds }));

  it("goes by the chance as it is printed, so a sentence never argues with its number", () => {
    assert.match(at(0.895)!, /^Start him as normal/);
    assert.match(at(0.894)!, /^Plan to start him/);
    assert.match(at(0.595)!, /^Plan to start him/);
    assert.match(at(0.594)!, /either way/);
    assert.match(at(0.295)!, /either way/);
    assert.match(at(0.294)!, /Expect him to miss/);
  });

  it("counts how many like him sit", () => {
    assert.match(at(0.76)!, /About 2 in 10 players like him sit/);
    assert.match(at(0.62)!, /About 4 in 10/);
  });

  it("is nothing for a man who is out, has no odds yet, or whose game has begun", () => {
    for (const p of [OUT, EARLY, UNDER, hurt({ lockedAt: "2026-12-25T01:15:00Z" })]) assert.equal(planFor(p), null);
  });
});

describe("the member's own team", () => {
  const roster = (...ids: number[]) => ids.map((playerId) => ({ playerId }));
  const league = {
    name: "Sunday Table", myTeamExternalId: "3",
    teams: [{ externalTeamId: "3", name: "Night Shift", roster: roster(1, 10, 11, 12) }, { externalTeamId: "7", name: "Flea Flicker", roster: roster(2) }],
    schedule: [],
  } as unknown as League;
  const line = (playerId: number, name: string, over: Partial<ProjectionRow> = {}) =>
    ({ playerId, name, position: "RB", rank: playerId, locked: false, ...over }) as ProjectionRow;

  it("says who has a player, and where he is free", () => {
    assert.deepEqual([1, 2, 99].map((id) => whoHas(league, id)), ["You have him.", "Flea Flicker has him.", "Free in Sunday Table."]);
  });

  it("names the best they have at his position who can still play", () => {
    // The board's order: theirs, a finished game, one without a rank, a quarterback, then the answer.
    const board = [
      line(2, "Not Mine"), line(10, "Already Played", { locked: true }), line(11, "Not Ranked", { rank: null }),
      line(12, "A Quarterback", { position: "QB" }), line(1, "Chase Brown"),
    ];
    assert.equal(standIn(hurt(), league, board), "You have no other RB still to play.");
    assert.equal(standIn(hurt(), league, [...board, line(12, "Kyle Monangai")]), "Kyle Monangai is your best RB still to play.");
  });

  it("says nothing for anybody else's player, one who will play, or without the board", () => {
    const board = [line(12, "Kyle Monangai")];
    for (const [p, l, b] of [
      [hurt({ player: person(2, "Theirs") }), league, board], [hurt({ odds: 0.95 }), league, board],
      [hurt({ lockedAt: "2026-12-25T01:15:00Z" }), league, board], [hurt(), null, board], [hurt(), league, null],
    ] as const) assert.equal(standIn(p, l, b), null);
  });
});

describe("a row", () => {
  const table = (players: InjuredPlayer[], over = {}) => render(InjuryTable, {
    label: "Hurt players", caption: "Who is hurt.", groups: [{ title: "Saturday", note: "1 player", players }], days: reportDays(players),
    whose: () => null, selected: null, onSelect: () => {}, onPress: () => {}, ...over,
  });
  const row = (player: InjuredPlayer, over = {}) => table([player], over).split("data-injury-row")[1];
  const chance = (player: InjuredPlayer) => tags(row(player), "span").find((t) => t.includes("justify-center rounded-control"))!;
  const tone = (player: InjuredPlayer) => /\bbg-(\w+)/.exec(chance(player))?.[1] ?? "none";

  it("is one button, read as a sentence with every column in it", () => {
    const buttons = tags(row(hurt()), "button");
    assert.equal(buttons.length, 1);
    assert.equal(
      attribute(buttons[0], "aria-label"),
      "Chase Brown, RB, Bengals. Ankle injury. Thursday’s report: limited practice. 76% chance he plays, as it stands. If he sits: Samaje Perine, 5.6 to 9.2, also hurt.",
    );
    assert.equal(rowWords(EARLY).includes("Too early to say"), true);
    assert.doesNotMatch(rowWords(UNDER), /\.\./);
  });

  it("says 'if he sits' of a man who may play, and not of one who is out", () => {
    assert.match(text(row(hurt())), /5\.6 to 9\.2 if he sits, also hurt/);
    assert.doesNotMatch(text(row(OUT)), /if he sits/);
    assert.match(rowWords(OUT), /In his place: Samaje Perine, 5\.6 to 9\.2, also hurt\.$/);
    assert.doesNotMatch(rowWords(OUT), /If he sits/i);
  });

  it("names the backup, and that he is hurt too, at every width", () => {
    const cells = tags(row(hurt()), "td");
    const cell = row(hurt()).split("<td").findIndex((c) => c.includes("Samaje Perine<")) - 1;
    assert.doesNotMatch(cells[cell], /hidden/);
    // Two notes, and one of them shows: a laptop under 1500px has the one without "if he sits".
    const notes = row(hurt()).match(/<small[^>]*>[^<]*also hurt<\/small>/g)!;
    assert.deepEqual(notes.map(text), ["5.6 to 9.2 if he sits, also hurt", "5.6 to 9.2, also hurt"]);
    const [whole, short] = notes.map((note) => attribute(note, "class")!.split(" "));
    assert.ok(whole.includes("lap:max-full:hidden") && !whole.includes("hidden"));
    assert.ok(short.includes("hidden") && short.includes("lap:max-full:block"));
    assert.ok(notes.every((note) => attribute(note, "title") === "5.6 to 9.2 if he sits, also hurt"));
  });

  it("colors the chance by how good it is, and draws each kind of nothing with its words", () => {
    assert.deepEqual([0.9, 0.6, 0.3, 0.29].map((odds) => tone(hurt({ odds }))), ["great", "good", "fair", "poor"]);
    assert.deepEqual([0.9, 0.6, 0.3, 0.29].map((odds) => chanceTone(odds * 100)), ["great", "good", "fair", "poor"]);
    assert.deepEqual([OUT, EARLY, UNDER].map(tone), ["poor", "plain", "plain"]);
    assert.match(text(row(EARLY)), /Too early/);
    assert.match(text(row(OUT)), /\bOut\b/);
    assert.match(text(row(UNDER)), /No odds/);
    assert.match(attribute(chance(UNDER), "title")!, /7 or more points/);
    assert.match(text(row(hurt({ nextMan: null }))), /Not on the chart/);
  });

  it("stops grading a chance once his game has begun", () => {
    const begun = { lockedAt: "2026-12-25T01:15:00Z" };
    assert.equal(tone(hurt(begun)), "none");
    assert.equal(tone({ ...OUT, ...begun }), "none");
    assert.match(text(row(hurt(begun))), /76%/);
  });

  it("shows no gain for a next man without a number", () => {
    assert.match(text(row(hurt())), /\+3\.6/);
    for (const player of [NAMED, THIN]) assert.doesNotMatch(text(row(player)), /\+/);
  });

  it("says which one the panel is about, and whose player he is", () => {
    const button = (over = {}) => tags(row(hurt(), over), "button")[0];
    assert.equal(attribute(button({ selected: 1 }), "aria-current"), "true");
    assert.equal(attribute(button(), "aria-current"), null);
    const mine = { whose: (id: number) => (id === 1 ? "mine" : null) };
    assert.match(text(row(hurt(), mine)), /Chase Brown ?Yours/);
    assert.match(attribute(button(mine), "aria-label")!, /On your team\.$/);
    assert.match(attribute(button({ whose: () => "theirs" }), "aria-label")!, /On your opponent’s team\.$/);
    assert.match(attribute(button({ whose: (id: number) => (id === 2 ? "mine" : null) }), "aria-label")!, /Samaje Perine is on your team\.$/);
  });

  it("has a lamp a day under the day's own name, and none for a man already out", () => {
    const html = table([hurt({ practice: [day("2026-12-23", "NONE"), day("2026-12-24", "LIMITED")] }), OUT, hurt({ practice: [day("2026-12-24", "FULL")] })]);
    assert.match(text(html), /Practice by Wed Thu/);
    const [, both, out, one] = html.split("data-injury-row");
    const lamps = (part: string) => [...part.matchAll(/title="(\w+: [\w ]+)"/g)].map(([, said]) => said);
    assert.deepEqual(lamps(both), ["Wed: no practice", "Thu: limited practice"]);
    assert.deepEqual(lamps(out), []);
    assert.deepEqual(lamps(one), ["Wed: not on the report", "Thu: full practice"]);
  });
});

describe("the man already in for a starter", () => {
  const board = [{ playerId: 2, points: 7.9, usual: 5.6 }] as ProjectionRow[];

  it("has the board's number for the week, and one in for a starter still in doubt keeps his 'if'", () => {
    const [out, doubt] = settleNextMen([OUT, hurt()], board);
    assert.deepEqual([out.nextMan!.usual, out.nextMan!.ifHeSits], [5.6, 7.9]);
    assert.deepEqual(doubt, hurt());
  });

  it("is not a backup to add when the board doesn't rank him", () => {
    const free = { ...OUT, nextMan: { ...OUT.nextMan!, rosteredPct: 10 } };
    assert.equal(backupsToAdd([free], null).length, 1);
    assert.equal(backupsToAdd(settleNextMen([free], board), null).length, 1);
    assert.equal(backupsToAdd(settleNextMen([free], []), null).length, 0);
  });

  it("gets no number he didn't have", () => {
    const receiver = { ...NAMED, status: "OUT", reason: "OUT" } as const;
    assert.deepEqual(settleNextMen([receiver], [{ playerId: 3, points: 4, usual: 2 } as ProjectionRow]), [receiver]);
  });
});

describe("the open player", () => {
  // His line for the week is not his usual, or nothing below would show which of the two was drawn.
  const line = { points: 12.7, usual: 11.74, week: 16 } as ProjectionRow;
  const detail = (player: InjuredPlayer, week: ProjectionRow | "loading" | null = line) => render(InjuryPanel, { player, week, mine: false, standIn: null, nextIs: null });
  const here = (player: InjuredPlayer) => /data-current="true"[^>]*><span[^>]*>(\w+)</.exec(detail(player))?.[1] ?? null;

  it("calls a missed practice None, and keeps Out for a player ruled out of the game", () => {
    const missed = { practice: [day("2026-12-24", "NONE")] };
    assert.match(text(detail(hurt(missed))), /Thu None/);
    assert.doesNotMatch(text(detail(hurt(missed))), /\bOut\b/);
    assert.match(text(detail({ ...OUT, ...missed })), /Out on injured reserve .*Thu None/);
    // And a sliver of a bar, so a missed day is not a gap.
    assert.match(detail(hurt(missed)), /data-practice="none"[^>]*\bh-1\b/);
  });

  it("marks where he is now on the fork, and nowhere before his first practice", () => {
    assert.equal(here(hurt()), "Limited");
    assert.equal(here(hurt({ reason: "QUESTIONABLE", status: "QUESTIONABLE" })), "Limited");
    assert.equal(here(EARLY), null);
    assert.match(text(detail(EARLY)), /Full 97% Limited 76% None 12%/);
  });

  it("lights the figure where he is hurt, on both sides unless the report says which, and not at all for a rest day", () => {
    const spots = (injury: string | null) => [...detail(hurt({ injury })).matchAll(/data-spot="(\w+)" cx="([\d.]+)"/g)].map(([, part, x]) => `${part} ${x}`);
    assert.deepEqual(spots("Ankle"), ["ankle 39", "ankle 61"]);
    // His right is on the left of the drawing: he faces you.
    assert.deepEqual([spots("right Shoulder"), spots("Left Shoulder")], [["shoulder 30"], ["shoulder 70"]]);
    assert.deepEqual(spots("Concussion"), ["head 50"]);
    assert.deepEqual([spots("Not injury related - resting player"), spots(null)], [[], []]);
    assert.match(detail(hurt()), /role="img" aria-label="Ankle injury\. The drawing doesn’t say which side"/);
  });

  it("says what to do, that he is theirs, and who they have instead", () => {
    const panel = (over = {}) => text(render(InjuryPanel, { player: hurt(), week: line, mine: true, standIn: "Kyle Monangai is your best RB still to play.", nextIs: "Free in Sunday Table.", ...over }));
    assert.match(panel(), /About 2 in 10 players like him sit\. He’s on your team\. Kyle Monangai is your best RB still to play\./);
    assert.match(panel(), /Rostered in [^.]+\. He’s hurt too\. Free in Sunday Table\./);
    assert.match(panel({ player: OUT, standIn: null }), /He’s on your team\./);
    assert.doesNotMatch(panel({ mine: false, standIn: null, nextIs: null }), /your team|Monangai|Free in/);
  });

  it("says how many cases the three chances are counted from", () => {
    assert.match(text(detail(hurt())), /None 12% From 1,150 cases like his\./);
    assert.doesNotMatch(text(detail(OUT)), /Chance to play by/);
  });

  it("gives the week's own number if he plays, for one without odds too", () => {
    for (const player of [hurt(), UNDER]) assert.match(text(detail(player)), /If he plays 12\.7 usually 11\.7/);
    assert.match(text(detail(hurt(), { ...line, points: 11.74 })), /If he plays 11\.7 his usual/);
    assert.match(text(detail(hurt({ ifHePlays: null }))), /No projections in the playoffs/);
  });

  it("says what playing questionable costs in a sentence, never as a second number", () => {
    const questionable = { reason: "QUESTIONABLE", status: "QUESTIONABLE", ifHePlays: { usual: 11.74, points: 10.13 } } as const;
    const page = text(detail(hurt(questionable)));
    assert.match(page, /If he plays 12\.7 usually 11\.7 Questionable players who play score about 14% less\. His number doesn’t count that\./);
    assert.doesNotMatch(page, /10\.1/);
    assert.doesNotMatch(text(detail(hurt())), /14% less/);
  });

  it("falls back on his usual without the week's number, and calls it that", () => {
    assert.match(text(detail(hurt(), null)), /Usually scores 11\.7 We don’t have his number for this week\./);
    assert.doesNotMatch(text(detail(hurt(), null)), /If he plays/);
    assert.doesNotMatch(text(detail(hurt(), "loading")), /11\.7|12\.7/);
  });

  it("leads with who is in for a man who is out, and has no 'if he plays'", () => {
    const page = text(detail({ ...OUT, practice: [day("2026-12-24", "NONE")] }));
    assert.match(page, /Out on injured reserve In his place 9\.2 Samaje Perine up from 5\.6.* Thu None/);
    assert.doesNotMatch(page, /If he|Usually scores|12\.7/);
  });

  it("links the report it is about, in a new tab that cannot reach back", () => {
    const link = tags(detail(hurt()), "a")[0];
    assert.equal(attribute(link, "href"), hurt().reportUrl);
    assert.equal(attribute(link, "rel"), "noopener");
    assert.match(text(detail(hurt())), /Limited in practice with an ankle injury\. NFL\.com injury report , Thu, Dec 24/);
  });
});
