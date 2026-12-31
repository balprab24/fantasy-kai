/**
 * A league's four pages, drawn. The answers are the API's own for two made-up leagues, one being played and one finished
 * (`fixtures/league-pages.json`): the teams are invented, and so is who is on them.
 */
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType } from "react";
import { attribute, inDialog, onPage, render, tags, text } from "./support/components.ts";
import { visit } from "./support/next.ts";
import type { PointBands } from "../src/lib/bands.ts";
import type {
  League, LeagueMatchup, LeaguePlayer, LeagueRoster, LeagueRosterLine, LeagueStage, LeagueTable, LeagueWaivers, RosterSpot, TeamNeedsView,
} from "../src/lib/types.ts";

const { ApiError } = await import("../src/lib/api.ts");
const { freeUnder, points } = await import("../src/lib/leaguePages.ts");
const { LeagueContext } = await import("../src/components/leagues/LeagueContext.ts");
const { LeagueSettings } = await import("../src/components/leagues/LeagueSettings.tsx");
const { LeagueShell } = await import("../src/components/leagues/LeagueShell.tsx");
const { LeagueView } = await import("../src/components/leagues/LeagueView.tsx");
const { MatchupView } = await import("../src/components/leagues/MatchupView.tsx");
const { RosterView } = await import("../src/components/leagues/RosterView.tsx");
const { WaiversView } = await import("../src/components/leagues/WaiversView.tsx");
const { BOX_TONE } = await import("../src/components/ui/StatBox.tsx");
const { AuthProvider } = await import("../src/lib/auth.tsx");

interface Answers { league: League; table: LeagueTable; matchup: LeagueMatchup; roster: LeagueRoster; waivers: LeagueWaivers; needs: TeamNeedsView; tried: LeagueWaivers }
const fixture = JSON.parse(readFileSync(new URL("fixtures/league-pages.json", import.meta.url), "utf8")) as { regular: Answers; over: Answers };
const { regular, over } = fixture;
type View = "table" | "matchup" | "roster" | "waivers";
const VIEWS: Record<View, ComponentType> = { table: LeagueView, matchup: MatchupView, roster: RosterView, waivers: WaiversView };

/** One view inside its league, with the answers it asks for already in, or failed. */
function draw(view: View | typeof LeagueSettings, { from = regular, answer, league = {}, bands = [20, 14, 8], search = "", error }: {
  from?: Answers;
  answer?: object;
  league?: Partial<League>;
  bands?: PointBands | null;
  search?: string;
  error?: Error;
} = {}): string {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const mine = { ...from.league, ...league };
  if (typeof view === "string") {
    const key = ["league-page", mine.id, view, search];
    if (error) client.getQueryCache().build(client, { queryKey: key }).setState({ status: "error", error });
    else client.setQueryData(key, { ...from[view], ...answer });
  }
  if (from.needs) client.setQueryData(["league-needs", mine.id], from.needs);
  visit(`/teams/${mine.id}`, search.slice(1));
  const here = { id: mine.id, league: mine, bands, chooseTeam: () => {}, choosing: false };
  const page = typeof view === "string" ? createElement(VIEWS[view]) : createElement(view, { onClose: () => {} });
  const html = render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, createElement(LeagueContext, { value: here }, page))), {});
  client.clear();
  return html;
}
const rows = (html: string) => html.split(/<tr\b/).slice(1).map((r) => `<tr${r.split("</tr>")[0]}`);
const row = (html: string, name: string) => rows(html).find((r) => text(r).includes(name))!;
const tone = (html: string, figure: string) => {
  const box = [...html.matchAll(/<(?:span|b)[^>]*class="([^"]*)"[^>]*>([^<]*)</g)].find((m) => m[2] === figure);
  return Object.entries(BOX_TONE).find(([, look]) => box?.[1].includes(look))?.[0];
};
const stage = (of: { stage: LeagueStage }, change: Partial<LeagueStage>) => ({ stage: { ...of.stage, ...change } });
const all = (change: { from?: Answers; league?: Partial<League> } = {}) => (Object.keys(VIEWS) as View[]).map((view) => [view, draw(view, change)] as const);

describe("the Points column on a laptop", () => {
  it("has its heading as wide as its boxes, so that the one is over the other, in a season and after it", () => {
    for (const from of [regular, over]) {
      const html = draw("roster", { from });
      const heading = /<span class="([^"]*)">Points<\/span>/.exec(html)?.[1] ?? "";
      const wide = /lap:w-\[(\d+px)\]/.exec(heading)?.[1];
      assert.ok(wide && /\blap:block\b/.test(heading), heading);
      assert.ok(html.includes(`lap:min-w-[${wide}]`), wide);
    }
  });
});

