/**
 * Every signed-in page in a real browser: what a laptop shows without scrolling, and what must hold at every width. The
 * numbers are the owner's spec (AIR.md, 2026-12-31) and the sizes themselves are held in sizes.test.ts.
 *
 * It needs Google Chrome (support/browser.ts). CI has it, and fails without it. On a machine that has none these are
 * skipped, and say so.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { CHROME, openBrowser, type Browser, type Screen } from "./support/browser.ts";
import { render, text } from "./support/components.ts";
import { visit } from "./support/next.ts";
import type {
  CareerResponse, GameWeek, GamelogResponse, InjuryWeek, League, LeagueMatchup, LeagueRoster, LeagueTable, LeagueWaivers, PlayerDetail,
  PlayerProjection, ProjectionBoard, StreamerWeek, TeamNeedsView,
} from "../src/lib/types.ts";

const { AuthProvider } = await import("../src/lib/auth.tsx");
const { AppShell } = await import("../src/components/shell/AppShell.tsx");
const { RankingsWorkspace } = await import("../src/components/rankings/RankingsWorkspace.tsx");
const { GamesWorkspace } = await import("../src/components/games/GamesWorkspace.tsx");
const { InjuriesWorkspace } = await import("../src/components/injuries/InjuriesWorkspace.tsx");
const { StreamersWorkspace } = await import("../src/components/streamers/StreamersWorkspace.tsx");
const { PlayerWorkspace } = await import("../src/components/player/PlayerWorkspace.tsx");
const { Leagues } = await import("../src/components/leagues/Leagues.tsx");
const { LeagueShell } = await import("../src/components/leagues/LeagueShell.tsx");
const { LeagueView } = await import("../src/components/leagues/LeagueView.tsx");
const { MatchupView } = await import("../src/components/leagues/MatchupView.tsx");
const { RosterView } = await import("../src/components/leagues/RosterView.tsx");
const { WaiversView } = await import("../src/components/leagues/WaiversView.tsx");
const { RulesetBuilder } = await import("../src/components/RulesetBuilder.tsx");
const { default: MorePage } = await import("../src/app/(app)/more/page.tsx");
const { default: ProfilesPage } = await import("../src/app/(app)/profiles/page.tsx");
const { currentSeason } = await import("../src/lib/season.ts");

const fixture = <T,>(name: string) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), "utf8")) as T;
const board = fixture<ProjectionBoard>("projection-board-week-counted");
const week = fixture<{ streamers: StreamerWeek; games: GameWeek; injuries: InjuryWeek }>("streamers");
const man = fixture<{ player: PlayerDetail; projection: PlayerProjection; career: CareerResponse; gamelog: GamelogResponse; injuries: InjuryWeek }>("player-page");
interface LeagueAnswers { league: League; table: LeagueTable; matchup: LeagueMatchup; roster: LeagueRoster; waivers: LeagueWaivers; needs: TeamNeedsView }
const { regular } = fixture<{ regular: LeagueAnswers }>("league-pages");

const [HALF_PPR, OWN] = [2, 9];
const SEASON = 2026;

/** Forty players, as a real list has them: the longest names on it, and points that fall from 25 to 9. */
const NAMES = ["Amon-Ra St. Brown", "Jaxon Smith-Njigba", "Marquez Valdes-Scantling", "Josh Allen", "Clyde Edwards-Helaire", "Bo Nix", "Christian McCaffrey", "Nick Westbrook-Ikhine"];
const forty = Array.from({ length: 40 }, (_, i) => {
  const row = board.page.content[i % 2];
  return { ...row, playerId: 9000 + i, name: NAMES[i % NAMES.length], rank: i + 1, positionRank: i + 1, points: 25 - i * 0.4, position: ["QB", "RB", "WR", "TE"][i % 4] };
}) as ProjectionBoard["page"]["content"];

