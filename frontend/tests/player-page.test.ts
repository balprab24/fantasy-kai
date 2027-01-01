/**
 * The player's page, rendered whole from real answers: `fixtures/player-page.json` is what the API sent
 * about Josh Jacobs for Week 16 of 2026, captured 2026-12-25 from a local copy of the database as it
 * stood on December 23, with his career trimmed to that season and the injuries to him and one man who
 * is out (Saquon Barkley).
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { attribute, render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";
import type {
  CareerResponse, GameWeek, GamelogResponse, InjuredPlayer, InjuryWeek, PlayerDetail, PlayerProjection, ProjectionRow, Reason,
} from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { PlayerWorkspace } = await import("../src/components/player/PlayerWorkspace.tsx");
const { InjuryPanel } = await import("../src/components/injuries/InjuryPanel.tsx");

interface Answers {
  player: PlayerDetail;
  projection: PlayerProjection;
  career: CareerResponse;
  gamelog: GamelogResponse;
  injuries: InjuryWeek;
}
const real = JSON.parse(readFileSync(new URL("./fixtures/player-page.json", import.meta.url), "utf8")) as Answers;
const row = real.projection.projection!;
const ID = real.player.id;
const HALF_PPR = 2;
const SEASON = 2026;

/** A question the API answered with an error. */
function failed(client: QueryClient, queryKey: unknown[]) {
  const query = client.getQueryCache().build(client, { queryKey });
  query.setState({ status: "error", error: new Error("500"), fetchStatus: "idle" });
}

function open(over: Partial<Answers> & { next?: PlayerProjection; listFailed?: boolean } = {}, query = ""): string {
  const { player, projection, career, gamelog, injuries, next, listFailed } = { next: undefined, listFailed: false, ...real, ...over };
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  client.setQueryData(["profiles"], [{ id: HALF_PPR, name: "Half PPR", preset: true }]);
  client.setQueryData(["player", ID], player);
  client.setQueryData(["projection", ID, HALF_PPR], projection);
  const after = injuries.players.find((p) => p.player.id === ID)?.nextMan;
  if (next && after) client.setQueryData(["projection", after.player.id, HALF_PPR], next);
  client.setQueryData(["career", ID, HALF_PPR], career);
  client.setQueryData(["gamelog", ID, HALF_PPR, SEASON], gamelog);
  if (!listFailed) client.setQueryData(["injuries", HALF_PPR], injuries);
  else failed(client, ["injuries", HALF_PPR]);
  // Green Bay had Week 11 off; every other week it played.
  for (let week = 1; week < 20; week++) {
    const team = (name: string) => ({ team: name });
    const games = [{ away: team(week === 11 ? "DAL" : "GB"), home: team("CHI") }];
    client.setQueryData(["games", SEASON, week], { season: SEASON, week, games } as unknown as GameWeek);
  }
  visit(`/players/${ID}`, query);
  const html = render(
    () => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(PlayerWorkspace, { playerId: ID }))),
    {},
  );
  client.clear();
  return html;
}
const healthy: InjuryWeek = { ...real.injuries, players: [] };
const withRow = (over: Partial<ProjectionRow>): PlayerProjection => ({ ...real.projection, projection: { ...row, ...over } });

describe("a hurt player's page", () => {
  const page = text(open());

  it("leads with his name, his game and the chance he plays", () => {
    assert.match(page, /Josh Jacobs RB Running back , Packers\. At the Bears, Friday 1:00 PM ET \. On 92% of teams\. 70 % chance he plays, as it stands/);
    assert.equal(tags(open(), "h1").length, 1);
    assert.equal(attribute(tags(open(), "h1")[0], "id"), "player-name", "the overlay is named by it");
  });

  it("shows why his number moved, adding up to it", () => {
    assert.match(page, /Why 12\.3 What he usually scores Recent games count most 13\.0 Betting line The Packers should score 23, against 25 lately −0\.7 If he plays 12\.3/);
    assert.match(page, /Half a point a catch\. Change scoring/);
  });

  it("gives his odds after each kind of last practice, and who plays if he sits", () => {
    assert.match(page, /from 442 cases like his: Full 96% Limited 70% where he is now None 7%/);
    assert.match(page, /If he sits, it’s Chris Brooks\. He’s on 2% of teams\. Usually 4\.5 If he starts 8\.3/);
    assert.match(page, /Reports Limited in practice with a finger injury\. NFL\.com injury report , Wed, Dec 23/);
  });

  it("shows every week of his season: points and snaps, a game he missed, the bye", () => {
    assert.match(page, /Week 6 Out Week 7 17\.6 points 52%/);
    assert.match(page, /Week 10 Out Week 11 Bye Week 12 Out/);
    assert.doesNotMatch(page, /Week 16 (Out|Bye|No game)/);
  });
});