describe("League", () => {
  const html = onPage(draw("table"));
  // Each team is named in a heading of its own; the lists of its players are inside it.
  const teams = html.split("<h2").slice(1);

  it("has every team in the API's order, each with its rank, record, points and one bar", () => {
    assert.equal(teams.length, regular.league.numTeams);
    regular.table.teams.forEach((team, i) => {
      const said = text(`<h2${teams[i]}`);
      assert.ok(said.startsWith(`${team.rank} ${team.name}`), said.slice(0, 60));
      assert.ok(said.includes(`${team.wins}–${team.losses}`));
      assert.ok(said.includes(`${points(team.points)} points a week`));
    });
    assert.equal(tags(html, "span").filter((t) => attribute(t, "role") === "img").length, regular.league.numTeams);
  });

  it("draws the bar as long as the total, in parts that say where the team ranks at each position", () => {
    const [first, second] = regular.table.teams;
    const bars = tags(html, "span").filter((t) => attribute(t, "role") === "img");
    assert.match(attribute(bars[0], "style")!, /width:100%/);
    assert.equal(Number(/width:([\d.]+)%/.exec(attribute(bars[1], "style")!)![1]).toFixed(3), ((100 * second.points) / first.points).toFixed(3));
    for (const part of first.parts) assert.ok(attribute(bars[0], "aria-label")!.includes(`${part.position} ${points(part.points)}, ${part.rank}`), part.position);
  });

  it("opens the member's own team and no other, and ends it with the best free players", () => {
    const open = tags(html, "button").map((b) => attribute(b, "aria-expanded"));
    assert.equal(open.filter((x) => x === "true").length, 1);
    const mine = text(`<h2${teams[regular.table.teams.findIndex((team) => team.mine)]}`);
    assert.match(mine, /^\d+ [^\d]+ You /);
    assert.ok(mine.indexOf("Best free players") > mine.indexOf("TE, "));
    for (const free of regular.table.bestFree) assert.ok(mine.includes(free.name), free.name);
    // Another team opens without them: who is free is the member's business.
    const other = regular.table.teams.find((team) => !team.mine)!;
    const theirs = text(draw("table", { league: { myTeamExternalId: other.externalTeamId } }));
    assert.match(theirs, /TE, \d+(st|nd|rd|th) of 10/);
    assert.doesNotMatch(theirs, /Best free players/);
  });

  it("gives each of its players his rank for the rest of the season", () => {
    const mine = regular.table.teams.find((team) => team.mine)!;
    const said = text(html);
    for (const player of mine.players) assert.ok(player.rank === null ? said.includes(player.name) : said.includes(`${player.name} ${player.position === "DST" ? "D/ST" : player.position}${player.rank}`), player.name);
  });

  it("gives the league's own points for, points against and streak as facts, and leaves out what it didn't send", () => {
    const facts = (change: object) => text(draw("table", { answer: { teams: regular.table.teams.map((team) => (team.mine ? { ...team, ...change } : team)) } }));
    const said = facts({ pointsFor: 1612.44, pointsAgainst: 1580.1, streak: -2 });
    for (const words of ["1,612.4", "1,580.1", "Lost 2 in a row"]) assert.ok(said.includes(words), words);
    assert.doesNotMatch(facts({ pointsFor: null, pointsAgainst: null, streak: null }), /Points for|Points against|Streak/);
  });

  it("says which teams are out of the playoffs, and what is in nobody's total", () => {
    const said = text(draw("table", { answer: { ...stage(regular.table, { notCounted: ["K"] }), teams: regular.table.teams.map((team) => ({ ...team, out: team.rank === 2 })) } }));
    assert.equal(said.split("out of the playoffs").length, 2);
    assert.match(said, /Kickers aren’t in any team’s total here/);
  });

  it("is the season's points once the league is finished, and no dashes", () => {
    const said = text(draw("table", { from: over }));
    assert.match(said, /this season/);
    assert.ok(said.includes(points(over.table.teams[0].points)));
    assert.doesNotMatch(said, /points a week/);
    assert.ok(over.table.teams[0].points > 1000);
  });

  it("asks which team is theirs, above the teams, when nobody has said", () => {
    const said = text(draw("table", { league: { myTeamExternalId: null }, answer: { teams: regular.table.teams.map((team) => ({ ...team, mine: false })), bestFree: [] } }));
    assert.match(said, /Which team is yours\?/);
    assert.ok(said.includes(regular.table.teams[0].name));
  });
});