/** The picks, with what each number is made of: the answer that was kept is from before the API sent that. */
const streamers: StreamerWeek = {
  ...week.streamers,
  defenses: week.streamers.defenses.map((d) => ({ ...d, parts: [{ stat: "sacks", value: 2.4, rate: 1, points: 2.4 }, { stat: "interceptions", value: 0.8, rate: 2, points: 1.6 }] })),
  kickers: week.streamers.kickers.map((k) => ({ ...k, parts: [] })),
};

/** The league with two more teams, which is the size most leagues are. */
const twelve: LeagueTable = {
  ...regular.table,
  teams: [...regular.table.teams, ...["Eleventh Hour", "Dozen Matters"].map((name, i) => ({ ...regular.table.teams.at(-1)!, externalTeamId: `more-${i}`, name, rank: 11 + i, mine: false }))],
};

/** One page inside the site's own frame, with its answers in. */
function page(path: string, inside: ReactNode, search = ""): string {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const { page: rows, ...envelope } = board;
  const set = (key: unknown[], answer: unknown) => client.setQueryData(key, answer);
  set(["profiles"], [{ id: HALF_PPR, name: "Half PPR", preset: true }, { id: 3, name: "Full PPR", preset: true }, { id: OWN, name: "Two flex, six points a passing touchdown", preset: false }]);
  // The pages for a week open with the member's own scoring, and a player's with whichever was picked last.
  for (const profile of [HALF_PPR, OWN]) {
    set(["week-board", profile, null], { ...envelope, rows: forty, total: rows.content.length });
    set(["rankings-board", profile, currentSeason(), null, "season"], { pages: [{ content: [], page: 0, size: 200, total: 0, totalPages: 1 }], pageParams: [0] });
    set(["injuries", profile], week.injuries);
    set(["projection", man.player.id, profile], man.projection);
    set(["career", man.player.id, profile], man.career);
    set(["gamelog", man.player.id, profile, SEASON], man.gamelog);
  }
  set(["games"], week.games);
  set(["injuries", null], week.injuries);
  // Thursday noon Eastern, before the first game of that week.
  for (const league of [regular.league.id, null]) client.setQueryData(["streamers", league], streamers, { updatedAt: Date.parse("2026-12-24T17:00:00Z") });
  const { league } = regular;
  set(["leagues"], [{ id: league.id, platform: league.platform, externalLeagueId: league.externalLeagueId, season: league.season, name: league.name, numTeams: league.numTeams, myTeamName: "My team", syncedAt: league.syncedAt }]);
  set(["league", league.id], league);
  set(["league-needs", league.id], regular.needs);
  for (const view of ["table", "matchup", "roster", "waivers"] as const) set(["league-page", league.id, view, ""], view === "table" ? twelve : regular[view]);
  set(["player", man.player.id], man.player);
  visit(path, search);
  try {
    return render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(AppShell, null, inside))), {});
  } finally {
    client.clear();
  }
}
/** What each page must say, or it drew a loading or a failed one and nothing here would mean anything. */
const SAYS: Record<string, RegExp> = {
  Rankings: /Marquez Valdes-Scantling/, "Rankings, the reasons": /Marquez Valdes-Scantling/, "Rankings, the weeks": /Marquez Valdes-Scantling/,
  "Rankings, defenses": /Saints/, "Rankings, kickers": /Cameron Dicker|Aubrey/, Games: / at /, Injuries: /Limited|Out/, "Kickers and defenses": /Pick up the Saints/, League: /You/, Matchup: /spot by spot/, Roster: /Bench/,
  Waivers: /Everyone else who’s free/, "My Teams": /Connect a league/, Scoring: /Two flex/, "A new ruleset": /Touchdowns/, "A player": /Josh Jacobs/, More: /Scoring/,
};
const inLeague = (view: string, inside: ReactNode) => page(`/teams/${regular.league.id}${view}`, createElement(LeagueShell, { id: regular.league.id } as ComponentProps<typeof LeagueShell>, inside));

