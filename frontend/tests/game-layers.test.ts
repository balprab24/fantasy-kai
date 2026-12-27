/** What lights the Games map, layer by layer (lib/gameLayers.ts), and the strip and page that say the same in words. */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { attribute, render, tags, text } from "./support/components.ts";
import type { Game, GameForecast, GameSide, InjuredPlayer, League, ProjectionRow, RosterSpot } from "../src/lib/types.ts";

const { gameMark, hurtIn, layerSay, mapLights, mineIn, myPlayers, starsIn } = await import("../src/lib/gameLayers.ts");
const { teamSay, weatherSay } = await import("../src/lib/games.ts");
const { GameStrip } = await import("../src/components/games/GameStrip.tsx");
const { GamePanel } = await import("../src/components/games/GamePanel.tsx");
const { StadiumMap } = await import("../src/components/map/StadiumMap.tsx");

const calm: GameForecast = { temp: 47, wind: 5, rainChance: 2, shortText: "Partly Sunny", issuedAt: "2026-12-24T18:00:00Z" };
const side = (team: string, over: Partial<GameSide> = {}): GameSide => ({ team, expected: 21.75, score: null, quarterback: null, ...over });
let id = 0;
const game = (over: Partial<Game> = {}): Game => ({
  id: ++id, kickoff: "2026-12-27T18:00:00Z", away: side("HOU"), home: side("PHI", { expected: 14.75 }), spreadLine: -7, totalLine: 36.5,
  stadium: { id: "PHI00", name: "Lincoln Financial Field" }, abroad: false, roof: "OUTDOORS", forecast: calm, ...over,
});
const final = (over: Partial<Game> = {}) => game({ away: side("HOU", { score: 24 }), home: side("PHI", { score: 17 }), ...over });
const hurt = (name: string, team: string, over: Partial<InjuredPlayer> = {}) =>
  ({ player: { id: name.length, name, position: "RB", team }, status: null, odds: 0.5, lockedAt: null, reason: "PRACTICE", ...over }) as InjuredPlayer;
const line = (team: string, points: number, over: Partial<ProjectionRow> = {}) => ({ team, points, rank: 1, ...over }) as ProjectionRow;
const spot = (name: string, team: string | null, slot: string) => ({ name, team, slot, playerId: 1, kind: "PLAYER", externalPlayerId: name }) as RosterSpot;
const NOBODY = { rows: null, hurt: null, mine: null };

describe("who a layer counts", () => {
  it("as hurt: ruled out, under 90%, or no odds yet, in this game; not a reserve list, and not a man cleared", () => {
    const list = [
      hurt("doubt", "HOU", { odds: 0.899 }), hurt("sure", "HOU", { odds: 0.9 }), hurt("out", "PHI", { status: "OUT", odds: 0 }),
      hurt("early", "PHI", { odds: null }), hurt("reserve", "PHI", { status: "RESERVE", odds: 0 }), hurt("cleared", "PHI", { status: "CLEARED", odds: 0.89 }),
      hurt("elsewhere", "DAL"),
    ];
    assert.deepEqual(hurtIn(game(), list).map((p) => p.player.name), ["doubt", "out", "early"]);
  });

  it("as a star: 16 points or more, and expected to play", () => {
    const rows = [line("HOU", 16), line("PHI", 15.99), line("PHI", 30, { rank: null }), line("DAL", 25)];
    assert.deepEqual(starsIn(game(), rows).map((r) => r.points), [16]);
  });

  it("as yours: who starts, apart from the bench, and nobody stashed on injured reserve", () => {
    const roster = [spot("Starter", "HOU", "RB"), spot("Flex", "PHI", "FLEX_RWT"), spot("Kicker", "PHI", "K"), spot("Bench", "HOU", "BENCH"), spot("Stash", "HOU", "IR"), spot("Agent", null, "WR")];
    const league = { platform: "espn", myTeamExternalId: "3", teams: [{ externalTeamId: "3", roster }, { externalTeamId: "7", roster: [spot("Theirs", "HOU", "QB")] }] } as unknown as League;
    const mine = myPlayers(league)!;
    assert.equal(mine.platform, "espn");
    assert.deepEqual(mineIn(game(), mine.starters).map((s) => s.name), ["Starter", "Flex", "Kicker"]);
    assert.deepEqual(mineIn(game(), mine.bench).map((s) => s.name), ["Bench"]);
    for (const none of [null, undefined, { ...league, myTeamExternalId: null }]) assert.equal(myPlayers(none), null);
  });
});

