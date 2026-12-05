/**
 * Accessibility rules that the source itself can be held to. node --test runs
 * TypeScript but not JSX, so these read the components as text -- the way the
 * "text colours are used at full strength" rule in lib.test.ts does -- and
 * every rule first proves it found what it checks, so it cannot pass on
 * nothing. Each one was mutated before it was trusted (the PR says how).
 */
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

// ---- WCAG 2.x contrast, over a colour composited onto its ground --------------

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const over = (top: Rgb, alpha: number, ground: Rgb): Rgb =>
  top.map((c, i) => c * alpha + ground[i] * (1 - alpha)) as Rgb;
const luminance = ([r, g, b]: Rgb) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// ---- Reading JSX as text ------------------------------------------------------

/** The opening tag starting at `start`: up to the first `>` outside braces and quotes. */
function openingTag(src: string, start: number) {
  let depth = 0;
  for (let i = start + 1; i < src.length; i++) {
    const c = src[i];
    if (depth === 0 && (c === '"' || c === "'")) i = src.indexOf(c, i + 1);
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unterminated tag at ${start}`);
}

/** Everything between an element's opening tag and its matching close. */
function body(src: string, start: number) {
  const open = openingTag(src, start);
  const name = /^<([\w.]+)/.exec(open)![1];
  const tags = new RegExp(`<(/?)${name.replace(".", "\\.")}\\b`, "g");
  tags.lastIndex = start + open.length;
  let depth = 1;
  for (let m = tags.exec(src); m; m = tags.exec(src)) {
    if (m[1] === "/") {
      if (--depth === 0) return src.slice(start + open.length, m.index);
    } else {
      const tag = openingTag(src, m.index);
      if (!tag.endsWith("/>")) depth++;
      tags.lastIndex = m.index + tag.length;
    }
  }
  throw new Error(`<${name}> at ${start} is never closed`);
}

/** Every `<name ...>` opening tag in the source. */
const tagsNamed = (src: string, name: string) =>
  [...src.matchAll(new RegExp(`<${name}\\b`, "g"))].map((m) => ({ at: m.index, tag: openingTag(src, m.index) }));

/** Every opening tag whose attributes contain `text`: from each occurrence back to its `<`. */
const tagsContaining = (src: string, text: RegExp) => {
  const starts = new Set<number>();
  for (const m of src.matchAll(new RegExp(text.source, "g"))) {
    for (let i = m.index; i >= 0; i--) {
      if (src[i] === "<" && /[A-Za-z]/.test(src[i + 1])) {
        starts.add(i);
        break;
      }
    }
  }
  return [...starts]
    .map((at) => ({ at, tag: openingTag(src, at) }))
    .filter(({ tag }) => text.test(tag));
};

describe("position chips", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const token = new Map([...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], hex(m[2])]));
  // Every ground a chip is drawn on: the page, a panel, a well, and lift -- the
  // chosen row of the scoring switch, where RB fell to 4.45:1 (axe, 2026-11-30).
  const grounds = ["canvas", "surface", "well", "lift"];
  const chips = [...read("components/ui/PositionChip.tsx").matchAll(/(QB|RB|WR|TE): "bg-([\w-]+)\/(\d+) text-([\w-]+)"/g)].map(
    ([, position, tint, percent, text]) => ({ position, tint, alpha: Number(percent) / 100, text }),
  );

  it("finds the four chips and the four grounds it checks", () => {
    assert.deepEqual(chips.map((c) => c.position), ["QB", "RB", "WR", "TE"]);
    for (const name of [...grounds, "ink", ...chips.flatMap((c) => [c.tint, c.text])]) {
      assert.ok(token.has(name), `--color-${name} is not a hex token in globals.css`);
    }
  });

  it("keep their letters at 4.5:1 or better over their own tint, on every ground", () => {
    const failures = chips.flatMap(({ position, tint, alpha, text }) =>
      grounds
        .map((ground) => ({ ground, ratio: contrast(token.get(text)!, over(token.get(tint)!, alpha, token.get(ground)!)) }))
        .filter(({ ratio }) => ratio < 4.5)
        .map(({ ground, ratio }) => `${position} on ${ground}: ${ratio.toFixed(2)}:1`),
    );
    assert.deepEqual(failures, []);
  });

  it("keep the rank beside the letters, in ink, at 4.5:1 or better on every ground", () => {
    for (const { position, tint, alpha } of chips) {
      for (const ground of grounds) {
        const ratio = contrast(token.get("ink")!, over(token.get(tint)!, alpha, token.get(ground)!));
        assert.ok(ratio >= 4.5, `${position} rank on ${ground}: ${ratio.toFixed(2)}:1`);
      }
    }
  });
});

describe("a status message that stands in for a page", () => {
  it("can be the page's h1: the title takes the heading it is given", () => {
    const message = read("components/ui/StatusMessage.tsx");
    assert.match(message, /const Title = heading \?\? "p";/);
    assert.match(message, />\{title\}<\/Title>/);
  });

  it("is the h1 of a team that does not exist, and of one that would not load", () => {
    const page = read("app/(app)/teams/[id]/page.tsx");
    const messages = tagsNamed(page, "StatusMessage");
    const notFound = messages.filter(({ tag }) => tag.includes('title="No such league"'));
    const failed = messages.filter(({ tag }) => tag.includes('title="The league could not be loaded"'));
    assert.equal(notFound.length, 1, "the not-found message was not found");
    assert.equal(failed.length, 1, "the load-failure message was not found");
    for (const { tag } of [...notFound, ...failed]) assert.match(tag, /\bheading="h1"/, tag);
  });
});

describe("the app shell", () => {
  const shell = read("components/shell/AppShell.tsx");
  const tree = body(shell, shell.indexOf("<div", shell.indexOf("return (")));

  it("opens with a skip link to the page's main content, before the bar", () => {
    const first = openingTag(tree, tree.indexOf("<"));
    assert.match(first, /^<a\b/, `the shell's first element is ${first.slice(0, 40)}`);
    assert.match(first, /href="#main"/);
    assert.ok(tree.indexOf("<a") < tree.indexOf("<TopBar"), "the skip link comes after the bar");
  });

  it("shows the skip link when it has focus, and hides it otherwise", () => {
    const link = openingTag(tree, tree.indexOf("<a"));
    assert.match(link, /[\s"]sr-only[\s"]/, "the skip link is not hidden until focused");
    assert.match(link, /\bfocus:not-sr-only\b/, "a sighted keyboard user would focus an invisible link");
  });

  it("lands the skip link on <main>, which can take focus without being a Tab stop", () => {
    const main = tagsNamed(tree, "main");
    assert.equal(main.length, 1);
    assert.match(main[0].tag, /\bid="main"/);
    assert.match(main[0].tag, /\btabIndex=\{-1\}/);
  });
});

