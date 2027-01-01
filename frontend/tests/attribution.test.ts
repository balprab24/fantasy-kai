/**
 * Who the data is from (components/Attribution.tsx): all of it on the public pages and on /sources, and one link to that on
 * every signed-in page. It is what the licenses of the data ask for, so a word or a link lost here is a license not kept.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { attribute, render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";

const { Attribution, ListSources, SourcesFooter } = await import("../src/components/Attribution.tsx");
const { default: SourcesPage } = await import("../src/app/sources/page.tsx");
const { AuthProvider } = await import("../src/lib/auth.tsx");
const { isMemberRoute, routeFor } = await import("../src/lib/memberHint.ts");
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

  it("are on every public page: both layouts carry them", () => {
    for (const layout of ["app/(site)/layout.tsx", "app/(auth)/layout.tsx"]) {
      assert.match(readFileSync(new URL(`../src/${layout}`, import.meta.url), "utf8"), /<Attribution [^>]*\/>/, layout);
    }
  });
});

describe("the page the link opens", () => {
  visit("/sources");
  const page = render(() => createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AuthProvider, null, createElement(SourcesPage))), {});
  const main = page.split("<dl")[1].split("</dl>")[0];
  const there = tags(main, "a").map((a) => attribute(a, "href"));
  const words = text(main).replace(/ ([,.])/g, "$1");

  it("opens signed out: no gate round it, and nobody is sent to sign in on the way", () => {
    assert.equal(isMemberRoute("/sources"), false);
    for (const member of [true, false]) assert.equal(routeFor("/sources", "", member), null);
    // `page` was drawn with nobody signed in.
    assert.match(text(page), /Data sources/);
    assert.doesNotMatch(readFileSync(new URL("../src/app/sources/page.tsx", import.meta.url), "utf8"), /RequireAccount/);
  });

  it("names every source and license, with their links", () => {
    for (const named of [
      "Stats, injuries and lines from nflverse, used under CC BY 4.0.",
      "Expected points from ffopportunity by ffverse, used under CC BY-SA 4.0. Our projections are partly made from them, and that part carries the same license.",
      "Forecasts from the National Weather Service.",
      "Map from Mapzen terrain tiles and the Census Bureau.",
      "Player identifiers from Sleeper.",
      "Draft position from Fantasy Football Calculator.",
      "Not affiliated with or endorsed by the NFL.",
      "No expert rankings are used anywhere: consensus here means the market, which is real drafts, real roster rates and real lines.",
    ]) assert.ok(words.includes(named), named);
    // A grid or a flex row would put each link in a sentence on a line of its own.
    for (const says of tags(page, "dd")) assert.doesNotMatch(attribute(says, "class") ?? "", /\b(grid|flex)\b/);
    assert.deepEqual(there, [
      "https://github.com/nflverse/nflverse-data", "https://creativecommons.org/licenses/by/4.0/",
      "https://github.com/ffverse/ffopportunity", "https://creativecommons.org/licenses/by-sa/4.0/",
      "https://www.weather.gov/", "https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
      "https://docs.sleeper.com/", "https://fantasyfootballcalculator.com/",
    ]);
    // Nothing the public footer says is missing here.
    assert.deepEqual(links, there);
  });
});

describe("the link a signed-in page ends with", () => {
  const LINK = /^<a [^>]*href="\/sources"/;

  it("is in the frame of every one of them, but for the page it opens", () => {
    assert.match(readFileSync(new URL("../src/components/shell/AppShell.tsx", import.meta.url), "utf8"), /<SourcesFooter \/>/);
    const footer = render(SourcesFooter, {});
    assert.equal(text(footer), "Data sources");
    assert.match(tags(footer, "a")[0], LINK);
  });

  it("is at the end of what scrolls where a laptop's page is one screen, and the footer goes only while it is", () => {
    for (const from of ["md", "wide"] as const) {
      const list = render(ListSources, { from });
      assert.equal(text(list), "Data sources");
      assert.match(tags(list, "a")[0], LINK);
      assert.match(tags(list, "div")[0], new RegExp(`data-sources="${from}"[^>]*\\bmax-${from}:hidden\\b`));
    }
    // A list on its way holds the page still already.
    assert.match(tags(render(ListSkeleton, {}), "div")[0], /data-sources="md"/);
    const footer = attribute(tags(render(SourcesFooter, {}), "footer")[0], "class")!;
    assert.deepEqual(footer.split(" ").filter((c) => c.endsWith("hidden")), ["md:in-[body:has([data-sources=md])]:hidden", "wide:in-[body:has([data-sources=wide])]:hidden"]);
  });
});