describe("Matchup", () => {
  const { matchup } = regular;
  const html = draw("matchup");
  const said = text(html);

  it("sets both lineups side by side, spot by spot", () => {
    const lines = rows(html).slice(1);
    assert.equal(lines.length, matchup.rows.length);
    matchup.rows.forEach(({ label, mine, theirs }, i) => {
      const line = text(lines[i]).replaceAll("\u00AD", "");
      assert.ok(line.includes(label) && line.includes(mine!.player!.name) && line.includes(theirs!.player!.name), line);
      assert.ok(line.includes(points(mine!.points!)) && line.includes(points(theirs!.points!)), line);
    });
  });

  it("shows both kickers when kickers aren't counted, and says so under each", () => {
    const at = matchup.rows.findIndex((r) => !r.counted);
    assert.equal(matchup.rows[at].slot, "K");
    const { mine, theirs } = matchup.rows[at];
    const line = rows(html)[at + 1];
    assert.ok(text(line).includes(mine!.player!.name) && text(line).includes(theirs!.player!.name));
    assert.equal(text(line).split("not counted").length, 3);
    assert.doesNotMatch(text(line), /projected|scored|started/);
    assert.equal(tone(line, points(mine!.points!)), "none");
    assert.equal(text(html).split("not counted").length, 3, "and under nobody else");
    // One we have no name for is still a kicker who starts.
    const unknown = { ...matchup.rows[at], mine: { player: null, points: null, scored: false } };
    assert.match(text(rows(draw("matchup", { answer: { rows: [unknown] } }))[1]), /^Somebody we couldn’t match – no numbers yet not counted K /);
  });

  it("gives both totals, the gap, and how many each has left", () => {
    for (const side of [matchup.mine!, matchup.theirs!]) {
      assert.ok(said.includes(points(side.total)) && said.includes(`${side.name}, ${side.wins}–${side.losses}`));
      assert.ok(said.includes(`${points(side.scored)} scored`));
    }
    const by = Math.abs(Number(points(matchup.mine!.total)) - Number(points(matchup.theirs!.total))).toFixed(1);
    assert.ok(said.includes(`by ${by}`), by);
  });

  it("never says live, a chance of winning, or who won", () => {
    for (const from of [regular, over]) assert.doesNotMatch(text(draw("matchup", { from })), /\blive\b|\bodds\b|chance|\bwin\b|\bwon\b|\blost\b|%/i);
  });

  it("says when the points were updated, and doesn't grade what is already scored", () => {
    assert.match(said, /Points come in the morning after a game\. Last updated \w{3} \d+:\d\d [AP]M ET\./);
    const counted = matchup.rows.filter((r) => r.counted).map((r) => r.mine!);
    const scored = counted.find((m) => m.scored)!;
    assert.equal(tone(row(html, scored.player!.name), points(scored.points!)), "plain");
    const ahead = counted.find((m) => !m.scored && m.points! >= 8 && ["RB", "WR"].includes(m.player!.position))!;
    assert.notEqual(tone(row(html, ahead.player!.name), points(ahead.points!)), "plain");
  });

  it("has the league's other games beside it", () => {
    const beside = html.slice(html.indexOf("Around the league"));
    for (const { one, two } of matchup.others) assert.ok(text(beside).includes(one.name) && text(beside).includes(two.name));
  });

  it("says a bye, a knocked-out team and a two-week round for what they are", () => {
    const alone = { theirs: null, rows: matchup.rows.map((r) => ({ ...r, theirs: null })) };
    assert.match(text(draw("matchup", { answer: { ...alone, doing: "BYE" } })), /You have the week off, and play in the next round\./);
    const out = text(draw("matchup", { answer: { ...alone, ...stage(matchup, { mine: "OUT", playoffs: true }), doing: "OUT", later: [] } }));
    assert.match(out, /You’re out of the playoffs\./);
    assert.match(out, /The playoffs go on without you\./);
    assert.match(text(draw("matchup", { answer: { otherWeek: 17 } })), /This round lasts two weeks\./);
  });

  it("is the last game once the league is finished, with nothing projected", () => {
    // Without the credits, which are about every page's numbers.
    const last = text(draw("matchup", { from: over })).replace(/Stats, injuries and lines from .* real lines\./, "");
    assert.match(last, /Around the league .* What each team’s starters scored\./);
    assert.match(last, /You finished (ahead|behind)/);
    assert.doesNotMatch(last, /project|to come|should score/i);
  });

  it("says the season is over when we never saw that week's lineups", () => {
    assert.match(text(draw("matchup", { from: over, answer: { mine: null, theirs: null, rows: [], others: [] } })), /season is over/i);
  });
});