describe("tables that scroll sideways", () => {
  // A table holds nothing focusable, so a keyboard can scroll one only if its
  // scrolling box is a Tab stop -- and a Tab stop needs a name to be announced.
  // (A row of links or tabs that scrolls is reachable through its own items.)
  const src = new URL("../src/", import.meta.url);
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));
  const scrollers = files.flatMap((file) => {
    const text = readFileSync(new URL(file, src), "utf8");
    return tagsContaining(text, /overflow-x-(?:auto|scroll)/)
      .filter(({ at }) => /<table\b/.test(body(text, at)))
      .map(({ tag }) => ({ file, tag }));
  });

  it("are found: the board, the game log and career table, and week by week", () => {
    const where = scrollers.map((s) => s.file.split("/").pop());
    for (const file of ["RankingsBoard.tsx", "StatTable.tsx", "ScoringCompare.tsx"]) {
      assert.ok(where.includes(file), `no scrolling table found in ${file}`);
    }
  });

  it("are each a named region and a Tab stop", () => {
    const failures = scrollers
      .filter(({ tag }) => !/\btabIndex=\{0\}/.test(tag) || !/\brole="region"/.test(tag) || !/\baria-label=/.test(tag))
      .map(({ file, tag }) => `${file}: ${tag.slice(0, 80)}`);
    assert.deepEqual(failures, []);
  });
});

describe("the board on a phone", () => {
  const list = read("components/rankings/CompactList.tsx");
  const row = read("components/rankings/CompactRow.tsx");

  it("names each tier with a heading, over an ordered list of its rows", () => {
    const headings = tagsNamed(list, "h2");
    assert.equal(headings.length, 1, "the tier heading was not found");
    assert.match(body(list, headings[0].at), /^\s*\{tierLabel\(group\.letter\)\}\s*$/);
    const lists = tagsNamed(list, "ol");
    assert.equal(lists.length, 1, "the rows' list was not found");
    assert.ok(headings[0].at < lists[0].at, "the heading comes after its rows");
    assert.match(body(list, lists[0].at), /<CompactRow\b/);
    assert.equal(tagsNamed(row, "li").length, 1, "a row is not a list item");
  });

  it("makes every row one Tab stop that keeps the app's focus ring", () => {
    const links = tagsNamed(row, "Link");
    assert.equal(links.length, 1, "a row is not one link");
    const [{ tag }] = links;
    assert.doesNotMatch(tag, /tabIndex=\{-1\}/);
    // The ring is globals.css's own, and nothing in the row may switch it off.
    assert.doesNotMatch(tag, /outline-none|outline-hidden|outline-0\b/);
    const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    assert.match(css, /\n:focus-visible \{\n {2}outline: 2px solid var\(--color-energy\);/);
    // Outside every cascade layer, which is why it outranks any focus-visible: utility.
    assert.doesNotMatch(css, /@layer\b/);
  });
});