const PAGES: Record<string, () => string> = {
  Rankings: () => page("/rankings", createElement(RankingsWorkspace)),
  "Rankings, the reasons": () => page("/rankings", createElement(RankingsWorkspace), "?cols=reasons"),
  "Rankings, the weeks": () => page("/rankings", createElement(RankingsWorkspace), "?cols=weeks"),
  "Rankings, defenses": () => page("/rankings", createElement(RankingsWorkspace), "?pos=DEF"),
  "Rankings, kickers": () => page("/rankings", createElement(RankingsWorkspace), "?pos=K"),
  Games: () => page("/games", createElement(GamesWorkspace)),
  Injuries: () => page("/injuries", createElement(InjuriesWorkspace)),
  "Kickers and defenses": () => page("/streamers", createElement(StreamersWorkspace)),
  League: () => inLeague("", createElement(LeagueView)),
  Matchup: () => inLeague("/matchup", createElement(MatchupView)),
  Roster: () => inLeague("/roster", createElement(RosterView)),
  Waivers: () => inLeague("/waivers", createElement(WaiversView)),
  "My Teams": () => page("/teams/add", createElement(Leagues)),
  Scoring: () => page("/profiles", createElement(ProfilesPage)),
  "A new ruleset": () => page("/profiles", createElement("div", { className: "page-width" }, createElement(RulesetBuilder, { onSave: () => {}, onCancel: () => {}, saving: false, serverError: null }))),
  "A player": () => page(`/players/${man.player.id}`, createElement(PlayerWorkspace, { playerId: man.player.id })),
  More: () => page("/more", createElement(MorePage)),
};

