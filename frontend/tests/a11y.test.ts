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

// ---- WCAG 2.x contrast ----------------------------------------------------------

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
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

describe("the palettes' contrast", () => {
  const css = read("app/globals.css");
  /** One palette's own block of globals.css, as its names and colours. */
  const palette = (name: string) => {
    const block = new RegExp(`\\[data-theme="${name}"\\] \\{\\n([\\s\\S]*?)\\n\\}`).exec(css);
    assert.ok(block, `no ${name} palette in globals.css`);
    const under = Number(/--under: ([\d.]+);/.exec(block[1])![1]);
    return { name, under, token: new Map([...block[1].matchAll(/--([\w-]+): (#[0-9a-f]{6});/gi)].map((m) => [m[1], hex(m[2])])) };
  };
  const PALETTES = [palette("dark"), palette("light")];
  type Palette = (typeof PALETTES)[number];
  const ratio = ({ name, token }: Palette, top: string, ground: string) => {
    for (const n of [top, ground]) assert.ok(token.has(n), `--${n} is not a hex token in the ${name} palette`);
    return contrast(token.get(top)!, token.get(ground)!);
  };
  const short = (pairs: readonly (readonly [string, readonly string[]])[], floor: number) =>
    PALETTES.flatMap((p) =>
      pairs.flatMap(([top, grounds]) =>
        grounds
          .map((ground) => ({ ground, value: ratio(p, top, ground) }))
          .filter(({ value }) => value < floor)
          .map(({ ground, value }) => `${p.name}: ${top} on ${ground}: ${value.toFixed(2)}:1`),
      ),
    );

  // The three grounds DESIGN.md names, and what text sits on elsewhere: a list that scrolls, a row under the
  // pointer, a tier's name, a field, the tray and the chosen segment of a `Segmented`, a box nobody judges.
  const GROUNDS = ["night", "board", "raise"] as const;
  const ROWS = ["list", "hover", "tier"] as const;
  const BOXES = ["great", "good", "fair", "poor"] as const;
  const TEXT = [
    ["text", [...GROUNDS, ...ROWS, "field", "tray", "chosen", "unlit"]],
    ["soft", [...GROUNDS, ...ROWS, "tray", "chosen", "plain"]],
    ["mute", [...GROUNDS, ...ROWS, "field", "tray"]],
    ["lit", [...GROUNDS, ...ROWS, "chosen", "plain"]],
    ["on-fill", ["fill", "fill-hover"]],
    ["on-part", ["part-qb", "part-rb", "part-wr", "part-te"]],
    ...BOXES.map((box) => [`on-${box}`, [box]] as const),
    ...["pos-qb", "pos-rb", "pos-wr", "pos-te"].map((position) => [position, [...GROUNDS, ...ROWS]] as const),
  ] as const;

  it("has the same names in both, so a page asking for one is never left with the other's", () => {
    const [dark, light] = PALETTES.map(({ token }) => [...token.keys()].sort());
    assert.ok(dark.length >= 50, `read ${dark.length}`);
    assert.deepEqual(light, dark);
  });

  it("keeps every text colour at 4.5:1 or better on every ground it sits on", () => {
    assert.deepEqual(short(TEXT, 4.5), []);
  });

  it("keeps a stat box readable under the pointer, which lights it", () => {
    const dimmed = PALETTES.flatMap((p) => {
      const lit = (name: string) => p.token.get(name)!.map((v) => Math.min(255, v * p.under)) as Rgb;
      return [...BOXES.map((box) => [`on-${box}`, box]), ["soft", "plain"], ["lit", "plain"]]
        .filter(([top, ground]) => contrast(lit(top), lit(ground)) < 4.5)
        .map((pair) => `${p.name}: ${pair.join(" on ")}`);
    });
    assert.deepEqual(dimmed, []);
  });

  it("keeps a control's border, the focus ring and a missed week's ring at 3:1 or better", () => {
    assert.deepEqual(
      short([["edge", [...GROUNDS, "list", "field"]], ["lit", [...GROUNDS, "list", "field", "tray"]], ["ring", ["night", "board"]]], 3),
      [],
    );
  });

  it("gives a team's letters black or white, whichever reads on its colour", async () => {
    const { inkOn, teamColor } = await import("../src/lib/teamColors.ts");
    const teams = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split(" ");
    assert.equal(teams.length, 32);
    const poor = teams.filter((team) => contrast(hex(inkOn(teamColor(team)!)), hex(teamColor(team)!)) < 4.5);
    assert.deepEqual(poor, []);
    assert.deepEqual([teamColor("LAR"), teamColor("OAK"), teamColor("constructor"), teamColor(null)], [teamColor("LA"), teamColor("LV"), null, null]);
  });

  it("gives a field's example text a colour that was measured, never the browser's half strength", () => {
    // Left alone it is the text's colour at 50%, which was 4.21:1 on a field.
    const looks = [...read("components/ui/buttons.ts").matchAll(/export const (FIELD\w*) =\s*"([^"]+)"/g)];
    assert.deepEqual(looks.map(([, name]) => name), ["FIELD", "FIELD_LARGE"]);
    for (const [, name, list] of looks) assert.match(list, /(?<!\S)placeholder:text-mute(?!\S)/, name);
    const files = ["components/RulesetBuilder.tsx", "components/rankings/BoardControls.tsx"];
    for (const file of files) {
      const fields = tagsContaining(read(file), /\bplaceholder=/);
      assert.ok(fields.length > 0, `${file} has no field with an example`);
      for (const { tag } of fields) assert.match(tag, /\$\{FIELD(_LARGE)?\}/, `${file}: ${tag}`);
    }
  });

  it("lifts the note on the open game's card, whose ground is too light for mute", () => {
    assert.ok(ratio(PALETTES[0], "mute", "chosen") < 4.5, "or this has nothing to guard");
    const strip = read("components/games/GameStrip.tsx");
    assert.match(strip, /className="group [^"]*aria-pressed:bg-chosen/);
    const notes = tagsContaining(strip, /text-mute/);
    assert.ok(notes.length >= 1);
    for (const { tag } of notes) assert.match(tag, /group-aria-pressed:text-soft/);
  });

  it("holds wherever one class list sets both a ground and a text colour", () => {
    // `bg-great text-on-great`, and `peer-checked:bg-chosen` with `peer-checked:text-text`: read out of
    // the source, so a new pair is measured the day it is written.
    const src = new URL("../src/", import.meta.url);
    const lists = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f))
      .flatMap((file) => [...read(file).matchAll(/"([^"\n]*)"|`([^`]*)`/g)].map((m) => ({ file, list: m[1] ?? m[2] })));
    const names = [...PALETTES[0].token.keys()].join("|");
    const pairs = lists.flatMap(({ file, list }) =>
      [...list.matchAll(new RegExp(`(?<![\\w-])((?:[\\w-]+:)*)bg-(${names})(?![\\w/-])`, "g"))].flatMap(([, state, ground]) => {
        const colour = (prefix: string) =>
          new RegExp(`(?<![\\w:-])${prefix}text-(${names})(?![\\w/-])`).exec(list)?.[1];
        const top = colour(state) ?? colour("");
        return top ? [{ file, top, ground }] : [];
      }),
    );
    for (const known of [["on-great", "great"], ["on-poor", "poor"], ["soft", "plain"], ["on-fill", "fill"], ["on-fill", "fill-hover"], ["text", "chosen"]]) {
      assert.ok(pairs.some(({ top, ground }) => top === known[0] && ground === known[1]), `${known.join(" on ")} was not found`);
    }
    assert.deepEqual(
      PALETTES.flatMap((p) => pairs.filter(({ top, ground }) => ratio(p, top, ground) < 4.5).map(({ file, top, ground }) => `${p.name}: ${file}: ${top} on ${ground}`)),
      [],
    );
  });
});

describe("a status message that stands in for a page", () => {
  it("can be the page's h1: the title takes the heading it is given", () => {
    const message = read("components/ui/StatusMessage.tsx");
    assert.match(message, /const Title = heading \?\? "p";/);
    assert.match(message, />\{title\}<\/Title>/);
  });

  it("is the h1 of a league that does not exist, and of one that would not load", () => {
    const page = read("components/leagues/LeagueShell.tsx");
    const messages = tagsNamed(page, "StatusMessage");
    const notFound = messages.filter(({ tag }) => tag.includes('title="No such league"'));
    const failed = messages.filter(({ tag }) => tag.includes('title="The league didn’t load"'));
    assert.equal(notFound.length, 1, "the not-found message was not found");
    assert.equal(failed.length, 1, "the load-failure message was not found");
    for (const { tag } of [...notFound, ...failed]) assert.match(tag, /\bheading="h1"/, tag);
  });
});

describe("the app shell", () => {
  const shell = read("components/shell/AppShell.tsx");
  const tree = body(shell, shell.indexOf("<div", shell.indexOf("return (")));

  it("opens with a skip link to the page's main content, before the nav", () => {
    const first = openingTag(tree, tree.indexOf("<"));
    assert.match(first, /^<a\b/, `the shell's first element is ${first.slice(0, 40)}`);
    assert.match(first, /href="#main"/);
    assert.ok(tree.indexOf("<a") < tree.indexOf("<TopNav"), "the skip link comes after the nav");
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

  it("are found: the game log and career table, and week by week", () => {
    const where = scrollers.map((s) => s.file.split("/").pop());
    for (const file of ["StatTable.tsx", "ScoringCompare.tsx"]) {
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

describe("a note that opens over the page", () => {
  it("stays inside the screen and scrolls: a taller one is cut off at both ends, title and Close included", () => {
    const src = new URL("../src/", import.meta.url);
    const notes = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"))
      .flatMap((file) => tagsContaining(read(file), /\bpopover=/).map(({ tag }) => ({ file, tag })));
    assert.ok(notes.length >= 1, "no note was found");
    const fits = (tag: string) => /\bmax-h-\[calc\(100dvh-/.test(tag) && /\boverflow-y-auto\b/.test(tag);
    assert.deepEqual(notes.filter(({ tag }) => !fits(tag)).map(({ file }) => file), []);
  });
});

describe("a board's rows", () => {
  const board = read("components/rankings/BoardTable.tsx");

  it("are one table, with each tier's name a heading over its own rows", () => {
    // The heading is every list's own (`ui/ListTable`), and Injuries groups its days with it.
    const shared = readFileSync(new URL("../src/components/ui/ListTable.tsx", import.meta.url), "utf8");
    const headings = tagsNamed(shared, "th").filter(({ tag }) => /scope="rowgroup"/.test(tag));
    assert.equal(headings.length, 1, "a group's heading was not found");
    assert.match(body(shared, headings[0].at), /<h2[^>]*>\{name\}<\/h2>/);
    const injuries = readFileSync(new URL("../src/components/injuries/InjuryTable.tsx", import.meta.url), "utf8");
    for (const [list, name] of [[board, "group.name"], [injuries, "group.title"]] as const) {
      assert.equal(tagsNamed(list, "table").length, 1);
      const used = tagsNamed(list, "GroupHead");
      assert.equal(used.length, 1, `${name}: its heading was not found`);
      assert.ok(used[0].tag.includes(`name={${name}}`));
      const groups = tagsNamed(list, "tbody").filter(({ at }) => at < used[0].at);
      assert.ok(groups.length >= 1 && body(list, groups.at(-1)!.at).includes("<Row"), "the rows are not in their group's part of the table");
    }
  });

  it("are each one Tab stop that keeps the app's focus ring", () => {
    const stops = [...tagsNamed(board, "Link"), ...tagsNamed(board, "button")];
    assert.ok(stops.length >= 3, `found ${stops.length}`);
    for (const { tag } of stops) {
      assert.doesNotMatch(tag, /tabIndex=\{-1\}/);
      // The ring is globals.css's own, and nothing in the row may switch it off.
      assert.doesNotMatch(tag, /outline-none|outline-hidden|outline-0\b/);
    }
    const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    // In the base layer, so `focus-visible:-outline-offset-2` can pull the ring inside a box that
    // clips it. Outside every layer it beat the utility, and those rings were cut off at the edge.
    assert.match(css, /\n@layer base \{\n {2}:focus-visible \{\n {4}outline: 2px solid var\(--lit\);/);
  });

  it("draws its ring inside any box that scrolls sideways, where one outside would be cut off", () => {
    const src = new URL("../src/", import.meta.url);
    const inset = /focus-visible:-outline-offset-2/;
    const stops = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"))
      .flatMap((file) => tagsContaining(read(file), /overflow-x-auto/).filter(({ tag }) => /tabIndex=\{0\}/.test(tag)).map(({ tag }) => ({ file, tag })));
    assert.ok(stops.length >= 3, `found ${stops.length}`);
    assert.deepEqual(stops.filter(({ tag }) => !inset.test(tag)).map(({ file }) => file), []);
  });
});
