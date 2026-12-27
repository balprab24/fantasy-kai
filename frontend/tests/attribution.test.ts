/**
 * The credits every page carries (components/Attribution.tsx). They are what the licenses of the data ask
 * for, so a word or a link lost here is a license not kept.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { attribute, render, tags, text } from "./support/components.ts";

const { Attribution, ListCredits } = await import("../src/components/Attribution.tsx");
const { ListSkeleton } = await import("../src/components/ui/ListTable.tsx");
const html = render(Attribution, {});
const links = tags(html, "a").map((a) => attribute(a, "href"));
/** The page puts a space where a link ends, before the comma or the period. */
const said = text(html).replace(/ ([,.])/g, "$1");

describe("the credits in the footer", () => {
  it("name ffopportunity and its license, and pass the license on", () => {
    assert.ok(
      said.includes(
        "Expected points from ffopportunity by ffverse, used under CC BY-SA 4.0. " +
          "Our projections are partly made from them, and that part carries the same license.",
      ),
      said,
    );
    assert.ok(links.includes("https://github.com/ffverse/ffopportunity"));
    assert.ok(links.includes("https://creativecommons.org/licenses/by-sa/4.0/"));
  });

  it("still name nflverse and its license", () => {
    assert.match(said, /^Stats, injuries and lines from nflverse, used under CC BY 4\.0\./);
    assert.ok(links.includes("https://github.com/nflverse/nflverse-data"));
    assert.ok(links.includes("https://creativecommons.org/licenses/by/4.0/"));
  });

  it("are on every page: every layout carries them", () => {
    for (const layout of ["components/shell/AppShell.tsx", "app/(site)/layout.tsx", "app/(auth)/layout.tsx"]) {
      assert.match(readFileSync(new URL(`../src/${layout}`, import.meta.url), "utf8"), /<Attribution [^>]*\/>/, layout);
    }
  });

  it("are at the end of a list that is a laptop's one screen, word for word, and the footer goes only while they are", () => {
    const list = render(ListCredits, {});
    assert.equal(text(list), text(html));
    assert.deepEqual(tags(list, "a"), tags(html, "a"));
    assert.match(tags(list, "div")[0], /data-list-credits="md"[^>]*\bmax-md:hidden\b/);
    // Games is one screen only from `wide`, so under that its footer stays.
    assert.match(tags(render(ListCredits, { from: "wide" }), "div")[0], /data-list-credits="wide"[^>]*\bmax-wide:hidden\b/);
    // A list on its way holds the page still already.
    assert.match(tags(render(ListSkeleton, {}), "div")[0], /data-list-credits="md"/);
    const footer = attribute(tags(html, "footer")[0], "class")!;
    assert.deepEqual(footer.split(" ").filter((c) => c.endsWith("hidden")), ["md:in-[body:has([data-list-credits=md])]:hidden", "wide:in-[body:has([data-list-credits=wide])]:hidden"]);
  });
});
