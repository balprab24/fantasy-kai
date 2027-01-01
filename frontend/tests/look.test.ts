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
/** One palette's own block of globals.css. */
const palette = (name: string) => {
  const block = new RegExp(`\\[data-theme="${name}"\\] \\{\\n([\\s\\S]*?)\\n\\}`).exec(css)![1];
  return new Map([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2].toLowerCase()]));
};
const dark = palette("dark");
const light = palette("light");
/** What a class can name: `bg-night` is `--color-night`, which is whichever palette's `--night`. */
const tokens = new Map([...css.matchAll(/--color-([\w-]+):\s*var\(--([\w-]+)\);/g)].map((m) => [m[1], m[2]]));

/** The names of the laptop's text sizes, which a class writes the way it writes a colour: `text-name`. */
const sizes = new Set([...css.matchAll(/^ {2}--text-([\w-]+): [\d.]+px;/gm)].map((m) => m[1]));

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
  it("are the tokens, hex for hex, in both palettes", () => {
    const tables = [new Map<string, string>(), new Map<string, string>()];
    const hexes = (cell: string) => [...cell.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0].toLowerCase());
    for (const [, name, ...cells] of rulebook.matchAll(/^\| ([\w, -]+) \| ((?:`#[0-9a-f]{6}` ?)+)\| ((?:`#[0-9a-f]{6}` ?)+)\|/gim)) {
      const names = name.split(", ");
      cells.map(hexes).forEach((values, which) => {
        assert.equal(names.length, values.length, name);
        names.forEach((n, i) => tables[which].set(/^[A-Z]{2}$/.test(n) ? `pos-${n.toLowerCase()}` : n, values[i]));
      });
    }
    for (const [table, tokenOf] of [[tables[0], dark], [tables[1], light]]) {
      assert.equal(table.size, 30, `read ${[...table.keys()].join(", ")}`);
      for (const [name, value] of table) assert.equal(tokenOf.get(name), value, name);
      assert.ok(rulebook.includes(`text on it \`${tokenOf.get("on-fill")}\``), "the primary button's text");
    }
  });

  it("reach every class through the palette, so a held part of the page has that part's colours", () => {
    assert.ok(tokens.size >= 35, `read ${tokens.size}`);
    for (const [name, from] of tokens) {
      assert.equal(from, name);
      assert.ok(dark.has(name), `--${name} is in no palette`);
    }
    assert.match(css, /@theme inline \{\n {2}--color-\*: initial;/);
  });

  it("are the only ones: every colour class names a token, or it would silently draw nothing", () => {
    // `--color-*: initial` removed Tailwind's palette, so `bg-surface` or `text-red-500` compiles
    // to no rule at all, and nothing says so. What is left after the tokens are sizes and sides.
    const NOT_COLOURS =
      /^(?:[trblxy](?:-\d)?|dashed|transparent|separate|spacing-0|clip-padding|none|offset-\d|float|lift|left|right|center|pretty|balance)$/;
    const classes = /(?<![\w\-/.@])(?:[\w\-[\]&>*:()=.]+:)?(?:bg|text|border|divide|fill|stroke|from|via|to|ring|outline|decoration|shadow|accent|caret)-([a-z][\w-]*)(?:\/\d+)?(?=[\s"'`}])/g;
    const seen = code.filter(({ file }) => /\.tsx?$/.test(file)).flatMap(({ file, text }) =>
      // `border-t-line` is the token `line` on one side.
      [...text.matchAll(classes)].map((m) => ({ file, all: m[0], name: m[1].replace(/^[trblxy]-(?=[a-z])/, "") })),
    );
    assert.ok(seen.filter(({ name }) => tokens.has(name)).length > 100, "found too few colour classes to be reading them");
    assert.deepEqual([...sizes].filter((name) => tokens.has(name)), [], "a size and a colour of one name");
    const unknown = seen.filter(({ all, name }) => !tokens.has(name) && !NOT_COLOURS.test(name) && !(/(?:^|:)text-/.test(all) && sizes.has(name)));
    assert.deepEqual(unknown.map(({ file, all }) => `${file}: ${all}`), []);
  });

  it("are written nowhere else, but in the five lamps of the brand, the teams' own and the browser's bar", () => {
    const files = new Set(hits(/#[0-9a-f]{6}\b/gi).map((hit) => hit.split(": ")[0]));
    assert.deepEqual([...files].sort(), ["app/globals.css", "components/shell/Brand.tsx", "lib/teamColors.ts", "lib/theme.ts"]);
    // theme.ts has the page's ground alone, for the browser's bar. tests/theme.test.ts holds it to the palettes.
    assert.deepEqual(hits(/#[0-9a-f]{6}\b/gi).filter((hit) => hit.startsWith("lib/theme.ts")).length, 2);
    assert.match(code.find(({ file }) => file === "app/layout.tsx")!.text, /themeColor: GROUND\.dark/);
  });

  it("never red, amber or green outside a stat box", () => {
    // What good and bad look like is one thing on this site: a figure's box (lib/bands.ts).
    const graded = hits(/(?<![\w-])(?:bg|text|border|from|to|via|fill|stroke|ring|outline|decoration)-(?:on-)?(?:great|good|fair|poor)(?![\w-])/g);
    assert.ok(graded.length >= 8, `found ${graded.length}`);
    // The player's tables draw the same box as the cell itself, so that a wide table stays a table.
    assert.deepEqual([...new Set(graded.map((hit) => hit.split(": ")[0]))].sort(), ["components/player/StatTable.tsx", "components/ui/StatBox.tsx"]);
  });
});

describe("the rulebook's don'ts", () => {
  it("shows no player photo, no team logo, and no image from another site", () => {
    // Owner decision 2026-12-24 (docs/north-star.md). The policy has no image host either: lib.test.ts.
    assert.deepEqual(hits(/next\/image"|espncdn|\.teamLogo|\.espnId|url\(["']?https?:/g), []);
    // The pictures are the map, the bulb and the stadiums, from our own files: every image is one of theirs.
    const images = hits(/<img\b[^>]*?\bsrc=(?:"[^"]*"|\{[^}]*\}[^"\s]*)/g);
    assert.equal(images.length, hits(/<img\b/g).length, "an image without a source this can read");
    assert.ok(images.length >= 5);
    assert.deepEqual(images.filter((hit) => !/src=(?:"|\{`)\/(?:map|bulb|stadium)\//.test(hit)), []);
    for (const file of ["off", "lit"]) assert.ok(existsSync(new URL(`frontend/public/bulb/${file}.webp`, repo)), file);
  });

  it("keeps the landing page dark, with nothing on it for a light one and no switch", () => {
    const landing = hits(/ThemeSwitch|data-theme|in-data-/g).filter((hit) => /^(components\/landing|app\/\(site\))\//.test(hit));
    assert.deepEqual(landing, []);
  });

  it("sticks a list's column names right under a phone's top bar, whose height three files count on", () => {
    const read = (path: string) => readFileSync(new URL(`frontend/src/${path}`, repo), "utf8");
    const bar = read("components/shell/TopNav.tsx");
    // 56px and the line under it.
    assert.match(bar, /<header className="[^"]*\bborder-b\b[^"]*\bmax-md:sticky max-md:top-0\b/);
    assert.match(bar, /\bflex h-14\b/);
    assert.match(read("components/ui/ListTable.tsx"), /\[&>th\]:sticky \[&>th\]:top-0 max-md:\[&>th\]:top-\[57px\]/);
    assert.match(read("app/globals.css"), /@media \(width < 47\.5625rem\) \{\s*scroll-padding-top: 57px;/);
  });

  it("keeps what only a screen reader is told inside a panel that scrolls, or the page would scroll to it", () => {
    const panel = /export const PANEL =\s*"([^"]*)"/.exec(readFileSync(new URL("components/ui/SidePanel.tsx", src), "utf8"))![1].split(" ");
    assert.ok(panel.includes("overflow-y-auto") && panel.includes("relative"), panel.join(" "));
  });

  it("shows a stadium's photo only with its author and licence under it", async () => {
    // Every one of these licences asks for that. The photo and its credit are drawn by one component.
    const { PHOTOGRAPHED, deedOf, stadiumPhoto } = await import("../src/lib/stadiumPhotos.ts");
    const files = readdirSync(new URL("frontend/public/stadium/", repo)).filter((f) => f !== "CREDITS.md").map((f) => /^(.*)\.webp$/.exec(f)![1]);
    assert.deepEqual([...PHOTOGRAPHED].sort(), files.sort(), "a photo without a credit, or a credit without a photo");
    const onTheMap = Object.keys(JSON.parse(readFileSync(new URL("components/map/layers.json", src), "utf8")));
    assert.deepEqual([...PHOTOGRAPHED].sort(), onTheMap.sort(), "a stadium without a photo");
    for (const id of PHOTOGRAPHED) {
      const { author, licence, page } = stadiumPhoto(id)!;
      assert.ok(author, id);
      assert.match(page, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, id);
      if (licence !== "public domain") assert.match(deedOf(licence) ?? "", /^https:\/\/creativecommons\.org\/licenses\/by(-sa)?\/\d\.0\/$/, id);
    }
    const drawn = code.find(({ file }) => file === "components/ui/StadiumPhoto.tsx")!.text;
    for (const part of ["photo.author", "photo.licence", "photo.page", "deedOf(photo.licence)"]) assert.ok(drawn.includes(part), part);
    assert.deepEqual([...new Set(hits(/\/stadium\//g).map((hit) => hit.split(": ")[0]))], ["components/ui/StadiumPhoto.tsx"]);
    assert.equal(stadiumPhoto("constructor"), null);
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
