/**
 * Dark, light and Auto (lib/theme.ts): what a stored choice means, and that the one script which runs before the
 * page is drawn decides exactly what the app would have.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";
import { GROUND, PREFERS_LIGHT, THEMES, THEME_KEY, THEME_SCRIPT, paletteOf, themeFrom } from "../src/lib/theme.ts";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

describe("the choice", () => {
  it("is dark until somebody chooses, and for anything a browser should not have stored", () => {
    for (const stored of [null, "", "dark", "LIGHT", "<script>", "light "]) assert.equal(themeFrom(stored), "dark", String(stored));
    assert.deepEqual([themeFrom("light"), themeFrom("auto")], ["light", "auto"]);
  });

  it("follows the computer on Auto, and only then", () => {
    assert.deepEqual([paletteOf("auto", true, "/rankings"), paletteOf("auto", false, "/rankings")], ["light", "dark"]);
    assert.deepEqual([paletteOf("dark", true, "/rankings"), paletteOf("light", false, "/rankings")], ["dark", "light"]);
  });

  it("is one of three, dark first", () => {
    assert.deepEqual(THEMES.map((t) => t.value), ["dark", "light", "auto"]);
  });

  it("is about every page but the landing, which is dark whatever was chosen", () => {
    for (const theme of ["dark", "light", "auto"] as const) assert.equal(paletteOf(theme, true, "/"), "dark", theme);
    for (const path of ["/login", "/register", "/more", "/profiles", "/teams", "/players/4"]) assert.equal(paletteOf("light", false, path), "light", path);
  });
});

describe("the script that runs before the page is drawn", () => {
  /** What it leaves the page as, in a browser with this stored and this preference. */
  function run(stored: string | null | Error, prefersLight: boolean, pathname = "/rankings") {
    const dataset = { theme: "dark" };
    const meta = { content: GROUND.dark };
    runInNewContext(THEME_SCRIPT, {
      location: { pathname },
      localStorage: {
        getItem(key: string) {
          assert.equal(key, THEME_KEY);
          if (stored instanceof Error) throw stored;
          return stored;
        },
      },
      matchMedia(query: string) {
        assert.equal(query, PREFERS_LIGHT);
        return { matches: prefersLight };
      },
      document: { documentElement: { dataset }, querySelector: () => meta },
    });
    return { theme: dataset.theme, ground: meta.content };
  }

  it("agrees with the app about every choice, on every computer", () => {
    for (const stored of [null, "dark", "light", "auto", "purple"]) {
      for (const prefersLight of [true, false]) {
        for (const path of ["/", "/rankings", "/login"]) {
          const theme = paletteOf(themeFrom(stored), prefersLight, path);
          assert.deepEqual(run(stored, prefersLight, path), { theme, ground: GROUND[theme] }, `${stored}, prefers light: ${prefersLight}, ${path}`);
        }
      }
    }
  });

  it("leaves the page dark when the browser won't say what was stored", () => {
    assert.deepEqual(run(new Error("storage is blocked"), true), { theme: "dark", ground: GROUND.dark });
  });

  it("is on every page, first in the head, with the request's nonce or the browser would refuse it", () => {
    const layout = read("app/layout.tsx");
    assert.match(layout, /<head>\s*(\{\/\*[\s\S]*?\*\/\}\s*)?<script[^>]*nonce=\{nonce\}[^>]*dangerouslySetInnerHTML=\{\{ __html: THEME_SCRIPT \}\}/);
    assert.match(layout, /headers\(\)\)?\)?\.get\("x-nonce"\)/);
    assert.match(read("proxy.ts"), /set\("x-nonce", nonce\)/);
  });
});

it("the browser's frame round the page is the page's own ground, in both", () => {
  const css = read("app/globals.css");
  const nights = [...css.matchAll(/--night: (#[0-9a-f]{6})/g)].map((m) => m[1]);
  assert.deepEqual(nights, [GROUND.dark, GROUND.light]);
});