describe("a stadium under a layer", () => {
  const people = {
    rows: [line("HOU", 20), line("PHI", 18)], hurt: [hurt("one", "HOU")],
    mine: { platform: "sleeper", starters: [spot("a", "HOU", "RB"), spot("b", "PHI", "WR"), spot("c", "PHI", "TE")], bench: [] },
  };
  const mark = (g: Game, layer: Parameters<typeof gameMark>[1], who: Parameters<typeof gameMark>[2] = people) => {
    const { tag, unit, note, glow } = gameMark(g, layer, who);
    return [glow, tag, unit ?? null, note];
  };

  it("has the total on it, a whole number, and nothing without a line", () => {
    assert.deepEqual(mark(game(), "points"), [1, "37", null, "Sun 1:00"]);
    assert.deepEqual(mark(game({ totalLine: null }), "points"), [1, null, null, "Sun 1:00"]);
    assert.equal(mark(final(), "points")[3], "Final");
  });

  it("has the temperature in the open air, by a light that is easy to find and no match for rain's or wind's", () => {
    const temp = (g: Game) => gameMark(g, "weather", NOBODY).temp ?? null;
    const glow = (g: Game) => gameMark(g, "weather", NOBODY).glow;
    const wet = game({ forecast: { ...calm, temp: 0, rainChance: 90 } });
    assert.deepEqual([temp(game()), temp(wet)], ["47°", "0°"]);
    assert.ok(glow(game()) >= 0.3 && glow(game()) <= glow(wet) / 2);
    // One that has been played keeps its own, and no more light than that, however wet it was.
    for (const over of [final(), final({ forecast: { ...calm, rainChance: 90 } })]) assert.deepEqual([temp(over), glow(over)], ["47°", glow(game())]);
    // A roof, a game abroad, one nobody has forecast, and one without a reading.
    const none = [
      game({ roof: "INDOORS" }), game({ roof: "RETRACTABLE" }), game({ roof: null }), game({ abroad: true }), game({ forecast: null }),
      game({ forecast: { ...calm, temp: null } }),
    ];
    assert.deepEqual(none.map(temp), none.map(() => null));
    for (const g of none) assert.ok(glow(g) < 0.2);
    for (const l of ["points", "hurt", "stars", "mine"] as const) assert.equal(gameMark(game(), l, people).temp, undefined, l);
  });

  it("lights all the way up for weather that is loud, and says the quiet kind in the strip alone", () => {
    const wet = { ...calm, rainChance: 60 };
    assert.deepEqual(mark(game({ forecast: wet }), "weather"), [1, "Rain", null, "Rain"]);
    assert.deepEqual(mark(game({ forecast: { ...calm, wind: 15 } }), "weather"), [1, "Wind", null, "Wind"]);
    const quiet = mark(game(), "weather");
    assert.equal(quiet[1], null);
    assert.match(quiet[3] as string, /47°/);
    // The sentence by the map counts the games still to play.
    assert.deepEqual(mark(final({ forecast: wet }), "weather").slice(1), [null, null, "Rain"]);
  });

  it("counts people, and is nearly out over nobody", () => {
    assert.deepEqual(mark(game(), "hurt"), [1, "1", "hurt", "1 hurt"]);
    assert.deepEqual(mark(game(), "mine"), [1, "3", "yours", "3 yours"]);
    assert.deepEqual(mark(game(), "stars"), [0.75, "2", "stars", "2 stars"]);
    assert.deepEqual(mark(game(), "stars", { ...people, rows: [line("HOU", 20)] }), [0.5, "1", "star", "1 star"]);
    const nobody = { rows: [], hurt: [], mine: { platform: "sleeper", starters: [], bench: [] } };
    assert.deepEqual((["hurt", "stars", "mine"] as const).map((l) => mark(game(), l, nobody)[3]), ["None hurt", "No stars", "None yours"]);
    for (const l of ["hurt", "stars", "mine"] as const) assert.ok((mark(game(), l, nobody)[0] as number) < 0.2);
  });

  it("says nobody only once it knows: until then it has the time, as a game without a layer does", () => {
    for (const l of ["hurt", "stars", "mine"] as const) assert.deepEqual(mark(game(), l, NOBODY).slice(1), [null, null, "Sun 1:00"], l);
  });

  it("asks who might not play of a game still to play, as its panel does", () => {
    assert.deepEqual(mark(final(), "hurt").slice(1), [null, null, "Final"]);
  });
});

