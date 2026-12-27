/** The picture a shared link shows (scripts/link-picture.mjs): its file, its words and its date. */
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import "./support/components.ts";

const { HERO_CAPTURED, HERO_GAMES } = await import("../src/components/landing/heroData.ts");
const { gameTitle } = await import("../src/lib/games.ts");
const app = new URL("../src/app/", import.meta.url);
const picture = readFileSync(new URL("opengraph-image.jpg", app));
const alt = readFileSync(new URL("opengraph-image.alt.txt", app), "utf8");

/** Width and height, from the JPEG's own frame header. */
function sizeOf(jpeg: Buffer): [number, number] {
  for (let at = 2; at < jpeg.length; at += 2 + jpeg.readUInt16BE(at + 2)) {
    if (jpeg[at + 1] >= 0xc0 && jpeg[at + 1] <= 0xc3) return [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)];
  }
  throw new Error("no frame header");
}

describe("the picture a shared link shows", () => {
  it("is 1200 by 630, and light enough that no app drops it", () => {
    assert.deepEqual(sizeOf(picture), [1200, 630]);
    assert.ok(picture.length < 300_000, `${picture.length} bytes`);
  });

  it("shows the landing page's own capture, with its week and its day", () => {
    // Failing after a new capture? node scripts/link-picture.mjs
    const day = new Date(HERO_CAPTURED).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
    const most = Math.max(...HERO_GAMES.games.map((g) => g.totalLine ?? 0));
    const top = HERO_GAMES.games.find((g) => g.totalLine === most)!;
    for (const said of [`Week ${HERO_GAMES.week}:`, `${gameTitle(top)}, ${most} points expected`, `on ${day}.`]) {
      assert.ok(alt.includes(said), `"${said}" is not in: ${alt}`);
    }
  });

  it("is the only one, so every page's link shows it", () => {
    const pictures = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((f) => /(opengraph|twitter)-image/.test(f));
    assert.deepEqual(pictures.sort(), ["opengraph-image.alt.txt", "opengraph-image.jpg"]);
  });
});
