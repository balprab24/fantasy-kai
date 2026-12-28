/**
 * The whole extension: it answers our page, and does nothing at any other time. It starts when our page asks something,
 * reads ESPN as the member, and answers with what `readEspnFile` keeps. It stores nothing.
 */
import type {
  EspnQuestion, FindAnswer, FoundLeague, ReadAnswer, ReadLeague, Refused, WhyNot,
} from "../../frontend/src/lib/espnMessages.ts";
import { mayAsk, questionOf, sitesOf } from "./questions.ts";
import { NotReadError, readLeague, readNames } from "./read.ts";
import { leaguesOnTeamPage, type LinkedLeague } from "./teamPage.ts";

const SITES = sitesOf(chrome.runtime.getManifest().externally_connectable.matches);

/** One at a time, so that pressing twice doesn't open ESPN twice. */
let busy = false;

chrome.runtime.onMessageExternal.addListener((message, sender, answer) => {
  const question = mayAsk(sender, SITES) ? questionOf(message) : null;
  if (question === null || busy) {
    answer(refuse(question === null ? "NOT_ALLOWED" : "BUSY"));
    return false;
  }
  busy = true;
  (question.ask === "find" ? find(question.season) : read(question.leagues))
    .catch(() => refuse("STOPPED"))
    .then((said) => {
      busy = false;
      answer(said);
    });
  return true; // the answer comes later
});

const refuse = (why: WhyNot): Refused => ({ ok: false, why });
const whyOf = (error: unknown) => {
  if (error instanceof NotReadError) return error.why;
  throw error;
};

async function find(season: number): Promise<FindAnswer> {
  const linked = await leaguesOnTeamPage(season);
  if (linked.length === 0) return refuse("NONE_FOUND");
  const named = await Promise.all(linked.map((league) => foundLeague(league).catch(whyOf)));
  const leagues = named.filter((one) => typeof one !== "string");
  return leagues.length > 0 ? { ok: true, leagues } : refuse(named.find((one) => typeof one === "string") ?? "NONE_FOUND");
}

/** What `readEspnFile` keeps of a league's name and its teams. */
interface Named {
  settings: { name?: string };
  teams: { id?: number; name?: string; record: { overall: { wins?: number; losses?: number; ties?: number } } }[];
}

async function foundLeague({ id, season, mine }: LinkedLeague): Promise<FoundLeague> {
  const file = await readNames({ id, season });
  const { settings, teams } = file.league as Named;
  const known = teams.map(({ id: team, name, record: { overall } }) => ({
    id: String(team),
    name: name ?? `Team ${team}`,
    wins: overall.wins ?? 0,
    losses: overall.losses ?? 0,
    ties: overall.ties ?? 0,
  }));
  return {
    id,
    season,
    name: settings.name ?? `ESPN league ${id}`,
    teams: known,
    mine: known.some((team) => team.id === mine) ? mine : null,
    renamed: file.replaced.map(({ to }) => to),
  };
}

/** One after another: each is about 10 MB until it is cut down. */
async function read(leagues: Extract<EspnQuestion, { ask: "read" }>["leagues"]): Promise<ReadAnswer> {
  const done: ReadLeague[] = [];
  for (const { id, season } of leagues) {
    done.push(await readLeague({ id, season }).then(({ league }) => ({ id, season, league }), (error) => ({ id, season, why: whyOf(error) })));
  }
  return { ok: true, leagues: done };
}