/** The checks the old roster had, on the page that took its place. */
describe("Roster", () => {
  const { roster } = regular;
  const html = draw("roster");
  const said = text(html);
  const lines = [...roster.lineup, ...roster.bench, ...roster.reserve];

  it("is the best lineup in its order, then the bench, each with his spot, his position and his team", () => {
    const drawn = rows(html).map((r) => text(r));
    const at = roster.lineup.map(({ label, player }) => drawn.findIndex((r) => r.startsWith(`${label} `) && r.includes(player!.name)));
    assert.ok(at.every((i, n) => i > 0 && (n === 0 || i > at[n - 1])), String(at));
    for (const { player } of roster.bench) assert.ok(drawn.findIndex((r) => r.includes(player!.name)) > at.at(-1)!, player!.name);
    for (const { player } of lines) assert.match(row(html, player!.name), new RegExp(`>${player!.position === "DST" ? "D/ST" : player!.position}</b> ${player!.team}`));
  });

  it("gives this week, his usual points, his last three and his snaps, each where it was sent", () => {
    for (const line of lines) {
      const cells = text(row(html, line.player!.name));
      for (const figure of [line.points, line.player!.usual, line.lastThree]) if (figure !== null) assert.ok(cells.includes(points(figure)), `${line.player!.name} ${figure}`);
      if (line.snapShare !== null) assert.ok(cells.includes(`${Math.round(line.snapShare * 100)}%`), line.player!.name);
    }
    assert.ok(lines.some((line) => line.snapShare !== null));
  });

  it("names a player we couldn't match by where the league is from, in the spot he has", () => {
    const lost: RosterSpot = { externalPlayerId: "4241478", slot: "BENCH", kind: "UNMATCHED", playerId: null, name: null, position: null, team: null, espnId: null };
    const teams = regular.league.teams.map((team) => (team.mine ? { ...team, roster: [...team.roster, lost] } : team));
    const with1 = (platform: string) => text(draw("roster", { league: { teams, platform }, answer: { unmatched: 1 } }));
    assert.match(with1("espn"), /On your roster: Bench, Not matched \(ESPN player 4241478\)\./);
    assert.match(with1("sleeper"), /Bench, Not matched \(Sleeper player 4241478\)/);
    assert.match(with1("espn"), /One roster spot has a player we couldn’t match/);
    assert.doesNotMatch(said, /Not matched/);
  });

  it("keeps a kicker who isn't counted in the lineup, and says so", () => {
    const kicker = roster.lineup.find((l) => !l.counted)!;
    assert.equal(kicker.slot, "K");
    const his = row(html, kicker.player!.name);
    assert.match(text(his), new RegExp(`^K .*${kicker.player!.name} .* ${points(kicker.points!)} not counted`));
    assert.equal(tone(his, points(kicker.points!)), "none");
    assert.equal(said.split("not counted").length, 2, "and nobody else is marked");
    // What is left adds up to the total over it.
    const sum = roster.lineup.filter((l) => l.counted).reduce((all, l) => all + (l.points ?? 0), 0);
    assert.ok(Math.abs(sum - roster.total) < 0.05, `${sum} ${roster.total}`);
    assert.match(text(made([line("Nobody", "K", null, { player: null, counted: false, unknown: true })])), /K Somebody we couldn’t match, not counted/);
    assert.match(text(row(draw("roster", { from: over, answer: { lineup: [line("Kai", "K", 101, { counted: false })] } }), "Kai")), /101\.0 not counted/);
  });

  const line = (name: string, position: string, figure: number | null, over: Partial<LeagueRosterLine> = {}, his: Partial<LeaguePlayer> = {}): LeagueRosterLine => ({
    ...roster.lineup[0], slot: position, label: position, points: figure, scored: false, counted: true, unknown: false, differs: null, lastThree: null, snapShare: null, odds: null,
    player: { ...roster.lineup[0].player!, id: name.length, name, position, started: false, away: null, usual: null, ...his }, ...over,
  });
  const made = (lineup: LeagueRosterLine[], bands: PointBands | null = [20, 14, 8], answer = {}) =>
    draw("roster", { answer: { lineup, bench: [], reserve: [], next: [], ...answer }, bands });

  it("judges a player's points by the league's own scoring, as his box prints them", () => {
    const five = [line("Quinn", "QB", 22.2), line("Tess", "TE", 14), line("Ravi", "RB", 7.96), line("Wes", "WR", 7.9), line("Ivo", "RB", 0)];
    const judged = made(five);
    assert.deepEqual(["Quinn", "Tess", "Ravi", "Wes", "Ivo"].map((name, i) => tone(row(judged, name), points(five[i].points!))), ["great", "good", "fair", "poor", "poor"]);
    assert.equal(tone(row(made(five, [30, 22, 12]), "Quinn"), "22.2"), "good");
    assert.match(text(judged), /bright green from 20, green from 14, amber from 8 and red under that\. Kickers and defenses aren’t judged\./);
  });

  it("doesn't judge a kicker, a defense, somebody without a number, or anybody before the bands are known", () => {
    const three = [line("Kai", "K", 13), line("HOU D/ST", "DST", 24), line("Nobody", "RB", null, {}, { away: "NO_PROJECTION" }), line("Quinn", "QB", 22.2)];
    const judged = made(three);
    assert.deepEqual([tone(row(judged, "Kai"), "13.0"), tone(row(judged, "HOU D/ST"), "24.0")], ["plain", "plain"]);
    assert.match(text(row(judged, "Nobody")), /– no numbers yet/);
    assert.equal(tone(row(made(three, null), "Quinn"), "22.2"), "plain");
    assert.doesNotMatch(text(made(three, null)), /bright green/);
  });

  it("opens a player from anywhere on his row, under the league's scoring, and a defense from nowhere", () => {
    for (const { player } of lines) {
      const links = tags(row(html, player!.name), "a").map((a) => [attribute(a, "href"), attribute(a, "class")!.includes("covers-row")]);
      const his = [`/players/${player!.playerId}?season=${regular.league.season}&amp;profileId=${regular.league.scoringProfileId}`, true];
      assert.deepEqual(links, player!.playerId === null ? [] : [his], player!.name);
    }
  });

  it("marks where the best lineup isn't the one set in the league, and what that costs", () => {
    const marked = made([line("Benched", "RB", 15, { differs: "BENCHED" }), line("Fine", "WR", 15)], undefined, { total: 118.2, setTotal: 111.9 });
    assert.match(text(row(marked, "Benched")), /On your bench/);
    assert.doesNotMatch(text(row(marked, "Fine")), /bench|starting/);
    assert.match(text(marked), /The lineup set on ESPN comes to 111\.9, 6\.3 short of this one\./);
    assert.match(text(made([line("Started", "RB", 5, { differs: "STARTED" })])), /You’re starting him/);
  });

  it("says a spot nobody can fill is empty, and a hurt player's chance until his game starts", () => {
    assert.match(text(made([line("Gone", "RB", null, { player: null })])), /Empty: nobody on your roster can start here/);
    assert.match(text(made([line("Hurt", "RB", 9, { odds: 0.62 })])), /62% to play/);
    assert.doesNotMatch(text(onPage(made([line("Hurt", "RB", 9, { odds: 0.62 }, { started: true })]))), /to play/);
    assert.doesNotMatch(text(onPage(made([line("Fit", "RB", 9, { odds: 0.93 })]))), /to play/);
  });

  it("has what to do next beside it, each with a way there, then the team's needs, and no trades", () => {
    const { player, other, week, points: change } = roster.next.find((move) => move.kind === "PICKUP")!;
    const first = regular.waivers.best[0];
    assert.deepEqual([player.id, other!.id, week, change], [first.player.id, first.drop!.id, first.week, first.points], "the one Waivers has first");
    const beside = html.slice(html.indexOf("Do these next"));
    const adds = (Number(points(change!.after)) - Number(points(change!.before))).toFixed(1);
    assert.ok(text(beside).includes(`Pick up ${player.name}, drop ${other!.name} Adds ${adds} points to your best lineup in week ${week}.`));
    assert.ok(tags(beside, "a").some((a) => attribute(a, "href") === `/teams/${regular.league.id}/waivers?try=${player.id}:${other!.id}`));
    assert.ok(beside.indexOf("Team needs") > 0);
    assert.doesNotMatch(said, /trade/i);
    assert.match(text(made([line("Fit", "RB", 9)])), /Nothing right now\. Your best lineup is set/);
    assert.match(text(made([line("Fit", "RB", 9)], undefined, stage(roster, { mine: "OUT" }))), /Nothing\. Your season is over\./);
  });

  it("fills a spot left empty in the league, with nobody to sit for him", () => {
    const { player } = roster.lineup[0];
    const filled = made([line("Fit", "RB", 9)], undefined, { next: [{ kind: "START", player, other: null, odds: null, week: 16, points: { before: 90, after: 101.5 } }] });
    assert.ok(text(filled).includes(`Start ${player!.name} Adds 11.5 points this week. You have an empty spot he can fill.`));
  });

  it("is what they scored once the league is finished, with no dashes and nothing to do", () => {
    const last = draw("roster", { from: over });
    assert.ok(text(last).includes(points(over.roster.total)));
    for (const { player, points: figure } of over.roster.lineup) assert.ok(text(row(last, player!.name)).includes(points(figure!)), player!.name);
    assert.match(text(last), /Nothing\. The season is over\./);
    assert.doesNotMatch(text(last), /Team needs|this week|projected/i);
  });
});

