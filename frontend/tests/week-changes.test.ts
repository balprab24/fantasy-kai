/**
 * What moved a player, in figures and in words (lib/weekChanges.ts). The rows are the shapes the API
 * sent for Week 16 of 2026: Saquon Barkley's reasons captured 2026-12-25 from a local copy of the database, and
 * everybody's role and play 2026-12-26 from a scratch copy after one full pull (Half PPR, week-signals-v2).
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import "./support/components.ts";
import { easternTime } from "../src/lib/kickoff.ts";
import type { InjuredPlayer, ProjectionBoard, ProjectionRow, Reason, RoleInputs } from "../src/lib/types.ts";

const {
  COUNTED, COUNTED_FIRST, biggestReason, changeOf, changesOf, mayNotPlay, movedBy, nothingNew, printed, rowStatus, signed, statusMark,
  usualOf, weekWords, whyRows,
} = await import("../src/lib/weekChanges.ts");

const { page: { content: [burrow, gibbs] } } = JSON.parse(
  readFileSync(new URL("./fixtures/projection-board-week-counted.json", import.meta.url), "utf8"),
) as ProjectionBoard;

const line: Reason = { signal: "LINE", points: -1.22, skipped: null, inputs: { teamPoints: 14.25, recentTeamPoints: 19.78 } };
const weather: Reason = {
  signal: "WEATHER", points: -0.13, skipped: null,
  inputs: { temp: 50, wind: 15, rainChance: 99, issuedAt: "2026-12-24T05:15:00Z" },
};
const passer: Reason = {
  signal: "TEAMMATE", points: -0.12, skipped: null, inputs: { playerId: 9, name: "Joe Milton III", position: "QB", status: "RESERVE" },
};
const barkley: ProjectionRow = {
  ...gibbs, playerId: 1110, name: "Saquon Barkley", team: "PHI", opponent: "HOU", home: true,
  points: 8.3, usual: 9.78, reasons: [line, weather, passer], other: -0.01,
};
const hurt = (over: Partial<InjuredPlayer>) => ({ reason: "PRACTICE", odds: 0.65, lockedAt: null, status: "QUESTIONABLE", ...over }) as InjuredPlayer;

describe("a row's columns", () => {
  it("put a first game back and a missing teammate in one", () => {
    const back: Reason = { signal: "BACK", points: -1.5, skipped: null, inputs: { missedWeek: 15, status: "OUT" } };
    const { line: betting, injuries } = changesOf({ ...barkley, reasons: [line, back, passer] });
    assert.deepEqual(betting, { points: -1.22, why: "The Eagles should score 14, against 20 lately" });
    assert.ok(injuries && "points" in injuries);
    assert.equal(signed(injuries.points), "−1.6");
    assert.equal(injuries.why, "He missed Week 15 hurt. Joe Milton III is on injured reserve", "both, because the figure is both");
  });

  it("keep his role and his own play apart, each with what it was made from", () => {
    const { usage, play } = changesOf(gibbs);
    assert.ok(usage && "points" in usage && play && "points" in play);
    assert.deepEqual([usage.points, play.points], [-5.81, 0.1]);
    assert.match(usage.why, /^The average running back would score 28% less with his chances\. On the field for 74%/);
    assert.match(play.why, /^He’s adding 0\.11 points a play/);
  });

  it("tell a reason that wasn't counted from one that moved nothing", () => {
    const { weather: roof, injuries, play } = changesOf(burrow);
    assert.deepEqual(roof, { skipped: "Nobody has said if the roof will be open" });
    assert.equal(injuries, null);
    assert.equal(play, null);
    const waiting: Reason = { signal: "ROLE", points: null, skipped: "GAMES_UNKNOWN", inputs: null };
    assert.deepEqual(changesOf({ ...gibbs, reasons: [waiting] }).usage, { skipped: "We don’t have the numbers for all of his games yet" });
  });

  it("are empty, and the points are the usual ones, on an API from before the week was counted", () => {
    const { usual, reasons, other, starter, ...old } = gibbs;
    assert.ok(usual && reasons && other !== undefined && starter === null, "the fixture has lost what this leaves out");
    assert.equal(usualOf(old), old.points);
    assert.equal(changeOf(old), 0);
    assert.deepEqual(changesOf(old), { line: null, weather: null, injuries: null, usage: null, play: null });
  });

  it("take the change off the two figures on screen", () => {
    // 9.75 and 8.34 are 1.41 apart; the page shows 9.8 and 8.3, which are 1.5.
    assert.equal(changeOf({ ...barkley, usual: 9.76, points: 8.34 }), -1.5);
  });
});

describe("the biggest reason", () => {
  it("is whichever moved him most, up or down, by the figure that is printed", () => {
    assert.deepEqual(biggestReason(gibbs)?.label, "Usage");
    assert.equal(biggestReason(burrow)?.label, "Betting line");
    assert.match(biggestReason(gibbs)!.why, /^The average running back would score 28% less/);
  });

  it("is nobody's when nothing prints as more than 0.0, or it wasn't counted", () => {
    assert.equal(biggestReason({ ...gibbs, reasons: [] }), null);
    assert.equal(biggestReason({ ...gibbs, reasons: [{ ...line, points: 0.04 }] }), null);
    assert.equal(biggestReason({ ...gibbs, reasons: [{ signal: "ROLE", points: null, skipped: "GAMES_UNKNOWN", inputs: null }] }), null);
  });
});

describe("the words beside the opponent", () => {
  const healthy = { ...gibbs, locked: false, outOnSleeper: false };

  it("give the odds the injuries page gives", () => {
    assert.equal(rowStatus(healthy, hurt({})), "65% to play");
    assert.equal(rowStatus(healthy, hurt({ status: "OUT", reason: "OUT", odds: 0 })), "Out");
    assert.equal(rowStatus(healthy, hurt({ status: "RESERVE", reason: "LOW_USUAL", odds: null })), "Out", "too little for odds, and out");
    assert.equal(rowStatus(healthy, hurt({ reason: "NO_PRACTICE", odds: null })), "Hurt, no odds yet");
  });

  it("say nothing about a healthy man, or one cleared to play", () => {
    assert.equal(rowStatus(healthy, undefined), null);
    assert.equal(rowStatus(healthy, hurt({ reason: "CLEARED", odds: 0.99 })), null);
  });

  it("put a game that has started, and Sleeper's Out, before the odds", () => {
    assert.equal(rowStatus({ ...healthy, locked: true }, hurt({})), "Kicked off");
    assert.equal(rowStatus({ ...healthy, outOnSleeper: true }, hurt({})), "Out on Sleeper");
    assert.match(weekWords({ ...healthy, outOnSleeper: true }, 1, "Out on Sleeper"), /Out on Sleeper, not official yet/);
  });
});

describe("the mark beside his name", () => {
  const healthy = { ...gibbs, locked: false, outOnSleeper: false };

  it("is short, and has the whole of it for a pointer", () => {
    assert.deepEqual(statusMark(healthy, hurt({})), { short: "65%", words: "65% chance he plays" });
    assert.deepEqual(statusMark(healthy, hurt({ reason: "NO_PRACTICE", odds: null })), { short: "Hurt", words: "Hurt, no odds yet" });
    assert.deepEqual(statusMark({ ...healthy, outOnSleeper: true }, undefined), { short: "Out on Sleeper", words: "Out on Sleeper" });
    assert.deepEqual(statusMark({ ...healthy, availability: { ...healthy.availability, status: "DOUBTFUL" } }, undefined), { short: "Doubtful", words: "Doubtful" });
  });

  it("goes once his game has begun, and is never on a healthy man", () => {
    assert.equal(statusMark({ ...healthy, locked: true }, hurt({})), null);
    assert.equal(statusMark(healthy, undefined), null);
  });
});

describe("a row said out loud", () => {
  it("has every figure on it, and why one is missing", () => {
    assert.equal(
      weekWords(burrow, 4, "67% to play"),
      `4, Joe Burrow, QB, Bengals at Colts. kicks off ${easternTime(burrow.kickoff!)}. 67% to play. ${burrow.points.toFixed(1)} points, usually 20.3. ` +
        "betting line +2.5. weather not counted: nobody has said if the roof will be open. how he’s being used +0.2",
    );
  });

  it("says a game that has begun, and one with no time yet, in place of a kickoff", () => {
    assert.match(weekWords({ ...gibbs, locked: true }, 1, "Kicked off"), /^1, Jahmyr Gibbs, RB, Lions vs Giants\. Kicked off\. 21\.5 points/);
    assert.match(weekWords({ ...gibbs, locked: false, kickoff: null }, 1, null), /Lions vs Giants\. kickoff time to be decided\. 21/);
  });
});

describe("why his number is what it is", () => {
  const sum = (rows: ReturnType<typeof whyRows>) =>
    printed(rows.reduce((total, r) => total + (r.figure === "–" ? 0 : Number(r.figure.replace("−", "-"))), 0));

  it("says each reason with its sign, and adds up to the points on screen", () => {
    const rows = whyRows(barkley);
    assert.deepEqual(rows.map((r) => [r.label, r.reason, r.figure]), [
      ["What he usually scores", "Recent games count most", "9.8"],
      ["Betting line", "The Eagles should score 14, against 20 lately", "−1.2"],
      ["Weather", "99% chance of rain, 50°, 15 mph wind", "−0.1"],
      ["Backup quarterback", "Joe Milton III is on injured reserve", "−0.1"],
      ["Rounding", "Each part is rounded to a tenth", "−0.1"],
    ]);
    assert.equal(sum(rows), 8.3);
  });

  it("adds up whatever the hundredths were", () => {
    for (let usual = 5; usual < 6; usual += 0.03) {
      for (const [a, b] of [[0.04, 0.04], [-0.05, -0.06], [1.449, -0.351], [0.349, 0.349]]) {
        const row: ProjectionRow = { ...barkley, usual, reasons: [{ ...line, points: a }, { ...weather, points: b }] as Reason[], points: usual + a + b };
        assert.equal(sum(whyRows(row)), printed(row.points), `${usual} ${a} ${b}`);
      }
    }
  });

  it("starts each piece of the beam where the last one ended", () => {
    const [usual, first, second] = whyRows(barkley);
    assert.deepEqual([usual.from, usual.to], [0, 9.78]);
    assert.equal(first.from, 9.78);
    assert.equal(second.from, first.to);
    assert.deepEqual([usual.kind, first.kind], ["usual", "lost"]);
  });

  it("says why a reason wasn't counted, and draws no beam for it", () => {
    const roof = whyRows(burrow).find((r) => r.label === "Weather");
    assert.equal(roof?.reason, "Nobody has said if the roof will be open, so it isn’t counted");
    assert.deepEqual([roof?.figure, roof?.from], ["–", null]);
  });

  it("names a teammate for what his absence does", () => {
    const out = (row: Partial<ProjectionRow>, position: string) =>
      whyRows({ ...barkley, ...row, reasons: [{ ...passer, inputs: { ...passer.inputs!, position } } as Reason] })[1].label;
    assert.equal(out({ position: "RB" }, "RB"), "More work");
    assert.equal(out({ position: "QB" }, "QB"), "He starts");
    assert.equal(out({ position: "WR" }, "QB"), "Backup quarterback");
  });

  it("says each of his six reasons, in the order the API counts them", () => {
    // Trevor Lawrence's, which has all six kinds but a teammate.
    const reasons: Reason[] = [
      { signal: "LINE", points: 2.31, skipped: null, inputs: { teamPoints: 29.5, recentTeamPoints: 24.45 } },
      { signal: "WEATHER", points: null, skipped: "ROOF_UNKNOWN", inputs: null },
      { signal: "BACK", points: -2.1, skipped: null, inputs: { missedWeek: 15, status: "OUT" } },
      { signal: "ROLE", points: 0.93, skipped: null, inputs: { snapShare: null, typicalSnapShare: null, snapChange: null, chancesRatio: 1.1898 } },
      { signal: "EPA", points: 0.13, skipped: null, inputs: { perPlay: 0.0837, typical: 0.0506 } },
    ];
    const rows = whyRows({ ...burrow, team: "JAX", usual: 15.99, points: 17.26, reasons, other: 0 });
    assert.deepEqual(rows.map((r) => [r.label, r.reason, r.figure]), [
      ["What he usually scores", "Recent games count most", "16.0"],
      ["Betting line", "The Jaguars should score 30, against 24 lately", "+2.3"],
      ["Weather", "Nobody has said if the roof will be open, so it isn’t counted", "–"],
      ["First game back", "He missed Week 15 hurt", "−2.1"],
      ["How he’s being used", "The average quarterback would score 19% more with his chances", "+0.9"],
      ["How well he’s playing", "He’s adding 0.08 points a play to his team’s score, better than the average quarterback who scores like him", "+0.1"],
      ["Rounding", "Each part is rounded to a tenth", "+0.1"],
    ]);
    assert.equal(sum(rows), 17.3);
  });

  it("never says a team's points are the same as lately when they moved him", () => {
    const close: Reason = { ...line, points: 0.3, inputs: { teamPoints: 24.4, recentTeamPoints: 23.6 } } as Reason;
    assert.equal(whyRows({ ...barkley, reasons: [close] })[1].reason, "The Eagles should score 24, a little more than lately");
  });
});

describe("whether he plays is a question", () => {
  it("for a hurt man, not a cleared one, and by his game status when the list didn't load", () => {
    assert.equal(mayNotPlay(gibbs, undefined), false);
    assert.equal(mayNotPlay(gibbs, hurt({})), true);
    assert.equal(mayNotPlay(gibbs, hurt({ reason: "CLEARED", odds: 0.99, status: null })), false);
    assert.equal(mayNotPlay({ ...gibbs, availability: { ...gibbs.availability, status: "QUESTIONABLE" } }, undefined), true);
    assert.equal(nothingNew({ ...gibbs, reasons: [] }), true);
    assert.equal(nothingNew(gibbs), false);
  });
});

describe("how he's being used", () => {
  const role = (row: ProjectionRow, points: number, inputs: RoleInputs) => {
    const reasons: Reason[] = [{ signal: "ROLE", points, skipped: null, inputs }];
    return { says: whyRows({ ...row, reasons })[1].reason, short: movedBy({ ...row, reasons }) };
  };
  const back = { ...gibbs, position: "RB" as const };

  it("says what changed, the biggest first, and never more than two things", () => {
    // Tony Pollard, all but nothing to say about his chances.
    const pollard = role(back, 2.65, { snapShare: 0.8012, typicalSnapShare: 0.6435, snapChange: 0.1684, chancesRatio: 0.9893 });
    assert.equal(
      pollard.says,
      "His snap share is up 17 percentage points in his last two games. " +
        "On the field for 80% of the snaps lately, more than the average running back who scores like him",
    );
    assert.equal(pollard.short, "How he’s being used +2.6 (snap share up)");
    // Chuba Hubbard, where all three point the same way: the smallest is left out.
    const hubbard = role(back, -3.08, { snapShare: 0.773, typicalSnapShare: 0.869, snapChange: -0.055, chancesRatio: 0.8 });
    assert.equal(
      hubbard.says,
      "The average running back would score 20% less with his chances. " +
        "On the field for 77% of the snaps lately, less than the average running back who scores like him",
    );
    assert.equal(hubbard.short, "How he’s being used −3.1 (chances low for his points)");
  });

  it("names nothing that points the other way", () => {
    // Bijan Robinson: he plays more than most who score like him, and it still cost him points.
    const robinson = role(back, -0.24, { snapShare: 0.7383, typicalSnapShare: 0.6463, snapChange: -0.1492, chancesRatio: 1.0445 });
    assert.equal(robinson.says, "His snap share is down 15 percentage points in his last two games");
    assert.equal(robinson.short, "How he’s being used −0.2 (snap share down)");
  });

  it("leaves a second cause out when it is too small to name", () => {
    const jefferson = { ...gibbs, position: "WR" as const };
    const inputs = { snapShare: 0.899, typicalSnapShare: 0.844, snapChange: 0.066, chancesRatio: 1.169 };
    assert.equal(
      role(jefferson, 1.66, inputs).says,
      "The average wide receiver would score 17% more with his chances. His snap share is up 7 percentage points in his last two games",
    );
    assert.equal(
      role(jefferson, 1.66, { ...inputs, typicalSnapShare: 0.88, snapChange: 0.02 }).says,
      "The average wide receiver would score 17% more with his chances",
    );
  });

  it("reads right at one point, for a quarterback, and for a man nobody plays more than", () => {
    assert.equal(
      role(back, 0.2, { snapShare: 0.5, typicalSnapShare: 0.5, snapChange: 0.012, chancesRatio: 1 }).says,
      "His snap share is up 1 percentage point in his last two games",
    );
    // A quarterback takes every snap, so the API sends only his chances (Fernando Mendoza).
    assert.equal(
      role({ ...gibbs, position: "QB" }, -1.66, { snapShare: null, typicalSnapShare: null, snapChange: null, chancesRatio: 0.731 }).says,
      "The average quarterback would score 27% less with his chances",
    );
    // What men who score like him usually play is a straight line, and at the top it passes every snap there is.
    const top = role(back, -2, { snapShare: 0.95, typicalSnapShare: 1.06, snapChange: 0, chancesRatio: 1 }).says;
    assert.equal(top, "On the field for 95% of the snaps lately, less than the average running back who scores like him");
    assert.doesNotMatch(top, /106/);
  });

  it("claims no cause when none of them points the way his points went", () => {
    // A member's own rules can pay for something the inputs don't show, and then the sign is all we know.
    const odd = role(back, 0.4, { snapShare: 0.6, typicalSnapShare: 0.7, snapChange: -0.02, chancesRatio: 0.98 });
    assert.equal(odd.says, "From his snaps and his chances lately");
    assert.equal(odd.short, "How he’s being used +0.4");
  });
});

describe("how well he's playing", () => {
  const play = (position: ProjectionRow["position"], points: number, perPlay: number, typical: number) =>
    whyRows({ ...gibbs, position, reasons: [{ signal: "EPA", points, skipped: null, inputs: { perPlay, typical } }] })[1].reason;

  it("says what a play is worth to his team, and against whom that is good or bad", () => {
    assert.equal(play("RB", 0.62, 0.179, 0.071), "He’s adding 0.18 points a play to his team’s score, better than the average running back who scores like him");
    // Adding points and still behind his kind (Justin Jefferson): the first half must not say he costs his team.
    assert.equal(play("WR", -0.51, 0.023, 0.318), "He’s adding 0.02 points a play to his team’s score, worse than the average wide receiver who scores like him");
    assert.equal(play("RB", -0.44, -0.081, 0.023), "He’s costing his team 0.08 points a play, worse than the average running back who scores like him");
    assert.equal(play("TE", 0.1, 0.004, -0.05), "His plays come out even for his team, better than the average tight end who scores like him");
  });
});

describe("what moved him, in one line", () => {
  it("has every change that prints, in the API's order, and says the name once", () => {
    assert.equal(movedBy(burrow), "Betting line +2.5, how he’s being used +0.2 (chances high for his points)");
    assert.equal(movedBy(gibbs), "How he’s being used −5.8 (chances low for his points), how well he’s playing +0.1");
    assert.equal(movedBy(barkley), "Betting line −1.2, weather −0.1, backup quarterback −0.1");
  });

  it("says nothing new when no change would print, and what we wait for when one could still come", () => {
    const faint: Reason = { ...line, points: 0.04 };
    assert.equal(movedBy({ ...gibbs, reasons: [] }), "Nothing new");
    assert.equal(movedBy({ ...gibbs, reasons: [faint] }), "Nothing new");
    const roof: Reason = { signal: "WEATHER", points: null, skipped: "ROOF_UNKNOWN", inputs: null };
    assert.equal(movedBy({ ...gibbs, reasons: [faint, roof] }), "Nobody has said if the roof will be open");
    const { reasons, ...old } = gibbs;
    assert.ok(reasons);
    assert.equal(movedBy(old), "Nothing new");
  });

  it("names the tenth that rounding left, where his usual and his points are beside it", () => {
    // Antonio Williams, Week 16 of 2026: 8.8 − 1.0 − 1.1 + 0.1 is 6.8, and he is due 6.9.
    const williams: ProjectionRow = {
      ...gibbs, position: "WR", usual: 8.85, points: 6.87,
      reasons: [
        { ...line, points: -0.98 },
        { signal: "ROLE", points: -1.14, skipped: null, inputs: { snapShare: 0.68, typicalSnapShare: 0.72, snapChange: -0.17, chancesRatio: 0.82 } },
        { signal: "EPA", points: 0.13, skipped: null, inputs: { perPlay: 0.4, typical: 0.23 } },
      ],
    };
    const moved = "Betting line −1.0, how he’s being used −1.1 (chances low for his points), how well he’s playing +0.1";
    assert.equal(movedBy(williams), moved);
    assert.equal(movedBy(williams, true), `${moved}, rounding +0.1`);
    assert.equal(movedBy(gibbs, true), movedBy(gibbs), "and nothing when they add up");
  });
});

describe("the list of what the points count", () => {
  it("is all six kinds, and reads the same at the start of a sentence", () => {
    assert.equal(COUNTED, "the betting line, the weather, injuries, how he’s being used and how well he’s playing");
    assert.equal(COUNTED_FIRST, "The betting line, the weather, injuries, how he’s being used and how well he’s playing");
  });
});
