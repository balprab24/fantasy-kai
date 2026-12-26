#!/usr/bin/env node
/**
 * Re-captures the landing page's evidence from a running API, and writes it to
 * src/components/landing/heroData.ts: the week's games for its map, and the top of the season board,
 * which no page shows since 2026-12-26 but the tests and session-check.sh read. The page is public and
 * every read needs an account (north-star §2), so it shows a capture -- and this script is how that
 * stays real and current. Then draw the shared link's picture from it: scripts/link-picture.mjs.
 *
 *   FK_API=http://localhost:8080 FK_EMAIL=... FK_PASSWORD=... node scripts/capture-landing.mjs
 *
 * What it reads, both plain API requests on any account:
 *   GET /api/v1/games                            the week being played
 *   GET /api/v1/rankings/board?profileId=<Half PPR>&season=<that season>&scope=season&size=60
 *
 * Run it once the week's lines are out and its forecasts are in (from about Wednesday). It refuses
 * a week whose games have no lines, because the map would be dark, and a season with no board yet.
 */
import { writeFileSync } from "node:fs";

const API = process.env.FK_API ?? "http://localhost:8080";

async function call(path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const { accessToken: token } = await call("/api/v1/auth/login", {
  body: { email: process.env.FK_EMAIL, password: process.env.FK_PASSWORD },
});

const games = await call("/api/v1/games", { token });
const lined = games.games.filter((g) => g.totalLine !== null).length;
if (games.week === null || lined < games.games.length) {
  throw new Error(`Week ${games.week}: only ${lined} of ${games.games.length} games have a line. Nothing written.`);
}

const profiles = await call("/api/v1/scoring-profiles", { token });
const half = profiles.find((p) => p.preset && p.name === "Half PPR").id;
const board = await call(`/api/v1/rankings/board?profileId=${half}&season=${games.season}&scope=season&size=60`, { token });
if (board.content.length < 60) {
  throw new Error(`The ${games.season} board has ${board.content.length} players: it fills once Week 1 is played. Nothing written.`);
}
// The week the board counts through is the API's own word, and from Friday it is the week on the map. The most games anyone has played falls
// one short of it once every team has had its bye.
const through = board.content[0].dataThrough;
const rows = board.content.map((r) => ({
  rank: r.rank, playerId: r.playerId, name: r.name, position: r.position, team: r.team,
  gamesPlayed: r.gamesPlayed, points: r.points, pointsPerGame: r.pointsPerGame,
  espnId: null, // no player's likeness
}));

const captured = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const json = (v) => JSON.stringify(v, null, 2);
const out = `import type { GameWeek, RankingRow } from "@/lib/types";

/**
 * The public pages' evidence: real API responses, captured. Written by
 * \`scripts/capture-landing.mjs\`, which lists every request it makes; re-run it to bring the pages up
 * to date. Do not edit by hand.
 *
 * It goes stale as the season moves. The pages say which week and which day it is from, and
 * \`scripts/session-check.sh\` warns once a newer week has finished.
 */

/** The day of the capture, Eastern. */
export const HERO_CAPTURED = "${captured}";

/** The season of the board and the games. */
export const HERO_SEASON = ${games.season};

/** The last week the board counts. */
export const HERO_THROUGH_WEEK = ${through};

/** The week being played when captured: every game, its line and its latest forecast. */
export const HERO_GAMES: GameWeek = ${json(games)};

/** The top 60 of the season under Half PPR. */
export const HERO_BOARD: RankingRow[] = ${json(rows)};
`;
const file = new URL("../src/components/landing/heroData.ts", import.meta.url);
writeFileSync(file, out);
console.log(`wrote ${file.pathname}: ${games.season} week ${games.week}, ${games.games.length} games; board through week ${through}`);
