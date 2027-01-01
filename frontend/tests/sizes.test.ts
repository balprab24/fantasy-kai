/**
 * The signed-in site's sizes on a laptop: that they are in one list in globals.css, that the list keeps to the owner's spec
 * (AIR.md, 2026-12-31; DESIGN.md has it), and that nothing outside the signed-in site uses them. What they add up to on
 * a real screen is laptop.test.ts.
 */
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const src = new URL("../src/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, src), "utf8");
const css = read("app/globals.css");
const list = [...css.matchAll(/@theme static \{([\s\S]*?)\n\}/g)].map((m) => m[1]).find((block) => block.includes("--text-body"))!;
const sizes = new Map([...list.matchAll(/^ {2}--((?:text|spacing)-[\w-]+): ([^;]+);/gm)].map((m) => [m[1], m[2]]));
const px = (name: string) => Number(/^([\d.]+)px$/.exec(sizes.get(name) ?? "")?.[1]);
const code = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") || file.endsWith(".ts"))
  .map((file) => ({ file, text: read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1") }));

describe("the sizes on a laptop", () => {
  it("are the spec's", () => {
    const spec: Record<string, [least: number, most: number]> = {
      "text-body": [14, 14], "text-name": [14, 14], "text-note": [12, 13], "text-fine": [12, 13], "text-figure": [14, 14], "text-lead": [15.5, 15.5],
      "text-title": [20, 20], "text-big": [32, 36], "text-odds": [32, 36],
      "spacing-top": [46, 46], "spacing-control": [28, 32], "spacing-press": [28, 32], "spacing-head": [38, 38], "spacing-tier": [42, 42],
      "spacing-row": [42, 42], "spacing-pair": [54, 54], "spacing-inset": [22, 22], "spacing-box": [28, 28], "spacing-chip": [26, 26], "spacing-panel": [330, 330],
    };
    for (const [name, [least, most]] of Object.entries(spec)) assert.ok(px(name) >= least && px(name) <= most, `--${name} is ${sizes.get(name)}`);
  });

  it("give the page's sides and the space between a list and its panel the spec's room on both of the owner's laptops", () => {
    const at = (name: string, width: number) => {
      const [least, share, most] = /^clamp\(([\d.]+)px, ([\d.]+)vw, ([\d.]+)px\)$/.exec(sizes.get(name)!)!.slice(1).map(Number);
      return Math.round(Math.min(most, Math.max(least, (share / 100) * width)));
    };
    assert.deepEqual([at("spacing-edge", 1710), at("spacing-edge", 1280)], [32, 24]);
    assert.deepEqual([at("spacing-gap", 1710), at("spacing-gap", 1280)], [24, 18]);
  });

  it("have no text under 12px, and no headline over the page's own numbers", () => {
    const texts = [...sizes.keys()].filter((name) => name.startsWith("text-"));
    assert.ok(texts.length >= 13, `read ${texts.length}`);
    assert.deepEqual(texts.filter((name) => !(px(name) >= 12 && px(name) <= 36)), []);
  });

  it("are in one list: a laptop's text takes its size from there, and each size there is used", () => {
    // The one exception is a drawing: the letters across a stadium's photo.
    const loose = code.flatMap(({ file, text }) => [...text.matchAll(/(?:lap|lap:[\w@-]+):!?text-\[[\d.]+(?:px|rem)\]/g)].map((m) => `${file}: ${m[0]}`));
    assert.deepEqual(loose, ["components/ui/StadiumPhoto.tsx: lap:text-[84px]"]);
    const all = code.map(({ text }) => text).join("\n");
    const unused = [...sizes.keys()].filter((name) => {
      const [, kind, called] = /^(text|spacing)-(.*)$/.exec(name)!;
      return !new RegExp(kind === "text" ? `text-${called}(?![\\w-])` : `-${called}(?![\\w-])|--spacing-${called}(?![\\w-])`).test(all);
    });
    assert.deepEqual(unused, []);
  });

  it("start at 761px, with a mouse, and only inside the signed-in site", () => {
    const laptop = /@custom-variant lap \{([\s\S]*?)\n\}/.exec(css)![1];
    assert.match(laptop, /@media \(width >= 47\.5625rem\) and \(not \(pointer: coarse\)\)/);
    assert.match(laptop, /\[data-app\]/);
    const touch = /@custom-variant touch \{([\s\S]*?)\n\}/.exec(css)![1];
    assert.match(touch, /width >= 47\.5625rem\) and \(pointer: coarse\)/);
    assert.match(touch, /\[data-app\]/);

    // The landing page, sign-in and sign-up are drawn without that mark, and never ask for these sizes themselves.
    const marked = code.filter(({ text }) => /\bdata-app\b/.test(text)).map(({ file }) => file);
    assert.deepEqual(marked, ["components/shell/AppShell.tsx"]);
    const outside = code.filter(({ file, text }) => /^(app\/\(site\)|components\/landing)\//.test(file) && /\b(?:lap|touch):/.test(text)).map(({ file }) => file);
    assert.deepEqual(outside, []);
  });
});
