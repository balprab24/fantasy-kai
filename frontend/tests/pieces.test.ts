/**
 * The shared pieces and the two navs, rendered: what each one draws, and what it says to someone
 * who cannot see the drawing. The rule behind most of these is DESIGN.md's -- light is never the
 * only cue -- so every lamp and beam here is looked for beside its words.
 */
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { attribute, render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";

const { Beam, BeamLegend } = await import("../src/components/ui/Beam.tsx");
const { PracticeLamp, PracticeWeek } = await import("../src/components/ui/PracticeLamp.tsx");
const { OddsFork } = await import("../src/components/ui/OddsFork.tsx");
const { WeekLamps } = await import("../src/components/ui/WeekLamps.tsx");
const { Segmented } = await import("../src/components/ui/Segmented.tsx");
const { StatBox } = await import("../src/components/ui/StatBox.tsx");
const { TeamChip } = await import("../src/components/ui/TeamChip.tsx");
const { ThemeSwitch } = await import("../src/components/ui/ThemeSwitch.tsx");
const { DetailPanel } = await import("../src/components/ui/DetailPanel.tsx");
const { PosLabel } = await import("../src/components/ui/PosLabel.tsx");
const { Select } = await import("../src/components/ui/Select.tsx");
const { Section } = await import("../src/components/ui/Section.tsx");
const { TopNav } = await import("../src/components/shell/TopNav.tsx");
const { default: MorePage } = await import("../src/app/(app)/more/page.tsx");
const { TabBar } = await import("../src/components/shell/TabBar.tsx");
const { MORE_NAV, PRIMARY_NAV, isActive } = await import("../src/components/shell/nav.ts");
const { Providers } = await import("../src/app/providers.tsx");

/** The inline style of an opening tag, as a map. */
const style = (tag: string) =>
  Object.fromEntries((attribute(tag, "style") ?? "").split(";").map((rule) => rule.split(/:(.*)/).slice(0, 2)));
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

describe("Beam", () => {
  it("is drawing only: hidden from a screen reader, because its figure is printed beside it", () => {
    assert.equal(attribute(tags(render(Beam, { value: 5, max: 20, hue: "red" }), "span")[0], "aria-hidden"), "true");
  });

  it("is one solid bar when there is nothing to compare with", () => {
    const [track, solid, ...more] = tags(render(Beam, { value: 5, max: 20, hue: "red" }), "span");
    assert.equal(attribute(track, "data-beam"), "even");
    assert.equal(style(track)["--hue"], "red");
    assert.equal(style(solid).width, "25%");
    assert.deepEqual(more, []);
  });

  it("ends in the hot piece for points gained, and in an empty dashed one for points lost", () => {
    const [, solid, gained] = tags(render(Beam, { value: 15, max: 20, usual: 10, hue: "red" }), "span");
    assert.equal(style(solid).width, "50%");
    assert.deepEqual([style(gained).left, style(gained).width], ["50%", "25%"]);
    assert.match(gained, /\bbg-hot\b/);

    const [, less, lost] = tags(render(Beam, { value: 10, max: 20, usual: 15, hue: "red" }), "span");
    assert.equal(style(less).width, "50%");
    assert.deepEqual([style(lost).left, style(lost).width], ["50%", "25%"]);
    assert.match(lost, /\bborder-dashed\b/);
    assert.doesNotMatch(lost, /\bbg-/, "a loss is empty: it gives off no light");
  });

  it("has a legend that says what the two ends mean", () => {
    assert.equal(text(render(BeamLegend, {})), "Gained this week Lost this week");
  });
});

describe("PracticeLamp", () => {
  const WEEK = [
    { day: "Mon", practice: "full" },
    { day: "Tue", practice: "limited" },
    { day: "Wed", practice: "none" },
    { day: "Thu", practice: "today" },
    { day: "Fri", practice: "later" },
  ] as const;

  it("draws each of the five days differently", () => {
    const lamps = WEEK.map(({ practice }) => attribute(tags(render(PracticeLamp, { practice }), "span")[0], "class"));
    assert.deepEqual(lamps, ["lamp lamp-full", "lamp lamp-limited", "lamp lamp-ring", "lamp lamp-today", "lamp lamp-later"]);
  });

  it("stands beside its word in a practice week, and a day still to come says so out loud", () => {
    const html = render(PracticeWeek, { days: WEEK });
    assert.equal(text(html), "Mon Full Tue Limited Wed None Thu Today Fri Not yet");
    assert.match(html, /<span class="sr-only">Not yet<\/span>/);
    assert.equal(attribute(tags(html, "div")[0], "aria-label"), "Practice this week");
    for (const lamp of tags(html, "span").filter((t) => t.includes("data-lamp"))) assert.match(lamp, /aria-hidden="true"/);
  });

  it("never says DNP", () => {
    assert.doesNotMatch(text(render(PracticeWeek, { days: WEEK })), /DNP/);
  });
});

describe("OddsFork", () => {
  const chances = { full: 96.4, limited: 70.5, none: 16.6 };
  const arms = (html: string) => html.split(/(?=<span data-arm=)/).slice(1);

  it("shows the three chances side by side, in whole percent", () => {
    assert.equal(text(render(OddsFork, { chances, current: null })), "Full 96% Limited 71% None 17%");
  });

  it("raises the one he is in now, and says so for someone who cannot see it", () => {
    const [full, limited, none] = arms(render(OddsFork, { chances, current: "limited" }));
    assert.equal(text(limited), "Limited 71% where he is now");
    assert.match(limited, /\bbg-raise\b/);
    for (const other of [full, none]) {
      assert.doesNotMatch(other, /\bbg-raise\b/);
      assert.doesNotMatch(text(other), /now/);
    }
  });

  it("keeps a chance nobody can give apart from a chance of nothing", () => {
    const [full, , none] = arms(render(OddsFork, { chances: { full: null, limited: 50, none: 0 }, current: null }));
    assert.equal(text(full), "Full – not known");
    assert.equal(text(none), "None 0%");
  });
});

describe("WeekLamps", () => {
  const weeks = [
    { week: 1, state: "played", points: 6.2 },
    { week: 2, state: "played", points: 0, note: "RB61" },
    { week: 3, state: "out" },
    { week: 4, state: "bye" },
    { week: 5, state: "none" },
    { week: 6, state: "played", points: 27.8, note: "RB1" },
  ] as const;
  const html = render(WeekLamps, { weeks, hue: "red", label: "His season" });
  const items = html.split(/(?=<li)/).slice(1);

  it("prints every week's figure or its reason under the lamp", () => {
    assert.deepEqual(items.map(text), [
      "Week 1 6.2 points",
      "Week 2 0.0 points RB61",
      "Week 3 Out",
      "Week 4 Bye",
      "Week 5 No game",
      "Week 6 27.8 points RB1",
    ]);
  });

  it("burns brighter for more points, and draws a week he missed as a ring, a bye as a speck", () => {
    const lamps = items.map((li) => tags(li, "span").find((t) => /\blamp\b/.test(attribute(t, "class") ?? ""))!);
    const width = (i: number) => parseInt(style(lamps[i]).width);
    assert.ok(width(5) > width(0) && width(0) > width(1), "more points is not a bigger lamp");
    assert.ok(style(lamps[5])["box-shadow"], "his best week throws no light");
    assert.equal(style(lamps[1])["box-shadow"], undefined, "a week of nothing glows");
    assert.match(lamps[2], /\blamp-ring\b/);
    assert.match(lamps[4], /\blamp-ring\b/);
    assert.match(lamps[3], /\bbg-speck\b/);
  });

  it("scrolls inside itself, reachable by keyboard and named", () => {
    const [box] = tags(html, "div");
    assert.equal(attribute(box, "role"), "region");
    assert.equal(attribute(box, "tabindex"), "0");
    assert.equal(attribute(box, "aria-label"), "His season, scroll sideways for more weeks");
    assert.match(box, /\boverflow-x-auto\b/);
  });
});

describe("Segmented", () => {
  const options = [
    { value: "ALL", label: "All" },
    { value: "QB", label: "QB" },
    { value: "RB", label: "RB" },
  ];
  const html = render(Segmented, { legend: "Position", options, value: "QB", onChange: () => {} });

  it("is a named group of real radio buttons, so the browser gives it one Tab stop and the arrow keys", () => {
    assert.match(html, /^<fieldset[^>]*><legend class="sr-only">Position<\/legend>/);
    const inputs = tags(html, "input");
    assert.deepEqual(inputs.map((i) => attribute(i, "type")), ["radio", "radio", "radio"]);
    assert.deepEqual(inputs.map((i) => attribute(i, "value")), ["ALL", "QB", "RB"]);
    assert.equal(new Set(inputs.map((i) => attribute(i, "name"))).size, 1);
    assert.equal(text(html), "Position All QB RB");
  });

  it("has the chosen one checked, and nothing checked when nothing is chosen", () => {
    const checked = (value: string | null) =>
      tags(render(Segmented, { legend: "Position", options, value, onChange: () => {} }), "input")
        .filter((i) => /\schecked\b/.test(i))
        .map((i) => attribute(i, "value"));
    assert.deepEqual(checked("QB"), ["QB"]);
    assert.deepEqual(checked(null), []);
  });

  it("keeps two groups on one page apart: choosing in one must not clear the other", () => {
    const group = (legend: string) => createElement(Segmented, { key: legend, legend, options, value: "ALL", onChange: () => {} });
    const names = tags(renderToStaticMarkup(createElement(Fragment, null, group("One"), group("Two"))), "input").map((i) => attribute(i, "name"));
    assert.equal(new Set(names).size, 2);
  });

  it("shows where the keyboard is, although the radio itself is hidden", () => {
    assert.equal(count(html, /class="peer sr-only"/g), 3);
    assert.equal(count(html, /peer-focus-visible:outline-2/g), 3);
  });
});

describe("DetailPanel", () => {
  it("is a landmark named by what it is about", () => {
    const html = render(DetailPanel, { label: "Team needs", children: "Flex" });
    assert.match(html, /^<aside aria-label="Team needs"[^>]*>Flex<\/aside>$/);
  });

  it("stays put beside a list, unless it is told it is taller than a screen", () => {
    assert.match(render(DetailPanel, { label: "x", children: null }), /\blg:sticky\b/);
    assert.doesNotMatch(render(DetailPanel, { label: "x", sticky: false, children: null }), /\bsticky\b/);
  });
});

describe("StatBox", () => {
  it("always has its figure in it, and no ground when there is nothing to judge", () => {
    for (const tone of ["great", "good", "fair", "poor"] as const) {
      const html = render(StatBox, { tone, children: "12.4" });
      assert.equal(text(html), "12.4");
      assert.match(html, new RegExp(`\\bbg-${tone} text-on-${tone}\\b`));
    }
    assert.doesNotMatch(render(StatBox, { tone: "none", children: "–" }), /\bbg-/);
  });
});

describe("TeamChip", () => {
  it("is a drawing: the team is in words beside it", () => {
    const html = render(TeamChip, { team: "DET" });
    assert.equal(attribute(tags(html, "span")[0], "aria-hidden"), "true");
    assert.deepEqual(style(tags(html, "span")[0]), { background: "#0076b6", color: "#ffffff" });
  });

  it("is the page's own colours without a team, or for one we have no colour for", () => {
    assert.equal(text(render(TeamChip, { team: null })), "–");
    for (const team of [null, "XYZ"]) assert.match(render(TeamChip, { team }), /\bbg-chosen text-soft\b/);
  });
});

describe("ThemeSwitch", () => {
  it("is three buttons with their names on them, each saying whether it is on (owner decision 2026-12-27)", () => {
    const html = render(ThemeSwitch, {});
    assert.equal(text(html), "Dark Light Auto");
    assert.equal(attribute(tags(html, "div")[0], "aria-label"), "Theme");
    // The browser hasn't been asked yet, so none of them is.
    assert.deepEqual(tags(html, "button").map((b) => attribute(b, "aria-pressed")), ["false", "false", "false"]);
    assert.ok(tags(html, "button").every((b) => attribute(b, "aria-label") === null), "a label would hide the name that is on it");
  });

  it("is in the header where that has room for it, and on More below that, so there is always one and never two", () => {
    visit("/more");
    const header = render(Providers, { children: createElement(TopNav) });
    assert.match(tags(header, "div").find((d) => attribute(d, "aria-label") === "Theme")!, /\bmax-lg:hidden\b/);
    const more = render(MorePage, {});
    assert.match(text(more), /Theme Auto follows this device Dark Light Auto$/);
    assert.match(tags(more, "section").at(-1)!, /\blg:hidden\b/);
  });

  it("keeps its place and says nothing until the browser has been asked what was chosen", () => {
    assert.match(tags(render(ThemeSwitch, {}), "div")[0], /\binvisible\b/);
  });
});

describe("the smaller pieces", () => {
  it("PosLabel names the position, the place at it and the team, or says there is no team", () => {
    assert.equal(text(render(PosLabel, { position: "RB", rank: 1, team: "DET" })), "RB1, Lions");
    assert.equal(text(render(PosLabel, { position: "RB", team: null })), "RB, no team");
    assert.equal(text(render(PosLabel, { position: "RB", rank: 4 })), "RB4");
    assert.equal(attribute(render(PosLabel, { position: "RB", rank: 1 }), "title"), "1st running back on this board");
  });

  it("Select is a native select with a name", () => {
    const html = render(Select, { label: "Season", defaultValue: "2025", children: createElement("option", null, "2025") });
    assert.equal(attribute(tags(html, "select")[0], "aria-label"), "Season");
    assert.match(tags(html, "svg")[0], /aria-hidden="true"/);
  });

  it("Section is named by its own heading", () => {
    const html = render(Section, { title: "Standings", children: "rows" });
    const heading = tags(html, "h2")[0];
    assert.equal(attribute(tags(html, "section")[0], "aria-labelledby"), attribute(heading, "id"));
    assert.equal(text(html), "Standings rows");
  });
});

describe("the nav", () => {
  const top = () => render(Providers, { children: createElement(TopNav) });
  const bar = () => render(TabBar, {});
  /** The links inside the element named "Main": label, address, and whether it is the page now. */
  const links = (html: string) => {
    const nav = /<nav aria-label="Main"[\s\S]*?<\/nav>/.exec(html)![0];
    return nav.split(/(?=<a )/).slice(1).map((a) => {
      const [tag] = tags(a, "a");
      return { label: text(a), href: attribute(tag, "href"), current: attribute(tag, "aria-current") };
    });
  };

  it("has the six pages that exist, in the rulebook's order (owner decision 2026-12-27), with This week inside Rankings", () => {
    visit("/");
    assert.deepEqual(
      links(top()).map(({ label, href }) => [label, href]),
      [["My Teams", "/teams"], ["Rankings", "/rankings"], ["Games", "/games"], ["Injuries", "/injuries"],
      ["Kickers, defenses", "/streamers"], ["Scoring", "/profiles"], ["More", "/more"]],
    );
    const rulebook = readFileSync(new URL("../../DESIGN.md", import.meta.url), "utf8");
    const order = /^- Nav: (.*?)\. Phone tabs: (.*?)\. A page joins/m.exec(rulebook)!;
    const names = (list: string) => list.replace("Kickers and defenses", "Kickers, defenses").split(/, (?!defenses)/);
    const there = links(top()).map((l) => l.label);
    assert.deepEqual(names(order[1]).filter((name) => there.includes(name)), there.slice(0, -1));
    assert.deepEqual(names(order[2]), links(bar()).map((l) => l.label));
    // Six don't fit across a tablet beside the theme: there the ones a phone keeps under More are under More too.
    const nav = /<nav aria-label="Main"[\s\S]*?<\/nav>/.exec(top())![0];
    const narrow = tags(nav, "a").filter((a) => !a.includes("max-xl:hidden")).map((a) => attribute(a, "href"));
    assert.deepEqual(narrow, links(bar()).map((l) => l.href));
    assert.deepEqual(tags(nav, "a").filter((a) => / xl:hidden/.test(a)).map((a) => attribute(a, "href")), ["/more"]);
  });

  it("shows five on a phone: four pages, and More for the rest", () => {
    visit("/injuries");
    assert.deepEqual(
      links(bar()).map(({ label, href }) => [label, href]),
      [["My Teams", "/teams"], ["Rankings", "/rankings"], ["Games", "/games"], ["Injuries", "/injuries"], ["More", "/more"]],
    );
    // Together the bar and More are the desktop's list: no page is reachable from only one of the two.
    const reachable = [...links(bar()).slice(0, -1).map((l) => l.href), ...MORE_NAV.map((item) => item.href)];
    assert.deepEqual(reachable.sort(), links(top()).map((l) => l.href).filter((href) => href !== "/more").sort());
    assert.deepEqual(MORE_NAV.map((item) => item.label), ["Kickers and defenses", "Scoring"]);
    for (const { label, about } of MORE_NAV) assert.ok(about, `${label} says nothing about itself on More`);
  });

  it("lights More on the pages it leads to, and says it is the page only on More itself", () => {
    const more = (at: string) => {
      visit(at);
      return links(bar()).at(-1)!.current;
    };
    assert.deepEqual(["/more", "/streamers", "/profiles", "/teams/4", "/rankings"].map(more), ["page", "true", "true", null, null]);
  });

  it("has the way back to More on a phone in place of the brand, on the two pages More leads to", () => {
    const header = (at: string) => {
      visit(at);
      return top().split("<nav")[0];
    };
    for (const at of ["/streamers", "/profiles"]) assert.match(text(header(at)), /^More /, at);
    for (const at of ["/teams", "/injuries", "/rankings"]) assert.doesNotMatch(text(header(at)), /More/, at);
  });

  it("links only to pages that exist", () => {
    for (const { label, href } of [...PRIMARY_NAV, { label: "More", href: "/more" }]) {
      assert.ok(existsSync(new URL(`../src/app/(app)${href}/page.tsx`, import.meta.url)), `${label} leads to ${href}, which is no page`);
    }
  });

  it("marks the page you are on, and the pages under it, and nothing else", () => {
    const current = (at: string) => {
      visit(at);
      return links(top()).filter((l) => l.current === "page").map((l) => l.label);
    };
    assert.deepEqual(current("/rankings"), ["Rankings"]);
    assert.deepEqual(current("/teams/4"), ["My Teams"]);
    assert.deepEqual(current("/players/344"), []);
    assert.equal(isActive("/teams", "/teamsheet"), false);
    assert.equal(isActive("/", "/rankings"), false);
  });

  it("gives a thumb more than 44px on the phone's bar, which only a phone shows", () => {
    visit("/rankings");
    const html = bar();
    assert.match(tags(html, "nav")[0], /\bmd:hidden\b/);
    for (const link of tags(html, "a")) {
      assert.ok(Number(/\bh-\[(\d+)px\]/.exec(link)?.[1]) >= 44, link);
    }
  });
});
