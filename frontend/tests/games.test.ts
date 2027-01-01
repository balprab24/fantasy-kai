/** What a line and a forecast say (lib/games.ts): thresholds, wording and light. */
import { strict as assert } from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { describe, it } from "node:test";
import { render, text } from "./support/components.ts";
import type { Game, GameForecast, GameSide, ProjectionRow } from "../src/lib/types.ts";

const {
  favorite, favoriteText, gameAt, gameSentence, gameTitle, gameWords, gamesHead, groupGames, lightLevel, pointsCount, stadiumLights, teamPlayers, weatherOf, wholePoints,
} = await import("../src/lib/games.ts");
const { clockTime, kickoffDay } = await import("../src/lib/kickoff.ts");
const { GamePanel } = await import("../src/components/games/GamePanel.tsx");

const forecast = (over: Partial<GameForecast> = {}): GameForecast => ({
  temp: 47, wind: 5, rainChance: 2, shortText: "Partly Sunny", issuedAt: "2026-12-24T18:00:00Z", ...over,
});
let id = 0;
const game = (over: Partial<Game> = {}): Game => ({
  id: ++id,
  kickoff: "2026-12-25T01:15:00Z",
  away: { team: "HOU", expected: 21.75, score: null, quarterback: null },
  home: { team: "PHI", expected: 14.75, score: null, quarterback: null },
  spreadLine: -7,
  totalLine: 36.5,
  stadium: { id: "PHI00", name: "Lincoln Financial Field" },
  abroad: false,
  roof: "OUTDOORS",
  forecast: forecast(),
  ...over,
});
const final = (over: Partial<Game> = {}) =>
  game({
    away: { team: "HOU", expected: 21, score: 24, quarterback: null },
    home: { team: "PHI", expected: 15, score: 17, quarterback: null },
    ...over,
  });