/** What a page looks like. It runs in the browser, so it can use nothing from this file. */
function read() {
  const root = document.querySelector("[data-app]")!;
  const touch = matchMedia("(pointer: coarse)").matches;
  const shown = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden" && !e.closest(".sr-only") && getComputedStyle(e).clip === "auto";
  const all = [...root.querySelectorAll<HTMLElement>("*")].filter(shown);
  const said = (e: Element) => (e.getAttribute("aria-label") ?? e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40) || e.tagName;
  const words = (e: Element) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim() !== "");

  /** Where a press lands: the thing itself, or as far as its `::after`, its label or its row reaches. */
  const target = (e: HTMLElement) => {
    const row = e.closest("[data-player-row], [data-injury-row]");
    const own = (row ?? e).getBoundingClientRect();
    let { left, top, width, height } = own;
    const reach = getComputedStyle(e, "::after");
    if (!row && reach.content !== "none" && reach.position === "absolute") {
      const [t, r, b, l] = [reach.top, reach.right, reach.bottom, reach.left].map((v) => parseFloat(v) || 0);
      if (getComputedStyle(e).position !== "static") [left, top, width, height] = [left + l, top + t, width - l - r, height - t - b];
      else ({ left, top, width, height } = (e.closest("tr, li") ?? e).getBoundingClientRect());
    }
    const label = e.closest("label")?.getBoundingClientRect();
    if (label && label.height > height) ({ left, top, width, height } = label);
    return { said: said(e), left, top, width, height, inText: getComputedStyle(e).display === "inline" };
  };
  // A segment's own input is hidden, and what is pressed is its label.
  const targets = all.filter((e) => e.matches("a, button, select, summary, input:not([type=hidden]), label:has(input.sr-only)")).map(target);
  const beside = (a: (typeof targets)[0], b: (typeof targets)[0]) => {
    const gap = Math.max(a.left - (b.left + b.width), b.left - (a.left + a.width));
    return a !== b && Math.abs(a.top - b.top) < 6 && gap > -1 && gap < 8;
  };
  /** Words wholly outside a box that hides what doesn't fit, and can't be scrolled to: on the page, and nobody can see them. */
  const lost = (e: Element) => {
    const own = e.getBoundingClientRect();
    for (let box = e.parentElement; box && box !== root; box = box.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(box);
      if (/auto|scroll/.test(overflowX + overflowY)) return false;
      const { left, right, top, bottom } = box.getBoundingClientRect();
      if (/hidden|clip/.test(overflowY) && (own.top >= bottom - 1 || own.bottom <= top + 1)) return true;
      if (/hidden|clip/.test(overflowX) && (own.left >= right - 1 || own.right <= left + 1)) return true;
    }
    return false;
  };
  const name = (t: (typeof targets)[0]) => `${t.said} (${Math.round(t.width)}x${Math.round(t.height)})`;
  // Every row that is whole on the first screen, in the list's own frame and above whatever is stuck to the bottom.
  const whole = (selector: string) =>
    [...document.querySelectorAll(selector)].filter((e) => {
      const { top, bottom } = e.getBoundingClientRect();
      const frame = e.closest("[role=region]")?.getBoundingClientRect();
      return top >= (frame?.top ?? 0) && bottom <= Math.min(innerHeight, frame?.bottom ?? innerHeight) + 0.5;
    }).length;
  // What is written under the page's list: after its last row, outside the panel beside it and the info button's dialog.
  // More ends with a setting, not a list.
  const apart = "aside, [popover], dialog, nav, .sr-only, [aria-labelledby=theme]";
  const last = [...document.querySelectorAll("main :is(tr, li, input, select)")].filter((e) => shown(e) && !e.closest(apart)).at(-1);
  const under = !last ? [] : all.filter((e) => words(e) && e.closest("main, footer") && !e.closest(`${apart}, button`) && last.compareDocumentPosition(e) === Node.DOCUMENT_POSITION_FOLLOWING);
  return {
    listed: last !== undefined,
    under: under.map(said),
    sideways: document.documentElement.scrollWidth - innerWidth,
    tiny: all.filter((e) => words(e) && !e.closest("svg") && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => `${said(e)} (${getComputedStyle(e).fontSize})`),
    short: targets.filter((t) => t.height < (touch ? 44 : 24) - 0.6 || (!touch && t.width < 24 - 0.6)).map(name),
    crowded: touch ? [] : targets.filter((t) => t.height < 28 - 0.6 && !t.inText && targets.some((other) => beside(t, other))).map(name),
    cut: all.filter((e) => words(e) && getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1 && !e.closest("[title]") && !e.matches("select")).map(said),
    lost: all.filter((e) => words(e) && lost(e)).map(said),
    players: whole("[data-player-row]"),
    free: whole("main tr:has(button[class*=min-h-press])"),
    open: document.querySelectorAll("main li h2 [aria-expanded=true]").length,
    teams: whole("main li:has(> h2, > * > h2, > * > * > h2)"),
    // The licenses want it on every page: at the end of the list or in the footer, never twice, and not where it's cut off.
    sources: [...document.querySelectorAll('a[href="/sources"]')].filter((e) => shown(e) && !lost(e) && said(e) === "Data sources").length,
    fields: all.filter((e) => e.matches("input:not([type=radio]):not([type=checkbox]), select")).map((e) => parseFloat(getComputedStyle(e).fontSize)),
  };
}
type Look = ReturnType<typeof read>;

const WIDTHS: Record<string, Screen> = {
  "1710": { width: 1710, height: 951 },
  "1280": { width: 1280, height: 720 },
  "1024": { width: 1024, height: 768 },
  "761": { width: 761, height: 951 },
  // The narrowest window with a panel beside the list.
  "1180": { width: 1180, height: 720 },
  // The two laptops at 200% zoom.
  "855": { width: 855, height: 475 },
  "640": { width: 640, height: 360 },
  phone: { width: 390, height: 844, touch: true },
  tablet: { width: 1024, height: 768, touch: true },
};