describe("Waivers", () => {
  const { waivers, tried } = regular;
  const html = draw("waivers");
  const best = html.slice(html.indexOf("Best pickups for you"), html.indexOf("Everyone else"));

  it("leads with the best pickups: what each adds, printed as its two totals differ, in which week, and who to drop", () => {
    assert.equal(rows(best).filter((r) => r.includes("<button")).length, waivers.best.length);
    assert.ok(new Set(waivers.best.map((pick) => pick.week)).size > 1, "one for this week and one for the next");
    for (const { player, drop, week, points: change } of waivers.best) {
      const line = text(row(best, player.name));
      assert.ok(line.includes(`adds in week ${week} +`), line);
      assert.ok(line.includes(`+${(Number(points(change.after)) - Number(points(change.before))).toFixed(1)}`), line);
      assert.ok(line.includes(drop ? `Drop ${drop.name}` : "You have an open spot"), line);
    }
  });

  it("lists everybody else who's free under a tab for each spot the league starts", () => {
    const tabs = tags(html, "input").filter((t) => attribute(t, "type") === "radio");
    assert.equal(tabs.length, 1 + waivers.positions.length);
    assert.ok(waivers.positions.includes("K") && waivers.positions.includes("DST"));
    const rest = text(html.slice(html.indexOf("Everyone else")));
    for (const { player } of waivers.free.filter((p) => p.player.position === "RB")) assert.ok(rest.includes(player.name), player.name);
  });

  it("gives each of them the first week he can still play for the member, and that week's points", () => {
    const list = (from: string) => from.slice(from.indexOf("Everyone else"), from.indexOf("<aside"));
    const begun = waivers.free.filter(({ player }) => player.started);
    assert.ok(begun.length > 0 && begun.every(({ week }) => week! > waivers.stage.week!), "one whose game has begun");
    const [one] = waivers.free;
    for (const free of [...freeUnder(waivers.free, null), { ...one, week: 16 }, { ...one, week: null, points: null }]) {
      const line = text(row(list(draw("waivers", { answer: { free: [free] } })), free.player.name));
      assert.ok(line.includes(free.week === null ? " no points left – none " : ` week ${free.week} ${points(free.points!)} `), line);
      assert.doesNotMatch(line, /this week|started|bye/);
    }
  });

  it("has what he usually scores, his last three and his snaps, as Roster has them, and none of it made up", () => {
    const [one] = waivers.free;
    const line = (over: object) => {
      const html = draw("waivers", { answer: { free: [{ ...one, week: 16, points: 9.96, lastThree: 11.25, snapShare: 0.615, ...over }] } });
      return text(row(html.slice(html.indexOf("Everyone else"), html.indexOf("<aside")), one.player.name));
    };
    assert.ok(line({}).includes(` ${points(9.96)} ${points(one.player.usual!)} 11.3 62% rank`), line({}));
    // Neither is a zero: he hasn't played three games, or his snaps were never counted.
    const without = line({ lastThree: null, snapShare: null });
    assert.match(without, / – no numbers yet – none on record rank/);
    assert.doesNotMatch(without, /\b0(\.0|%)/);
    // An answer from before the API sent them.
    assert.equal(line({ lastThree: undefined, snapShare: undefined }), without);
  });

  it("shows no rostered player anywhere but in the lineup and as a drop", () => {
    const listed = [...waivers.best.map((b) => b.player), ...waivers.free.map((f) => f.player)].map((p) => p.playerId).filter((id) => id !== null);
    const held = new Set(regular.league.teams.flatMap((team) => team.roster.map((spot) => spot.playerId)));
    assert.ok(held.size > 10);
    assert.deepEqual(listed.filter((id) => held.has(id)), []);
  });

  it("shows one lineup for one week: a row for each spot, and a total that is the sum of them", () => {
    const starts = Object.entries(regular.league.rosterSlots).filter(([slot]) => !["BENCH", "IR"].includes(slot)).reduce((n, [, count]) => n + count, 0);
    for (const [answer, search] of [[waivers, ""], [tried, `?try=${tried.moves[0].add.id}`]] as const) {
      const beside = onPage(draw("waivers", { answer, search })).split("<aside")[1];
      const drawn = rows(beside).map((r) => text(r));
      assert.equal(drawn.length, starts);
      answer.lineup.forEach(({ label, player, points: his }, i) => assert.ok(drawn[i].startsWith(`${label} ${player!.name}`) && drawn[i].endsWith(points(his!)), drawn[i]));
      assert.match(text(`<aside${beside}`), new RegExp(`${points(answer.total)} points in week ${answer.week} `));
      assert.doesNotMatch(text(beside), /of \d weeks|a week/);
      const sum = answer.lineup.filter((l) => l.counted).reduce((all, l) => all + (l.points ?? 0), 0);
      assert.ok(Math.abs(sum - answer.total) < 0.05, `${sum} ${answer.total}`);
    }
  });

  it("marks the kicker who isn't counted in that lineup, a spot nobody can fill, and says why it is a later week's", () => {
    const kicker = waivers.lineup.find((l) => !l.counted)!;
    assert.match(text(row(html.split("<aside")[1], kicker.player!.name)), /^K .* not counted /);
    const empty = { ...waivers.lineup[0], player: null, points: null };
    const later = onPage(draw("waivers", { answer: { week: 17, lineup: [empty, { ...empty, slot: "K", label: "K", counted: false, unknown: true }] } })).split("<aside")[1];
    assert.deepEqual(rows(later).map((r) => text(r)), ["QB Empty", "K Somebody we couldn’t match not counted"]);
    assert.match(text(later), /It’s too late to change week 16, so this is week 17\./);
    assert.doesNotMatch(text(html), /too late to change/);
  });

  it("says nobody helps when nobody does", () => {
    assert.match(text(draw("waivers", { answer: { best: [] } })), /Nobody who’s free would make your best lineup better\./);
  });

  it("says that trying changes nothing in the real league", () => {
    assert.match(text(html), /Nothing changes in your real league\./);
  });

  it("puts the moves in the address into the lineup: the new total, what it was, and a way back from each", () => {
    const search = `?try=${tried.moves[0].add.id}:${tried.moves[0].drop!.id}`;
    const after = draw("waivers", { answer: tried, search });
    const beside = text(after.slice(after.indexOf("<aside")));
    assert.match(beside, /^Your lineup with these moves /);
    assert.ok(beside.includes(points(tried.total)) && beside.includes(`from ${points(tried.before)}`), beside.slice(0, 200));
    assert.ok(beside.includes(`${tried.moves[0].add.name} for ${tried.moves[0].drop!.name} Undo ${tried.moves[0].add.name}`), beside.slice(0, 300));
    assert.match(beside, new RegExp(`${tried.moves[0].add.name} New`));
    assert.equal(tried.before, waivers.total);
  });

  it("says a move that can't be tried, with a way to take it back and no use in trying again", () => {
    const error = new ApiError(400, { detail: "One of the players you are trying is not free in this league any more." });
    const failed = text(draw("waivers", { search: "?try=5&try=6", error }));
    assert.match(failed, /We can’t try that One of the players you are trying is not free/);
    assert.match(failed, /Take back the last move Take back all of them/);
    assert.doesNotMatch(failed, /Try again/);
    assert.match(text(draw("waivers", { error: new ApiError(500, {}) })), /Try again/);
  });

  it("has nothing to pick up for once the league is finished", () => {
    assert.match(text(draw("waivers", { from: over })), /The season is over This league’s last week was week 15/);
  });
});

