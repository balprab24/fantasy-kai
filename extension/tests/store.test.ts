/** What the store's listing says (store/listing.md), held to the extension itself and to Google's limits. */
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
const listing = read("store/listing.md").toString();
const manifest = JSON.parse(read("manifest.json").toString());
/** The words to paste under a heading: its quoted lines. */
const quoted = (heading: string) => {
  const from = listing.indexOf(`\n${heading}\n`);
  assert.ok(from >= 0, `no "${heading}"`);
  return (/\n((?:> .*\n)+)/.exec(listing.slice(from + 1))?.[1] ?? "").replace(/^> /gm, "").trim();
};
const description = /<!-- description -->\n([^]*?)\n<!-- \/description -->/.exec(listing)![1];

describe("the store's listing", () => {
  it("has the manifest's own name and description, inside Google's limits", () => {
    assert.equal(quoted("### Name"), manifest.name);
    assert.equal(quoted("### Short description"), manifest.description);
    assert.ok(manifest.name.length <= 75 && manifest.description.length <= 132);
    assert.ok(description.length > 400 && description.length <= 16_000);
  });

  it("gives a reason for every permission there is, and for none that there isn't", () => {
    const reasons = listing.slice(listing.indexOf("### Why it needs each permission"), listing.indexOf("### Remote code"));
    const named = [...reasons.matchAll(/^\*\*`([^`]+)`\*\*\n\n> (.+)$/gm)];
    assert.deepEqual(named.map(([, permission]) => permission), [...manifest.permissions, ...manifest.host_permissions]);
    for (const [, permission, reason] of named) assert.ok(reason.length > 80, permission);
  });

  it("doesn't sound like ESPN's, or say its name more than Google takes for stuffing", () => {
    assert.match(description, /It is not made by, endorsed by or connected with ESPN\.$/);
    assert.ok(description.match(/ESPN/g)!.length <= 5);
    assert.doesNotMatch(description, /\b(best|official|#1|number one|guaranteed)\b/i);
  });

  it("says where the privacy page is, whom to write to, and what is sent", () => {
    assert.equal(quoted("### Privacy policy"), "https://www.fantasykai.com/privacy");
    assert.ok(description.includes("https://www.fantasykai.com/privacy") && description.includes("fantasykai21@gmail.com"));
    assert.ok(description.includes("Only the leagues you pick: name, scoring, lineup spots, teams, records, rosters and schedule."));
    assert.deepEqual([...new Set(listing.match(/[\w.]+@[\w.]+\w/g))], ["fantasykai21@gmail.com"]);
  });

  it("has one to five pictures, each 1280x800 and with no see-through parts", () => {
    const pictures = readdirSync(new URL("../store/screenshots/", import.meta.url)).filter((name) => !name.startsWith("."));
    assert.ok(pictures.length >= 1 && pictures.length <= 5);
    for (const name of pictures) {
      const png = read(`store/screenshots/${name}`);
      assert.equal(png.toString("latin1", 1, 4), "PNG", name);
      // Width, height, 8 bits a channel, RGB without alpha.
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]], [1280, 800, 8, 2], name);
    }
  });
});
