/** A browser that isn't there: what the extension uses of Chrome, and a made-up ESPN. Everybody in its league is invented. */
import { readFileSync } from "node:fs";

export const page = JSON.parse(readFileSync(new URL("../../backend/src/test/resources/espn/league.json", import.meta.url), "utf8"));
export const PEOPLE: string[] = page.members.flatMap((one: { firstName: string; lastName: string }) => [one.firstName, one.lastName]);

type Heard = (message: unknown, sender: MessageSender, answer: (said: unknown) => void) => boolean;

export const browser = {
  /** What a look at ESPN's team page finds, one look after another. The last one stays. `null` is a page we may not read. */
  looks: [] as (string[] | null)[],
  /** Whether the member went to ESPN's tab, or closed it. */
  tab: "behind" as "behind" | "in front" | "closed",
  opened: [] as { url: string; active: boolean }[],
  closed: 0,
  asked: [] as { url: URL; init: RequestInit }[],
  /** How ESPN answers a league's page: a status, or what it sends. */
  league: ((_id: string, _views: string[]) => 401) as (id: string, views: string[]) => number | string,
  heard: null as Heard | null,
};

/** A league under another number, with only the parts that were asked for, as ESPN does it. */
export function leaguePage(id: string, views: string[], change: (page: Record<string, unknown>) => void = () => {}): string {
  const { members, teams, settings, schedule, ...rest } = structuredClone(page);
  const bare = teams.map(({ roster, ...team }: { roster: unknown }) => (views.includes("mRoster") ? { ...team, roster } : team));
  const said = {
    ...rest, id: Number(id), seasonId: 2026,
    ...(views.includes("mSettings") ? { settings } : {}), ...(views.includes("mTeam") ? { teams: bare, members } : {}), ...(views.includes("mMatchup") ? { schedule } : {}),
  };
  change(said);
  return JSON.stringify(said);
}

/** Nobody waits for ESPN's page here. */
globalThis.setTimeout = ((done: () => void) => setImmediate(done)) as unknown as typeof setTimeout;

const gone = () => Promise.reject(new Error("No tab with id: 7"));

Object.assign(globalThis, {
  chrome: {
    runtime: {
      getManifest: () => ({ externally_connectable: { matches: ["https://fantasykai.com/*", "https://www.fantasykai.com/*"] } }),
      onMessageExternal: { addListener: (heard: Heard) => void (browser.heard = heard) },
    },
    scripting: {
      executeScript: async () => {
        const look = browser.looks.length > 1 ? browser.looks.shift()! : browser.looks[0];
        if (!look || browser.tab === "closed") throw new Error("Cannot access contents of the page.");
        return [{ result: look }];
      },
    },
    tabs: {
      create: async (tab: { url: string; active: boolean }) => (browser.opened.push(tab), { id: 7, active: false }),
      get: () => (browser.tab === "closed" ? gone() : Promise.resolve({ id: 7, active: browser.tab === "in front" })),
      remove: async () => void browser.closed++,
    },
  },
  fetch: async (address: string, init: RequestInit) => {
    const url = new URL(address);
    browser.asked.push({ url, init });
    const said = browser.league(/\/leagues\/(\d+)$/.exec(url.pathname)![1], url.searchParams.getAll("view"));
    return typeof said === "number" ? new Response("{}", { status: said }) : new Response(said);
  },
});

export function start(over: Partial<typeof browser> = {}) {
  Object.assign(browser, { looks: [], tab: "behind", opened: [], closed: 0, asked: [], league: () => 401, ...over });
}