describe("every view", () => {
  it("ends with one link to the data's sources, and says nothing it can't know", () => {
    for (const from of [regular, over]) {
      for (const [view, html] of all({ from })) {
        assert.ok(tags(html, "a").some((a) => attribute(a, "href") === "/sources"), view);
        assert.doesNotMatch(text(html), /nflverse/, view);
        assert.doesNotMatch(text(html), /undefined|NaN|\bnull\b/, view);
        assert.doesNotMatch(text(html), /title odds|win probability|expected wins/i, view);
      }
    }
  });

  it("keeps what its numbers are for the info button, and on the page only what a member could go wrong without", () => {
    for (const [view, html] of all()) {
      assert.match(text(inDialog(html)), /^About (League|Matchup|Roster|Waivers) .* What the colors mean .* Close$/, view);
      assert.doesNotMatch(text(onPage(html)), /What the colors mean|bright green|average of weeks|Last updated|aren’t in any team’s total/, view);
    }
    assert.match(text(onPage(draw("matchup", { answer: { otherWeek: 17 } }))), /This round lasts two weeks\./);
    for (const view of ["roster", "waivers"] as const) assert.match(text(onPage(draw(view, { answer: { unmatched: 1 } }))), /One roster spot has a player we couldn’t match/, view);
  });

  it("doesn't print the word projected beside every number, and still says it to a screen reader", () => {
    const early = <T extends { player: LeaguePlayer | null; scored: boolean } | null>(line: T): T => line && { ...line, scored: false, player: line.player && { ...line.player, started: false, status: "AVAILABLE", away: null } };
    const answers = { roster: { lineup: regular.roster.lineup.map(early), bench: [] }, matchup: { rows: regular.matchup.rows.map((r) => ({ ...r, mine: early(r.mine), theirs: early(r.theirs) })) } };
    for (const [view, sides] of [["matchup", 2], ["roster", 1]] as const) {
      const said = [...onPage(draw(view, { answer: answers[view] })).matchAll(/>([^<>]*\bprojected\b[^<>]*)</gi)].filter(([, words]) => words === "projected");
      const quiet = onPage(draw(view, { answer: answers[view] })).split('<span class="sr-only">projected</span>').length - 1;
      // Everybody who is counted, and nobody in words anyone can see.
      assert.equal(quiet, sides * regular.roster.lineup.filter((line) => line.counted).length, view);
      assert.equal(said.length, quiet, view);
    }
  });

  it("but the first asks for a team before it is about one", () => {
    for (const [view, html] of all({ league: { myTeamExternalId: null } })) {
      assert.match(text(html), /Which team is yours\?/, view);
      if (view !== "table") assert.doesNotMatch(html, /<table/, view);
    }
  });

  it("says a player's points this week the same wherever he is", () => {
    const matchup = new Map(regular.matchup.rows.flatMap((r) => [r.mine!]).map((m) => [m.player!.name, m]));
    for (const line of regular.roster.lineup) {
      const there = matchup.get(line.player!.name)!;
      assert.ok(text(row(draw("matchup"), line.player!.name)).includes(points(there.points!)));
      assert.equal(points(line.points!), points(there.points!), line.player!.name);
    }
  });
});