describe("a player who is out", () => {
  const jacobs = real.injuries.players.find((p) => p.player.id === ID)!;
  const barkley = real.injuries.players.find((p) => p.player.id !== ID)!;
  const out: InjuredPlayer = { ...barkley, player: jacobs.player };
  const list = (player: InjuredPlayer): InjuryWeek => ({ ...healthy, players: [player] });
  /** Tank Bigsby as the board had him: what he usually scores, the line, and Barkley's work. */
  const line = { ...row.reasons![0], points: -0.59 } as Reason;
  const work: Reason = {
    signal: "TEAMMATE", points: 2.76, skipped: null, inputs: { playerId: ID, name: "Josh Jacobs", position: "RB", status: "RESERVE" },
  };
  const bigsby = withRow({ playerId: out.nextMan!.player.id, name: "Tank Bigsby", points: 5.85, usual: 3.68, other: 0, reasons: [line, work] });
  const page = text(open({ injuries: list(out), next: bigsby }));

  it("leads with who is in for him, and that man's own points for the week", () => {
    assert.match(page, /Out on injured reserve In his place, Tank Bigsby He’s on 9% of teams\. What he usually scores Recent games count most 3\.7/);
    assert.match(page, /Betting line .* −0\.6 More work Josh Jacobs is on injured reserve \+2\.8 .*Week 16 5\.8/);
    assert.match(page, /Will he play\? .*No\. On injured reserve with a neck injury\./);
  });

  it("has no number of his own: no why, no if", () => {
    assert.doesNotMatch(page, /Why \d|If he plays|If he sits|12\.3/);
    assert.match(text(open()), /Why 12\.3 .*If he plays 12\.3/, "the man in doubt has both, or this proves nothing");
  });

  it("says when the extra work isn't in the number", () => {
    assert.doesNotMatch(page, /extra work/);
    const without = { ...bigsby, projection: { ...bigsby.projection!, points: 3.09, reasons: [line] } };
    assert.match(text(open({ injuries: list(out), next: without })), /Week 16 3\.1 The extra work isn’t counted yet\./);
    // His quarterback being out is a teammate's absence too, and gives him no more work.
    const passer = { ...work, points: -0.4, inputs: { ...work.inputs!, position: "QB" } } as Reason;
    const receiver = { ...without, projection: { ...without.projection, position: "WR" as const, reasons: [passer] } };
    const unsaid = { ...out, nextMan: { ...out.nextMan!, ifHeSits: null } };
    assert.match(text(open({ injuries: list(unsaid), next: receiver })), /worth to a backup receiver, so it isn’t counted\./);
  });

  it("takes the week's roster for it when the injury list doesn't have him", () => {
    const reserve = withRow({ availability: { ...row.availability, status: "RESERVE" } });
    const quiet = text(open({ injuries: healthy, projection: reserve }));
    assert.match(quiet, /Out on injured reserve In his place We only look up who is next for players who usually score 7 or more points/);
    assert.match(quiet, /Will he play\? No\. On injured reserve\./);
    assert.doesNotMatch(quiet, /Why \d|If he plays|12\.3/);
    // Last week's line says how he was listed last week.
    assert.match(text(open({ injuries: healthy, projection: { ...reserve, state: "STALE" } })), /Why 12\.3/);
  });

  it("doesn't take Sleeper's word alone", () => {
    const said = (over: Partial<ProjectionRow>) => text(open({ injuries: healthy, projection: withRow({ outOnSleeper: true, ...over }) }));
    assert.match(said({ rank: 20 }), /Sleeper has him Out\. It isn’t official yet, and it can be last week’s news\. .*Why 12\.3/);
    // His team's report for this week is in without him, so it can't be last week's, and it costs him his place.
    assert.match(said({ rank: null }), /Sleeper has him Out\. It isn’t official yet, but we don’t rank him\. .*Why 12\.3 .*If he plays 12\.3/);
    // A quarterback behind another has no place for that reason, whatever Sleeper says.
    assert.match(said({ rank: null, starter: { playerId: 1, name: "The Starter" } }), /He isn’t expected to start\. .*it can be last week’s news\./);
  });

  it("names him without a number when he has none", () => {
    const none = { ...bigsby, state: "NO_HISTORY" as const, projection: null };
    assert.match(text(open({ injuries: list(out), next: none })), /In his place, Tank Bigsby He’s on 9% of teams\. We have no number for him this week\./);
  });

  it("says so when the depth chart names nobody", () => {
    assert.match(text(open({ injuries: list({ ...out, nextMan: null }) })), /In his place His team’s depth chart doesn’t say who is next\./);
  });
});

