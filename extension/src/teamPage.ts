/** Which leagues a member is in: the ones ESPN's own "my team" page links to. ESPN has no list we could ask for. */
import { espnLeagueId } from "../../frontend/src/lib/espn.ts";
import type { EspnLeague } from "../../frontend/src/lib/espnMessages.ts";
import { MOST_LEAGUES, isSeason } from "./questions.ts";

export const TEAM_PAGE = "https://fantasy.espn.com/football/team";

/** ESPN fills the page in after it opens. It took 2 seconds on December 27, 2026. */
const LOOK_EVERY_MS = 500;
const LOOKS = 30;
/** Its menu may come in one league at a time. */
const SETTLE_MS = 1_500;

export interface LinkedLeague extends EspnLeague {
  mine: string | null;
}

/** Opens that page in a tab behind the member's own, reads its links, and closes it. */
export async function leaguesOnTeamPage(season: number, wait: (ms: number) => Promise<void> = pause): Promise<LinkedLeague[]> {
  const { id } = await chrome.tabs.create({ url: TEAM_PAGE, active: false });
  if (id === undefined) return [];
  try {
    let links: string[] = [];
    for (let look = 0; look < LOOKS && leaguesIn(links, season).length === 0; look++) {
      await wait(LOOK_EVERY_MS);
      links = await linksIn(id);
      // They closed it.
      if (links.length === 0 && !(await isOpen(id))) return [];
    }
    if (leaguesIn(links, season).length === 0) return [];
    await wait(SETTLE_MS);
    const settled = leaguesIn(await linksIn(id), season);
    return settled.length > 0 ? settled : leaguesIn(links, season);
  } finally {
    // Unless they went to it, to sign in: then it is theirs.
    const { active } = await chrome.tabs.get(id).catch(() => ({ active: true }));
    if (!active) await chrome.tabs.remove(id).catch(() => {});
  }
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const isOpen = (tab: number) => chrome.tabs.get(tab).then(() => true, () => false);

/** The page's own address, then every link on it to a league. Nothing else on it is read. */
async function linksIn(tab: number): Promise<string[]> {
  try {
    const [page] = await chrome.scripting.executeScript({
      target: { tabId: tab },
      func: () => [location.href, ...Array.from(document.links, (link) => link.href).filter((href) => /[?&]leagueId=/i.test(href))],
    });
    return page?.result ?? [];
  } catch {
    return []; // still loading, or it went somewhere we may not read, like ESPN's sign-in
  }
}

/**
 * The football leagues in those links. The member's team is known when ESPN went to it by itself, or when every link to
 * that league is to the same team. Pure.
 */
export function leaguesIn([landed, ...links]: readonly string[], season: number): LinkedLeague[] {
  const found = new Map<string, { league: EspnLeague; own: string | null; teams: Set<string> }>();
  for (const href of landed === undefined ? [] : [landed, ...links]) {
    const url = URL.parse(href);
    if (url?.origin !== "https://fantasy.espn.com" || !url.pathname.startsWith("/football/")) continue;
    const id = espnLeagueId(href);
    if (id === null) continue;
    const of = /^20\d\d$/.exec(url.searchParams.get("seasonId") ?? "");
    const league = { id, season: of ? Number(of[0]) : season };
    if (!isSeason(league.season)) continue;
    const key = `${league.id} ${league.season}`;
    const one = found.get(key) ?? { league, own: null, teams: new Set<string>() };
    const team = /^[1-9]\d{0,2}$/.exec(url.searchParams.get("teamId") ?? "")?.[0];
    if (team) {
      one.teams.add(team);
      if (href === landed) one.own = team;
    }
    found.set(key, one);
  }
  return [...found.values()]
    .slice(0, MOST_LEAGUES)
    .map(({ league, own, teams }) => ({ ...league, mine: own ?? (teams.size === 1 ? [...teams][0] : null) }));
}