describe("the map's lights", () => {
  const sofi = { id: "LAX01", name: "SoFi Stadium" };

  it("are one for two games in one stadium, the brighter, with both figures by it", () => {
    const two = [game({ stadium: sofi, totalLine: 40 }), game({ stadium: sofi, totalLine: 50 })];
    assert.deepEqual(mapLights(two, "points", NOBODY, () => true), [{ stadium: "LAX01", level: 5, glow: 1, tag: "40, 50", unit: null, icon: null, temp: null }]);
    // The bigger one first, or this would pass with the light of whichever came last.
    assert.equal(mapLights([...two].reverse(), "points", NOBODY, () => true)[0].level, 5);
  });

  it("leave another day's stadiums nearly out, without a figure", () => {
    const [sunday, monday] = [game(), game({ stadium: sofi })];
    const [first, second] = mapLights([sunday, monday], "points", NOBODY, (g) => g === sunday);
    assert.deepEqual([first.glow, first.tag], [1, "37"]);
    assert.ok(second.glow < 0.1);
    assert.equal(second.tag, null);
  });

  it("have none for a game without a line among the points, and one for it on another layer", () => {
    const lineless = [game({ totalLine: null }), game({ stadium: null })];
    assert.deepEqual(mapLights(lineless, "points", NOBODY, () => true), []);
    assert.equal(mapLights(lineless, "hurt", { ...NOBODY, hurt: [hurt("one", "HOU")] }, () => true)[0].tag, "1");
  });

  it("have both temperatures where two games share a stadium", () => {
    const meadowlands = { id: "NYC01", name: "MetLife Stadium" };
    const two = [game({ stadium: meadowlands }), game({ stadium: meadowlands, forecast: { ...calm, temp: 44, rainChance: 80 } })];
    const [light] = mapLights(two, "weather", NOBODY, () => true);
    assert.deepEqual([light.glow, light.tag, light.icon, light.temp], [1, "Rain", "rain", "47°, 44°"]);
  });

  it("draw a temperature by its stadium at every size, alone or after the weather", () => {
    const draw = (forecast: GameForecast) =>
      text(render(StadiumMap, { lights: mapLights([game({ forecast })], "weather", NOBODY, () => true), selected: null, ring: "size-8" }));
    assert.deepEqual([draw(calm), draw({ ...calm, rainChance: 90 })], ["47°", "Rain 47°"]);
    const html = render(StadiumMap, { lights: mapLights([game({ forecast: { ...calm, rainChance: 90 } })], "weather", NOBODY, () => true), selected: null, ring: "size-8" });
    assert.doesNotMatch(/<[^>]*>[^<]*47°/.exec(html)![0], /hidden/);
  });

  it("draw each figure by its stadium, and a word's picture until there is room for the word", () => {
    const html = render(StadiumMap, { lights: mapLights([game({ forecast: { ...calm, rainChance: 90 } })], "weather", NOBODY, () => true), selected: null, ring: "size-8" });
    const tag = html.slice(html.indexOf('data-tag="PHI00"'));
    assert.match(tag, /<svg[^>]*wide:hidden/);
    assert.match(tag, /<span class="max-wide:hidden">Rain<\/span>/);
  });
});

describe("what the lights mean", () => {
  it("is said for every layer, with whose points and what counts", () => {
    const say = (layer: Parameters<typeof layerSay>[0], scoring: string | null = "Half PPR") => layerSay(layer, [game()], scoring);
    assert.equal(say("points"), "The brighter a stadium, the more points are expected there. Weather sits this one out.");
    assert.equal(
      say("weather"),
      "Weather sits this one out. Every game is calm or has a roof. Degrees are the forecast for games in the open air. A stadium lights all the way up from a 60% chance of rain or 15 mph of wind still to come.",
    );
    // With no temperature on the map there are no degrees to explain.
    for (const g of [game({ roof: "INDOORS", forecast: null }), final({ forecast: null })]) assert.doesNotMatch(layerSay("weather", [g], null), /Degrees/);
    assert.match(say("hurt"), /ruled out or less than 90% to play\. Injured reserve isn’t counted\./);
    assert.equal(say("stars"), "The more players projected for 16 points or more, the brighter. Points use Half PPR.");
    assert.doesNotMatch(say("stars", null), /Points use/);
    assert.equal(say("mine"), "Lit where your starters play.");
  });
});