describe("what the old league page had", () => {
  const settings = text(draw(LeagueSettings));

  it("is under Settings: the scoring and what it leaves out, which team is theirs, and taking the league off", () => {
    assert.match(settings, /Your team You’re \d+(st|nd|rd|th) of 10 at \d+–\d+\./);
    assert.match(settings, /Not yours\?/);
    assert.match(settings, /Scored as the league scores it, saved as/);
    assert.match(settings, /Starts 1 QB, 2 RB, 2 WR, 1 TE, 1 flex, 1 K, 1 D\/ST/);
    for (const note of regular.league.approximations) assert.ok(settings.includes(note), note);
    assert.match(settings, /which Fantasy Kai doesn’t model yet/);
    assert.match(settings, /Remove this league/);
  });

  /** The league's frame, on its Matchup, with how its own team stands this week. */
  const frame = (mine: LeagueStage["mine"], platform = "espn") => {
    const league = { ...regular.league, platform, fromFile: platform === "espn" };
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    const other = { ...regular.league, id: 88, name: "Another League", numTeams: 14 };
    client.setQueryData(["league", league.id], league);
    client.setQueryData(["leagues"], [league, other]);
    client.setQueryData(["league-page", league.id, "table", ""], { ...regular.table, ...stage(regular.table, { mine }) });
    client.setQueryData(["league-page", regular.league.id, "matchup", ""], regular.matchup);
    visit(`/teams/${regular.league.id}/matchup`);
    const shell = createElement(LeagueShell, { id: regular.league.id } as never, "the view");
    const html = render(() => createElement(QueryClientProvider, { client }, createElement(AuthProvider, null, shell)), {});
    client.clear();
    return html;
  };

  it("has one button to bring it up to date: the banner's while there is one, and the bar's when there isn't", () => {
    for (const [platform, label] of [["espn", "Upload a new file"], ["sleeper", "Sync now"]]) {
      const [behind, fine] = [frame("NOT_LOADED", platform), frame("PLAYING", platform)];
      for (const html of [behind, fine]) assert.equal(text(html).split(label).length, 2, `${platform}: once`);
      assert.ok(text(behind).includes(`Bring it up to date to load them. ${label} the view`), text(behind));
      assert.doesNotMatch(text(fine), /Bring it up to date/);
      assert.doesNotMatch(fine, /class="[^"]*\binvisible\b/);
      assert.ok(text(fine).indexOf(label) < text(fine).indexOf("Settings"));
    }
  });

  it("is on its frame: each league, each view with its own address, reading it again, and adding another", () => {
    const html = frame("PLAYING");
    assert.deepEqual(tags(html, "a").map((a) => attribute(a, "href")).filter((href) => href?.startsWith("/teams")), [
      ...["", "/matchup", "/roster", "/waivers"].map((view) => `/teams/${regular.league.id}${view}`), "/teams/add",
    ]);
    assert.equal(tags(html, "a").filter((a) => attribute(a, "aria-current") === "page").map((a) => attribute(a, "href")).join(), `/teams/${regular.league.id}/matchup`);
    const said = text(html);
    for (const words of ["Another League, 14 teams", "Upload a new file", "Settings", "Add a league", "the view", "you against", "Updated"]) assert.ok(said.includes(words), words);
  });
});

describe("the prototype's made-up league", () => {
  it("is nowhere in the website", () => {
    const src = new URL("../src/", import.meta.url);
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|json)$/.test(f));
    for (const file of files.filter((f) => f.includes("league") || f.includes("teams"))) {
      const code = readFileSync(new URL(file, src), "utf8");
      for (const team of regular.league.teams) assert.ok(!code.includes(team.name), `${file} has ${team.name}`);
    }
  });
});