describe("a stadium's light", () => {
  it("steps up at 39, 42, 45.5 and 49 points, each the first of the brighter step", () => {
    const at = [38.5, 39, 41.5, 42, 45, 45.5, 48.5, 49, 60].map(lightLevel);
    assert.deepEqual(at, [1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });

  it("is not a dim light when there is no line: it is none", () => {
    assert.equal(lightLevel(null), null);
  });

  it("is one light for two games in one stadium, as bright as the bigger, and picking it goes round them", () => {
    const sofi = { id: "LAX01", name: "SoFi Stadium" };
    const [chargers, eagles, rams] = [game({ stadium: sofi, totalLine: 40 }), game({ totalLine: 38 }), game({ stadium: sofi, totalLine: 50 })];
    const week = [chargers, eagles, rams, game({ stadium: null })];
    assert.deepEqual(stadiumLights(week), [{ stadium: "LAX01", level: 5 }, { stadium: "PHI00", level: 1 }]);
    assert.deepEqual(stadiumLights([game({ totalLine: null })]), []);

    assert.equal(gameAt(week, "LAX01", null), chargers);
    assert.equal(gameAt(week, "LAX01", eagles.id), chargers);
    assert.equal(gameAt(week, "LAX01", chargers.id), rams);
    assert.equal(gameAt(week, "LAX01", rams.id), chargers);
    assert.equal(gameAt(week, "PHI00", eagles.id), eagles, "the only one there stays open");
    assert.equal(gameAt(week, "CHI98", null), null);
  });

  it("has a picture for every stadium and every step", () => {
    const layers = JSON.parse(readFileSync(new URL("../src/components/map/layers.json", import.meta.url), "utf8"));
    const stadiums = Object.keys(layers);
    assert.equal(stadiums.length, 30);
    for (const s of stadiums) for (const n of [1, 2, 3, 4, 5]) {
      assert.ok(existsSync(new URL(`../public/map/st-${s}-${n}.webp`, import.meta.url)), `${s} at ${n}`);
    }
  });

  it("stands where the database's stadiums do: every one of ours is on the map", () => {
    const layers = JSON.parse(readFileSync(new URL("../src/components/map/layers.json", import.meta.url), "utf8"));
    const sql = readFileSync(new URL("../../backend/src/main/resources/db/migration/V13__forecasts.sql", import.meta.url), "utf8");
    const venues = [...sql.matchAll(/\('([A-Z]{3}\d{2})'/g)].map((m) => m[1]);
    assert.ok(venues.length >= 30, `read ${venues.length} venues`);
    assert.deepEqual([...new Set(venues)].filter((v) => !(v in layers)), []);
  });
});

describe("the weather", () => {
  const say = (over: Partial<GameForecast>) => weatherOf(game({ forecast: forecast(over) }))!;

  it("is loud from 60% rain and from 15 mph, and not a step before", () => {
    assert.deepEqual([say({ rainChance: 59 }).loud, say({ rainChance: 60 }).loud], [null, "rain"]);
    assert.deepEqual([say({ wind: 14 }).loud, say({ wind: 15 }).loud], [null, "wind"]);
  });

  it("says the loud part first and the rest under it", () => {
    assert.deepEqual(say({ rainChance: 100, wind: 10, temp: 49 }), {
      loud: "rain", text: "100% chance of rain", detail: "49°, 10 mph wind", tag: "Rain",
    });
    assert.deepEqual(say({ rainChance: 0, wind: 20, temp: 30 }), {
      loud: "wind", text: "20 mph wind", detail: "30°", tag: "20 mph wind",
    });
    assert.equal(say({ rainChance: 80, wind: 22 }).tag, "Rain");
    assert.equal(say({ rainChance: 40, wind: 22 }).detail, "47°, 40% chance of rain");
  });

  it("calls snow snow", () => {
    assert.equal(say({ rainChance: 70, shortText: "Snow Showers Likely" }).text, "70% chance of snow");
    assert.equal(say({ rainChance: 70, shortText: "Snow Showers Likely" }).tag, "Snow");
  });

  it("is a quiet line otherwise, and says only what was measured", () => {
    assert.equal(say({}).text, "47°, dry");
    assert.equal(say({ rainChance: 35 }).text, "47°, 35% chance of rain");
    assert.equal(say({ rainChance: null }).text, "47°");
    assert.equal(say({ temp: null, rainChance: null, wind: null }).text, "No forecast yet");
  });

  it("never calls a roof it does not know shut, or a missing forecast calm", () => {
    assert.equal(weatherOf(game({ roof: "INDOORS", forecast: null }))?.text, "Indoors");
    assert.equal(weatherOf(game({ roof: "RETRACTABLE", forecast: null }))?.text, "Retractable roof");
    assert.equal(weatherOf(game({ forecast: null }))?.text, "No forecast yet");
    assert.equal(weatherOf(game({ roof: null, abroad: true, stadium: null, forecast: null }))?.text, "Played abroad, no forecast");
  });
});

describe("the weather of a game that is over", () => {
  const empty = forecast({ temp: null, wind: null, rainChance: null });
  const panel = (game: Game) => render(GamePanel, { game, players: { kind: "loading" }, hurt: null, mine: null });

  it("is the last forecast saved for it, said as it was before the game", () => {
    for (const over of [{}, { rainChance: 100, wind: 10, temp: 49 }, { wind: 20, temp: 29 }]) {
      const saved = { forecast: forecast(over) };
      assert.deepEqual(weatherOf(final(saved)), weatherOf(game(saved)));
      assert.ok(text(panel(final(saved))).includes(weatherOf(game(saved))!.text));
    }
  });

  it("is nothing when none was saved, on the page and read out: none is coming", () => {
    for (const none of [null, empty]) {
      const over = final({ forecast: none });
      assert.equal(weatherOf(over), null);
      for (const said of [panel(over), gameWords(over), gameSentence(over, [over])]) assert.doesNotMatch(said, /forecast|yet/i);
      assert.equal(gameWords(over), "Texans at Eagles, Thursday 8:15 PM Eastern, final score 24 to 17, expected Texans 21, Eagles 15, total 36.5, Texans by 7");
      assert.equal(gameSentence(over, [over]), "36.5 points expected.");
      // Before the game it is still on its way, or this proves nothing.
      assert.match(panel(game({ forecast: none })), /No forecast yet/);
    }
  });

  it("still says where it was played", () => {
    const said = (over: Partial<Game>) => weatherOf(final({ forecast: null, ...over }))?.text;
    assert.deepEqual([said({ roof: "INDOORS" }), said({ roof: "RETRACTABLE" }), said({ roof: null, abroad: true })], ["Indoors", "Retractable roof", "Played abroad"]);
  });
});

describe("a game's line", () => {
  it("is said for the team it favours", () => {
    assert.equal(favoriteText(game()), "Texans by 7");
    assert.equal(favoriteText(game({ spreadLine: 3.5 })), "Eagles by 3.5");
    assert.equal(favoriteText(game({ spreadLine: 0 })), "Even");
    assert.equal(favoriteText(game({ spreadLine: null })), null);
    assert.deepEqual([-7, 3, 0, null].map((spreadLine) => favorite(game({ spreadLine }))), ["away", "home", null, null]);
  });

  it("gives a team whole points, a half rounded up", () => {
    assert.deepEqual([21.75, 14.5, 14.25, null].map((expected) => wholePoints({ team: "HOU", expected, score: null, quarterback: null })), [22, 15, 14, null]);
  });

  it("is placed in the week only when it is alone at the top or the bottom", () => {
    const low = game();
    const week = [low, game({ totalLine: 40 }), game({ totalLine: 50 }), game({ totalLine: 50 })];
    assert.equal(gameSentence(low, week), "36.5 points expected, the fewest this week. 47°, dry.");
    assert.equal(gameSentence(week[1], week), "40 points expected. 47°, dry.");
    assert.equal(gameSentence(week[2], week), "50 points expected. 47°, dry.");
    assert.equal(gameSentence(game({ totalLine: null }), week), "No betting line yet. 47°, dry.");
  });

  it("is read out whole", () => {
    assert.equal(gameTitle(game()), "Texans at Eagles");
    assert.equal(
      gameWords(game()),
      "Texans at Eagles, Thursday 8:15 PM Eastern, expected Texans 22, Eagles 15, total 36.5, Texans by 7, 47°, dry",
    );
    const blank = { expected: null, score: null, quarterback: null };
    assert.equal(
      gameWords(game({ kickoff: null, spreadLine: null, away: { team: "HOU", ...blank }, home: { team: "PHI", ...blank } })),
      "Texans at Eagles, time to be decided, no betting line yet, 47°, dry",
    );
    assert.match(gameWords(final()), /final score 24 to 17/);
  });
});

describe("the page's headline", () => {
  const wet = () => game({ forecast: forecast({ rainChance: 90 }) });
  const dome = () => game({ roof: "INDOORS", forecast: null });

  it("counts the games the weather touches, and is true about the rest", () => {
    assert.deepEqual(gamesHead([wet(), wet(), game(), dome(), dome()]), {
      title: "Weather matters in two games.", rest: "The other three are calm, or have a roof.",
    });
    assert.deepEqual(gamesHead([wet(), dome()]), {
      title: "Weather matters in one game.", rest: "The other one is calm, or has a roof.",
    });
    assert.equal(gamesHead([wet(), game({ forecast: null })]).rest, "The other one is calm, or has a roof or no forecast yet.");
    assert.equal(gamesHead([wet()]).rest, null);
  });

  it("leaves out games that are over, and says so beside the forecasts they keep", () => {
    const [soaked, dry] = [final({ forecast: forecast({ rainChance: 100 }) }), final()];
    assert.deepEqual(gamesHead([soaked, wet(), game()]), {
      title: "Weather matters in one more game.", rest: "The other one still to play is calm, or has a roof.",
    });
    assert.deepEqual(gamesHead([soaked, wet(), wet(), game(), dome()]), {
      title: "Weather matters in two more games.", rest: "The other two still to play are calm, or have a roof.",
    });
    assert.deepEqual(gamesHead([soaked, game()]), {
      title: "Weather sits the rest out.", rest: "Every game still to play is calm or has a roof.",
    });
    // Nothing touched the ones that are over, so there is no "more" and no "rest".
    assert.equal(gamesHead([dry, wet(), game()]).title, "Weather matters in one game.");
    assert.deepEqual(gamesHead([dry, game()]), {
      title: "Weather sits this one out.", rest: "Every game still to play is calm or has a roof.",
    });
    assert.equal(gamesHead([soaked]).title, "Every game is final.");
  });

  it("does not mistake no forecast for good weather", () => {
    assert.equal(gamesHead([game(), dome()]).title, "Weather sits this one out.");
    assert.equal(gamesHead([game(), dome()]).rest, "Every game is calm or has a roof.");
    assert.equal(gamesHead([game(), game({ forecast: null })]).rest, "Some games have no forecast yet.");
    assert.equal(gamesHead([dome(), game({ forecast: null })]).title, "No forecasts yet.");
    assert.equal(gamesHead([]).title, "No games left to play.");
  });
});

describe("the week's order", () => {
  const thu = game({ totalLine: 40 });
  const sun = game({ kickoff: "2026-12-27T18:00:00Z", totalLine: null });
  const night = game({ kickoff: "2026-12-28T01:20:00Z", totalLine: 54.5 });
  const later = game({ kickoff: null, totalLine: 44 });

  it("is by Eastern day: a night game in tomorrow's UTC is still today's", () => {
    assert.equal(kickoffDay("2026-12-25T01:15:00Z"), "Thursday");
    assert.equal(clockTime("2026-12-25T01:15:00Z"), "8:15 PM");
    const groups = groupGames([thu, sun, night, later], "kickoff");
    assert.deepEqual(groups.map((g) => [g.title, g.games.length]), [["Thursday", 1], ["Sunday", 2], ["Day to be decided", 1]]);
  });

  it("or by points, a game without a line last", () => {
    const [only] = groupGames([thu, sun, night, later], "points");
    assert.deepEqual(only.games, [night, later, thu, sun]);
    assert.deepEqual(groupGames([], "points"), []);
  });
});

describe("the players under an open game", () => {
  /** The board's order: most points first, both teams mixed. Pittsburgh's quarterbacks of week 16, 2026. */
  const row = (playerId: number, name: string, position: string, points: number, team = "PIT") =>
    ({ playerId, name, position, points, team }) as unknown as ProjectionRow;
  const board = [
    row(1, "Bryce Young", "QB", 18, "CAR"), row(2, "Mason Rudolph", "QB", 14), row(3, "Back", "RB", 12),
    row(4, "Aaron Rodgers", "QB", 11), row(5, "One", "WR", 10), row(6, "Two", "WR", 9), row(7, "End", "TE", 8),
    row(8, "Three", "WR", 7),
  ];
  const names = (quarterback: GameSide["quarterback"], rows = board, limit = 5) =>
    teamPlayers(rows, { team: "PIT", expected: 20, score: null, quarterback }, limit).map((p) => p.name);

  it("has the quarterback the depth chart names, in his place by points, and no other", () => {
    assert.deepEqual(names({ playerId: 4, name: "Aaron Rodgers" }), ["Back", "Aaron Rodgers", "One", "Two", "End"]);
  });

  it("has the highest projected one when the chart names nobody", () => {
    assert.deepEqual(names(null), ["Mason Rudolph", "Back", "One", "Two", "End"]);
  });

  it("keeps the quarterback when five others are projected for more", () => {
    const low = [...board.filter((r) => r.playerId !== 4 && r.playerId !== 2), row(4, "Aaron Rodgers", "QB", 1)];
    assert.deepEqual(names({ playerId: 4, name: "Aaron Rodgers" }, low), ["Back", "One", "Two", "End", "Aaron Rodgers"]);
  });

  it("counts a quarterback filed at another position once, and still shows five", () => {
    // The chart can start a man the player list has as a tight end, as New Orleans did with Taysom Hill.
    assert.deepEqual(names({ playerId: 7, name: "End" }), ["Back", "One", "Two", "End", "Three"]);
  });

  it("names a starter nobody projected, rather than the backup who has a number", () => {
    const shown = teamPlayers(board, { team: "PIT", expected: 20, score: null, quarterback: { playerId: 99, name: "Will Howard" } }, 5);
    assert.deepEqual(shown.map((p) => p.name), ["Back", "One", "Two", "End", "Will Howard"]);
    assert.deepEqual(shown.at(-1), { playerId: 99, name: "Will Howard", position: "QB", row: null, returning: false });
  });

  it("has the regular quarterback too while he is healthy again and the chart hasn't caught up", () => {
    const side = { team: "PIT", expected: 20, score: null, quarterback: { playerId: 2, name: "Mason Rudolph" } };
    const rodgers = { playerId: 4, name: "Aaron Rodgers" };
    const shown = teamPlayers(board, { ...side, returningQuarterback: rodgers }, 5);
    assert.deepEqual(shown.map((p) => p.name), ["Mason Rudolph", "Back", "Aaron Rodgers", "One", "Two"]);
    assert.deepEqual(shown.filter((p) => p.returning).map((p) => p.name), ["Aaron Rodgers"]);
    assert.deepEqual(teamPlayers(board, { ...side, returningQuarterback: null }, 5), teamPlayers(board, side, 5));

    const unprojected = teamPlayers(board, { ...side, quarterback: { playerId: 99, name: "Will Howard" }, returningQuarterback: rodgers }, 5);
    assert.deepEqual(unprojected.map((p) => [p.name, p.returning]), [["Back", false], ["Aaron Rodgers", true], ["One", false], ["Two", false], ["Will Howard", false]]);
  });

  it("does not repeat a quarterback our own list files under another position", () => {
    const hybrid = [row(5, "Hybrid", "TE", 10), row(2, "Mason Rudolph", "QB", 8), row(3, "Back", "RB", 6)];
    assert.deepEqual(names({ playerId: 5, name: "Hybrid" }, hybrid), ["Hybrid", "Back"]);
  });

  it("says whether their points take in this game's line and forecast", () => {
    assert.equal(pointsCount(game(), false), "They don’t count the betting line or the weather yet.");
    assert.equal(pointsCount(game(), true), "They already count the betting line and the forecast.");
    assert.equal(pointsCount(game({ forecast: null }), true), "They already count the betting line.");

    // A total without a spread is no line to the signals: neither says what one team should score.
    const unpriced = { home: { team: "PHI", expected: null, score: null, quarterback: null } };
    assert.equal(pointsCount(game(unpriced), true), "They already count the forecast.");
    assert.equal(pointsCount(game({ ...unpriced, forecast: null }), true), null);

    // Zero is a reading. Nothing at all isn't, and the row above it says "No forecast yet".
    const empty = { temp: null, wind: null, rainChance: null };
    assert.equal(pointsCount(game({ forecast: forecast({ ...empty, wind: 0 }) }), true), "They already count the betting line and the forecast.");
    assert.equal(pointsCount(game({ forecast: forecast(empty) }), true), "They already count the betting line.");
  });

  it("shows five of the others for a team with no quarterback at all", () => {
    assert.deepEqual(names(null, board.filter((r) => r.position !== "QB")), ["Back", "One", "Two", "End", "Three"]);
  });
});