describe("the strip", () => {
  const strip = (games: Game[], layer: Parameters<typeof gameMark>[1] = "points", openId: number | null = null) =>
    render(GameStrip, { games, openId, markOf: (g: Game) => gameMark(g, layer, NOBODY), onOpen: () => {} });

  it("has each team with what it should score, or the score, and the whole game for a screen reader", () => {
    const [ahead, over] = [game(), final()];
    const html = strip([ahead, over], "points", over.id);
    assert.match(text(html), /HOU 22 PHI 15 Sun 1:00 HOU 24 PHI 17 Final/);
    const buttons = tags(html, "button");
    assert.deepEqual(buttons.map((b) => attribute(b, "aria-pressed")), ["false", "true"]);
    assert.match(attribute(buttons[0], "aria-label")!, /Texans at Eagles/);
    assert.match(text(strip([game({ away: side("HOU", { expected: null }), home: side("PHI", { expected: null }) })])), /HOU – PHI –/);
  });

  it("adds what the layer says to what is read out, and never says it twice", () => {
    const words = (html: string) => attribute(tags(html, "button")[0], "aria-label")!;
    const people = { ...NOBODY, hurt: [hurt("one", "HOU")] };
    const lit = render(GameStrip, { games: [game()], openId: null, markOf: (g: Game) => gameMark(g, "hurt", people), onOpen: () => {} });
    assert.match(words(lit), /, 1 hurt$/);
    assert.equal(words(strip([final()])).match(/final/gi)?.length, 1);
    assert.equal(words(strip([game()])).match(/1:00/g)?.length, 1);
  });
});

describe("the open game", () => {
  const panel = (over: object) => render(GamePanel, { game: game(), players: { kind: "loading" }, hurt: null, mine: null, ...over });

  it("says who in it might not play, each a way to his odds, until it is over", () => {
    const list = [hurt("Nico Collins", "HOU", { odds: 0.49 }), hurt("A. J. Brown", "PHI", { status: "OUT", odds: 0 }), hurt("Too Early", "PHI", { odds: null, reason: "NO_PRACTICE" })];
    assert.match(text(panel({ hurt: list })), /Hurt here: Nico Collins 49% to play ?, A\. J\. Brown out ?, Too Early no odds yet ?\./);
    assert.deepEqual(tags(panel({ hurt: list }), "a").map((a) => attribute(a, "href")).filter((h) => h?.startsWith("/injuries")), ["/injuries?player=12", "/injuries?player=11", "/injuries?player=9"]);
    for (const over of [{ hurt: null }, { hurt: [] }, { hurt: list, game: final() }]) assert.doesNotMatch(text(panel(over)), /Hurt here/);
  });

  it("says who in it is yours, and who sits on your bench", () => {
    const mine = { platform: "sleeper", starters: [spot("Joe Mixon", "HOU", "RB"), spot("CeeDee Lamb", "DAL", "WR")], bench: [spot("Dalton Schultz", "HOU", "BENCH")] };
    assert.match(text(panel({ mine })), /Yours here: Joe Mixon\. On your bench: Dalton Schultz\./);
    assert.doesNotMatch(text(panel({ mine: { platform: "sleeper", starters: [], bench: [] } })), /Yours here|your bench/);
  });

  it("names a player we couldn't match by the league's own platform", () => {
    const stranger = { ...spot("4241478", "HOU", "WR"), kind: "UNMATCHED", playerId: null, name: null } as RosterSpot;
    const league = (platform: string, slot: string) =>
      ({ platform, myTeamExternalId: "3", teams: [{ externalTeamId: "3", roster: [{ ...stranger, slot }] }] }) as unknown as League;
    const says = (platform: string, slot: string) => text(panel({ mine: myPlayers(league(platform, slot)) }));
    assert.match(says("espn", "WR"), /Yours here: Not matched \(ESPN player 4241478\)\./);
    assert.match(says("sleeper", "WR"), /Yours here: Not matched \(Sleeper player 4241478\)\./);
    assert.match(says("espn", "BENCH"), /On your bench: Not matched \(ESPN player 4241478\)\./);
  });

  it("has a name for every team's part, before and after", () => {
    assert.equal(teamSay(side("HOU")), "Texans should score 22");
    assert.equal(teamSay(side("HOU", { score: 17, expected: 21 })), "Texans scored 17, 21 expected");
    assert.equal(teamSay(side("HOU", { score: 17, expected: null })), "Texans scored 17");
    assert.equal(teamSay(side("HOU", { expected: null })), "Texans, no line yet");
  });

  it("says what the weather does to the players in it, from their own numbers", () => {
    const moved = (points: number) => line("HOU", 12, { name: "Davis Mills", position: "QB", reasons: [{ signal: "WEATHER", points, skipped: null, inputs: {} }] } as Partial<ProjectionRow>);
    const windy = game({ forecast: { ...calm, wind: 24 } });
    assert.match(weatherSay(windy, [moved(-1.4)])!, /Davis Mills/);
    assert.doesNotMatch(weatherSay(windy, [moved(-0.2)]) ?? "", /Davis Mills/, "a change that small is not worth a sentence");
    assert.match(weatherSay(game({ roof: "RETRACTABLE", forecast: null }), null)!, /roof can close/);
  });
});
