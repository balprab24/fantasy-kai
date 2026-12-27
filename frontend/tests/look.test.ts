/**
 * DESIGN.md held to the source, for the parts of it a machine can read: its colour table, its
 * "don't"s, and its limit on motion. Contrast is in a11y.test.ts, the pieces in pieces.test.ts,
 * the headlines in headlines.test.ts.
 */
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const repo = new URL("../../", import.meta.url);
const src = new URL("../src/", import.meta.url);
const rulebook = readFileSync(new URL("DESIGN.md", repo), "utf8");
const css = readFileSync(new URL("app/globals.css", src), "utf8");
const tokens = new Map([...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2].toLowerCase()]));

/** Every source file without its comments: what a browser runs, not what we say about it. */
const code = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith("heroData.ts"))
  .map((file) => ({
    file,
    text: readFileSync(new URL(file, src), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1"),
  }));
const hits = (pattern: RegExp) =>
  code.flatMap(({ file, text }) => [...text.matchAll(pattern)].map((m) => `${file}: ${m[0].trim()}`));

describe("the rulebook's colours", () => {
  it("are the tokens, hex for hex", () => {
    const table = new Map<string, string>();
    for (const [, name, hexes] of rulebook.matchAll(/^\| ([\w, ]+) \| ((?:`#[0-9a-f]{6}` ?)+)\|/gim)) {
      const values = [...hexes.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0].toLowerCase());
      const names = name.split(", ");
      assert.equal(names.length, values.length, name);
      names.forEach((n, i) => table.set(/^[A-Z]{2}$/.test(n) ? `pos-${n.toLowerCase()}` : n, values[i]));
    }
    assert.equal(table.size, 14, `read ${[...table.keys()].join(", ")}`);
    for (const [name, value] of table) assert.equal(tokens.get(name), value, name);
    assert.ok(rulebook.includes(`text on it \`${tokens.get("on-lit")}\``), "the primary button's text");
  });

  it("are the only ones: every colour class names a token, or it would silently draw nothing", () => {
    // `--color-*: initial` removed Tailwind's palette, so `bg-surface` or `text-red-500` compiles
    // to no rule at all, and nothing says so. What is left after the tokens are sizes and sides.
    const NOT_COLOURS =
      /^(?:[trblxy](?:-0)?|dashed|transparent|separate|spacing-0|clip-padding|none|offset-\d|float|left|right|center|pretty|balance)$/;
    const classes = /(?<![\w\-/.@])(?:[\w\-[\]&>*:()=.]+:)?(?:bg|text|border|divide|fill|stroke|from|via|to|ring|outline|decoration|shadow|accent|caret)-([a-z][\w-]*)(?:\/\d+)?(?=[\s"'`}])/g;
    const seen = code.filter(({ file }) => /\.tsx?$/.test(file)).flatMap(({ file, text }) =>
      // `border-t-line` is the token `line` on one side.
      [...text.matchAll(classes)].map((m) => ({ file, all: m[0], name: m[1].replace(/^[trblxy]-(?=[a-z])/, "") })),
    );
    assert.ok(seen.filter(({ name }) => tokens.has(name)).length > 100, "found too few colour classes to be reading them");
    const unknown = seen.filter(({ name }) => !tokens.has(name) && !NOT_COLOURS.test(name));
    assert.deepEqual(unknown.map(({ file, all }) => `${file}: ${all}`), []);
  });

  it("are written nowhere else, but in the five lamps of the brand and the browser's own bar", () => {
    const files = new Set(hits(/#[0-9a-f]{6}\b/gi).map((hit) => hit.split(": ")[0]));
    assert.deepEqual([...files].sort(), ["app/globals.css", "app/layout.tsx", "components/shell/Brand.tsx"]);
    const layout = code.find(({ file }) => file === "app/layout.tsx")!.text;
    assert.match(layout, new RegExp(`themeColor: "${tokens.get("night")}"`));
  });
});

describe("the rulebook's don'ts", () => {
  it("shows no player photo, no team logo, and no image from another site", () => {
    // Owner decision 2026-12-24 (docs/north-star.md). The policy has no image host either: lib.test.ts.
    assert.deepEqual(hits(/next\/image"|espncdn|\.teamLogo|\.espnId|url\(["']?https?:/g), []);
    // The two pictures are the map and the bulb, from our own files: every image is one of theirs.
    const images = hits(/<img\b[^>]*?\bsrc=(?:"[^"]*"|\{[^}]*\}[^"\s]*)/g);
    assert.equal(images.length, hits(/<img\b/g).length, "an image without a source this can read");
    assert.ok(images.length >= 5);
    assert.deepEqual(images.filter((hit) => !/src=(?:"|\{`)\/(?:map|bulb)\//.test(hit)), []);
    for (const file of ["off", "lit"]) assert.ok(existsSync(new URL(`frontend/public/bulb/${file}.webp`, repo)), file);
  });

  it("uses our own fonts, from files that are here", () => {
    const layout = code.find(({ file }) => file === "app/layout.tsx")!.text;
    const files = [...layout.matchAll(/src: "(\.\/fonts\/[^"]+)"/g)].map((m) => m[1]);
    assert.equal(files.length, 2);
    for (const file of files) assert.ok(existsSync(new URL(`app/${file}`, src)), file);
    assert.deepEqual(hits(/next\/font\/google|fonts\.g(?:oogleapis|static)|@font-face|@import url/g), []);
    // The plain zero goes first, or Mona Sans draws its slashed one.
    assert.match(css, /--font-sans: var\(--font-kai-zero\), var\(--font-mona\),/);
  });

  it("never says the words it bans", () => {
    assert.deepEqual(hits(/most accurate|must-start|guaranteed|\ba lock\b|\bDNP\b|implied total/gi), []);
  });
});

describe("the rulebook's motion", () => {
  it("is 350ms or less, everywhere", () => {
    const times = hits(/\bduration-\[?\d+(?:ms|s)?\]?|\b[\d.]+m?s(?= )/g).map((hit) => {
      const [, n, unit] = /([\d.]+)(m?s)?\]?$/.exec(hit)!;
      return { hit, ms: Number(n) * (unit === "s" ? 1000 : 1) };
    });
    assert.ok(times.length >= 6, `found only ${times.length} durations`);
    assert.deepEqual(times.filter(({ ms }) => ms > 350).map(({ hit }) => hit), []);
  });

  it("never runs by itself: nothing loops, and no scroll glides", () => {
    assert.deepEqual(hits(/\banimate-[\w-]+|\binfinite\b|scroll-smooth|scroll-behavior|behavior: "smooth"/g), []);
  });

  it("cannot start with the page: a colour fades only under the pointer", () => {
    const all = hits(/[\w:\-[\]&>]*transition-colors/g);
    assert.ok(all.length >= 20, `found only ${all.length}`);
    assert.deepEqual(all.filter((hit) => !/hover:(?:\[&>td\]:)?transition-colors$/.test(hit)), []);
  });

  it("stops altogether for someone who asked for less", () => {
    const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    assert.match(reduced, /\*,\s*::before,\s*::after,\s*::backdrop \{/);
    assert.match(reduced, /animation: none !important;/);
    assert.match(reduced, /transition: none !important;/);
  });
});

it("the rulebook has one text: the copy beside its pictures is the one at the root", () => {
  assert.equal(readFileSync(new URL("docs/kai/DESIGN.md", repo), "utf8"), rulebook);
});
