/**
 * Dark, light and Auto (lib/theme.ts): what a stored choice means, and that the one script which runs before the
 * page is drawn decides exactly what the app would have.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";
import { GROUND, PREFERS_LIGHT, THEMES, THEME_KEY, THEME_SCRIPT, nextTheme, paletteOf, themeFrom } from "../src/lib/theme.ts";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

describe("the choice", () => {
  it("is dark until somebody chooses, and for anything a browser should not have stored", () => {
    for (const stored of [null, "", "dark", "LIGHT", "<script>", "light "]) assert.equal(themeFrom(stored), "dark", String(stored));
    assert.deepEqual([themeFrom("light"), themeFrom("auto")], ["light", "auto"]);
  });

  it("follows the computer on Auto, and only then", () => {
    assert.deepEqual([paletteOf("auto", true), paletteOf("auto", false)], ["light", "dark"]);
    assert.deepEqual([paletteOf("dark", true), paletteOf("light", false)], ["dark", "light"]);
  });

  it("goes through all three on a phone's one button, and round again", () => {
    assert.deepEqual(THEMES.map((t) => t.value), ["dark", "light", "auto"]);
    assert.deepEqual(THEMES.map((t) => nextTheme(t.value)), ["light", "auto", "dark"]);
  });
});

describe("the script that runs before the page is drawn", () => {
  /** What it leaves the page as, in a browser with this stored and this preference. */
  function run(stored: string | null | Error, prefersLight: boolean) {
    const dataset = { theme: "dark" };
    const meta = { content: GROUND.dark };
    runInNewContext(THEME_SCRIPT, {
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
        const theme = paletteOf(themeFrom(stored), prefersLight);
        assert.deepEqual(run(stored, prefersLight), { theme, ground: GROUND[theme] }, `${stored}, prefers light: ${prefersLight}`);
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