describe("every signed-in page, in a browser", { skip: CHROME || process.env.CI ? false : "Google Chrome isn't here: set CHROME=<path>" }, () => {
  let browser: Browser;
  const looks = new Map<string, Record<string, Look>>();
  before(async () => {
    browser = await openBrowser();
    await Promise.all(
      Object.entries(PAGES).map(async ([name, html]) => {
        const drawn = html();
        assert.match(text(drawn), SAYS[name], name);
        assert.doesNotMatch(drawn, /animate-pulse|data-skeleton/, name);
        const seen = await browser.look(drawn, Object.values(WIDTHS), read);
        looks.set(name, Object.fromEntries(Object.keys(WIDTHS).map((width, i) => [width, seen[i]])));
      }),
    );
  });
  after(() => browser?.close());

  /** Everything any page said at these widths, each with where. */
  const everywhere = (what: (look: Look) => readonly string[], widths = Object.keys(WIDTHS)) =>
    [...looks].flatMap(([name, at]) => widths.flatMap((width) => what(at[width]).map((said) => `${name} at ${width}: ${said}`)));
  const MOUSE = Object.keys(WIDTHS).filter((width) => !WIDTHS[width].touch);
  const LAPTOP = MOUSE.filter((width) => WIDTHS[width].width >= 761);

  it("shows at least 16 players on Rankings at 1710 by 951, and at least 11 at 1280 by 720", () => {
    const { 1710: wide, 1280: small } = looks.get("Rankings")!;
    assert.ok(wide.players >= 16, `${wide.players} at 1710`);
    assert.ok(small.players >= 11, `${small.players} at 1280`);
  });

  it("shows at least 16 free players on Waivers at 1710 by 951", () => {
    const { free } = looks.get("Waivers")!["1710"];
    assert.ok(free >= 16, `${free}`);
  });

  it("shows at least 8 teams of a league at 1710 by 951, with the member's own open", () => {
    const { teams, open } = looks.get("League")!["1710"];
    assert.ok(teams >= 8, `${teams}`);
    assert.equal(open, 1);
  });

  it("never scrolls sideways, at any width or at 200% zoom", () => {
    assert.deepEqual(everywhere(({ sideways }) => (sideways > 0 ? [`${sideways}px`] : [])), []);
  });

  it("has no text under 12px", () => {
    assert.deepEqual(everywhere(({ tiny }) => tiny), []);
  });

  it("never drops a player's position or team, or any other words, for want of room", () => {
    assert.deepEqual(everywhere(({ lost }) => lost), []);
  });

  it("cuts a long name only where its full text can be read", () => {
    assert.deepEqual(everywhere(({ cut }) => cut), []);
  });

  it("gives a mouse nothing under 24px to press, and nothing under 28px beside another", () => {
    assert.deepEqual(everywhere(({ short }) => short, LAPTOP), []);
    assert.deepEqual(everywhere(({ crowded }) => crowded, LAPTOP), []);
  });

  it("gives a finger nothing under 44px tall on a tablet, whatever its width", () => {
    assert.deepEqual(everywhere(({ short }) => short, ["tablet"]), []);
  });

  it("credits the data once on every page, at every width: one link to where the sources are named", () => {
    assert.deepEqual(everywhere(({ sources }) => (sources === 1 ? [] : [`${sources} times`])), []);
  });

  it("has no paragraph of explanation under its list, at any width: nothing but that link", () => {
    // The ruleset builder is a form in a panel, and has no list.
    assert.deepEqual([...looks].filter(([, at]) => !at["1710"].listed).map(([name]) => name), ["A new ruleset"]);
    assert.deepEqual(everywhere(({ under }) => under.filter((said) => said !== "Data sources")), []);
  });

  it("keeps a phone's fields at 16px, or an iPhone would zoom in on one", () => {
    const sizes = [...looks.values()].flatMap((at) => at.phone.fields);
    assert.ok(sizes.length > 10, `${sizes.length} fields`);
    assert.deepEqual(sizes.filter((size) => size < 16), []);
  });
});