describe("a hurt player with no game status", () => {
  /** Joe Burrow's call for Week 16, as the API sent it on 2026-12-26, under this page's player. */
  const cleared: InjuredPlayer = {
    ...real.injuries.players.find((p) => p.player.id === ID)!,
    injury: "Ribs", status: "CLEARED", reason: "CLEARED", odds: 0.9734754024030832, cases: 4411, afterPractice: null,
    practice: [{ seenOn: "2026-12-26", injury: "Ribs", practice: "LIMITED", status: null }],
  };
  const page = (over: Partial<InjuredPlayer> = {}) => text(open({ injuries: { ...healthy, players: [{ ...cleared, ...over }] } }));

  it("has his chance in the sentence, because it isn't under his name", () => {
    assert.match(
      page(),
      /Will he play\? .*97% chance he plays, cleared by his team\. He practiced and his team gave him no game status, from 4,411 cases since 2015\./,
    );
    assert.doesNotMatch(open({ injuries: { ...healthy, players: [cleared] } }), /\/bulb\//);
    assert.match(page(), /Week 16 12\.3/, "he is expected to play, so his number has no if");
  });

  it("has the chance Injuries gives him, to the percent and the word", () => {
    for (const over of [{}, { odds: 0.965 }, { odds: 0.9649 }, { lockedAt: "2026-12-26T21:30:00Z" }]) {
      const card = text(render(InjuryPanel, { player: { ...cleared, ...over }, week: null, mine: false, standIn: null, nextIs: null }));
      const [, percent, words] = /(\d+) % (chance he [a-z ,]+?) (?=[A-Z])/.exec(card)!;
      assert.ok(page(over).includes(`${percent}% ${words}. He practiced`), `${percent}% ${words}`);
    }
  });

  it("is the only one with it there: a man who may sit has it once, under his name", () => {
    const doubtful = page({ status: "DOUBTFUL", reason: "DOUBTFUL", odds: 0.02, cases: 277 });
    assert.equal(doubtful.match(/chance he plays/g)?.length, 1);
    assert.match(doubtful, /From 277 other doubtful players since 2015\./);
  });
});

describe("a healthy player's page", () => {
  it("has no bulb and nothing new to say about whether he plays", () => {
    const html = open({ injuries: healthy });
    assert.doesNotMatch(html, /\/bulb\//);
    assert.match(open(), /\/bulb\//, "the hurt player's has one, or this proves nothing");
    assert.match(text(html), /Will he play\? Nothing new\. He isn’t on this week’s injury list\./);
    assert.match(text(html), /Week 16 12\.3 Half a point/);
    assert.doesNotMatch(text(html), /Reports|If he sits|If he plays/);
  });

  it("says how he is being used and how well he is playing, with what changed", () => {
    // Tony Pollard's own, from the API on 2026-12-26.
    const reasons: Reason[] = [
      {
        signal: "ROLE", points: 2.65, skipped: null,
        inputs: { snapShare: 0.8012, typicalSnapShare: 0.6435, snapChange: 0.1684, chancesRatio: 0.9893 },
      },
      { signal: "EPA", points: -0.33, skipped: null, inputs: { perPlay: -0.0401, typical: 0.0224 } },
    ];
    const page = text(open({ injuries: healthy, projection: withRow({ usual: 15.66, reasons, other: 0, points: 17.98 }) }));
    assert.match(
      page,
      /Why 18\.0 .* 15\.7 How he’s being used His snap share is up 17 percentage points in his last two games\. On the field for 80% of the snaps lately, more than the average running back who scores like him \+2\.6/,
    );
    assert.match(page, /How well he’s playing He’s costing his team 0\.04 points a play, worse than the average running back who scores like him −0\.3/);
  });

  it("says nothing about the week changes his number when nothing does", () => {
    const page = text(open({ injuries: healthy, projection: withRow({ reasons: [], usual: row.points, other: 0 }) }));
    assert.match(page, /Nothing new Nothing about this week changes his number\. Week 16 12\.3/);
  });

  it("claims no reasons on an API that hasn't counted the week", () => {
    const { usual, reasons, other, ...old } = row;
    assert.ok(usual && reasons && other !== undefined, "the fixture has lost what this leaves out");
    const page = text(open({ injuries: healthy, projection: { ...real.projection, signalsAsOf: null, projection: old } }));
    assert.match(page, /Not counted yet The betting line, the weather, injuries, how he’s being used and how well he’s playing\./);
    assert.doesNotMatch(page, /Nothing new Nothing about/);
  });

  it("names the quarterback who starts ahead of him", () => {
    const page = text(open({ injuries: healthy, projection: withRow({ rank: null, starter: { playerId: 1, name: "The Starter" } }) }));
    assert.match(page, /He isn’t expected to start\. The Starter is, for the Packers\./);
    assert.match(page, /If he plays 12\.3/);
  });
});

describe("what the page doesn't know", () => {
  it("isn't that he is healthy: the injury list didn't load, or isn't made yet", () => {
    const lost = text(open({ listFailed: true }));
    assert.match(lost, /Will he play\? This week’s injuries didn’t load, so we can’t say\./);
    const early = text(open({ injuries: { ...healthy, updatedAt: null } }));
    assert.match(early, /Will he play\? This week’s injuries aren’t in yet\./);
    for (const page of [lost, early]) assert.doesNotMatch(page, /Nothing new\. He isn’t/);
  });

  it("isn't last week's game or status, when his line is still last week's", () => {
    const old = withRow({ week: 15, opponent: "MIA", home: true, availability: { ...row.availability, status: "QUESTIONABLE" } });
    const page = text(open({ injuries: healthy, projection: { ...old, state: "STALE" } }));
    assert.match(page, /Running back , Packers\. .*Will he play\? Nothing new\./);
    assert.match(page, /Week 15 12\.3 These are his Week 15 points\. This week’s aren’t out yet\./);
    assert.doesNotMatch(page, /Dolphins, |Home to|Listed as questionable|If he plays/);
  });
});

describe("the season's lamps in the playoffs", () => {
  it("stop at Week 18", () => {
    const page = text(open({ injuries: { ...healthy, week: 21 } }));
    assert.match(page, /Week 18 Out/);
    assert.doesNotMatch(page, /Week (19|20) (Out|Bye|No game)/);
  });

  it("stop at his last game for a player who has moved since", () => {
    assert.doesNotMatch(text(open({ player: { ...real.player, team: "DAL" }, injuries: { ...healthy, week: 18 } })), /Week 1[67] (Out|Bye|No game)/);
    assert.match(text(open({ injuries: { ...healthy, week: 18 } })), /Week 17 Out/);
  });
});

describe("a week with no number for him", () => {
  it("says why, and keeps his season", () => {
    const page = text(open({ injuries: healthy, projection: { ...real.projection, state: "BYE", projection: null } }));
    assert.match(page, /His team has the week off\./);
    assert.doesNotMatch(page, /Why \d/);
    assert.match(page, /His season .*81\.1/);
  });
});

describe("the tabs", () => {
  const chosen = (query: string, over: Partial<Answers> = {}) =>
    tags(open(over, query), "button").filter((t) => attribute(t, "role") === "tab" && attribute(t, "aria-selected") === "true")
      .map((t) => /-tab-(\w+)$/.exec(attribute(t, "id") ?? "")?.[1]);

  it("open the one the address names, as the old page's sections did, and the game log without one", () => {
    assert.deepEqual(chosen(""), ["log"]);
    for (const tab of ["log", "performance", "career", "scoring"]) assert.deepEqual(chosen(`tab=${tab}`), [tab]);
    assert.deepEqual(chosen("tab=bogus"), ["log"]);
  });

  it("leave out the ones a position without points has nothing for", () => {
    const kicker = { player: { ...real.player, position: "K" } } as Partial<Answers>;
    assert.deepEqual(chosen("tab=scoring", kicker), ["log"]);
    const page = text(open(kicker));
    assert.match(page, /His numbers are here as recorded, without points or places\./);
    assert.doesNotMatch(page, /Why \d|Will he play|Change scoring/);
  });
});
