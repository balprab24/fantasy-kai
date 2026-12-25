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
  CareerResponse, GameWeek, GamelogResponse, InjuryWeek, PlayerDetail, PlayerProjection, ProjectionRow,
} from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { PlayerWorkspace } = await import("../src/components/player/PlayerWorkspace.tsx");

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

function open(over: Partial<Answers> = {}, query = ""): string {
  const { player, projection, career, gamelog, injuries } = { ...real, ...over };
  const client = new QueryClient();
  client.setQueryData(["profiles"], [{ id: HALF_PPR, name: "Half PPR", preset: true }]);
  client.setQueryData(["player", ID], player);
  client.setQueryData(["projection", ID, HALF_PPR], projection);
  client.setQueryData(["career", ID, HALF_PPR], career);
  client.setQueryData(["gamelog", ID, HALF_PPR, SEASON], gamelog);
  client.setQueryData(["injuries", HALF_PPR], injuries);
  // Green Bay had Week 11 off; every other week it played.
  for (let week = 1; week < 16; week++) {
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
  const barkley = real.injuries.players.find((p) => p.player.id !== ID)!;
  const page = text(open({ injuries: { ...healthy, players: [{ ...barkley, player: real.injuries.players.find((p) => p.player.id === ID)!.player }] } }));

  it("says so, and who has his work", () => {
    assert.match(page, /Out on injured reserve/);
    assert.match(page, /No\. On injured reserve with a neck injury\./);
    assert.match(page, /In his place, it’s Tank Bigsby\./);
    assert.doesNotMatch(page, /If he sits/);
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

  it("says nothing about the week changes his number when nothing does", () => {
    const page = text(open({ injuries: healthy, projection: withRow({ reasons: [], usual: row.points, other: 0 }) }));
    assert.match(page, /Nothing new Nothing about this week changes his number\. Week 16 12\.3/);
  });

  it("claims no reasons on an API that hasn't counted the week", () => {
    const { usual, reasons, other, ...old } = row;
    assert.ok(usual && reasons && other !== undefined, "the fixture has lost what this leaves out");
    const page = text(open({ injuries: healthy, projection: { ...real.projection, signalsAsOf: null, projection: old } }));
    assert.match(page, /Not counted yet The betting line, the weather and injuries\./);
    assert.doesNotMatch(page, /Nothing new Nothing about/);
  });

  it("names the quarterback who starts ahead of him", () => {
    const page = text(open({ injuries: healthy, projection: withRow({ rank: null, starter: { playerId: 1, name: "The Starter" } }) }));
    assert.match(page, /He isn’t expected to start\. The Starter is, for the Packers\./);
    assert.match(page, /If he plays 12\.3/);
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
