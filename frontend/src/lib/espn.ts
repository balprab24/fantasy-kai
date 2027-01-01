/**
 * An ESPN league on its way to us: the number in a member's link, the page a private league's member saves, and what is
 * left of that file before it is sent.
 *
 * The file has everybody's real name in it, their ESPN account ids and a season of stats. The server skips all of that,
 * but it should never arrive: this builds a new league out of the fields the server reads (`EspnJson`), and nothing
 * else is ever copied. Pure, so `node --test` checks it without a browser; both sides are tested on
 * `backend/src/test/resources/espn/upload.json`. The browser extension is built with this file too (`extension/`), so it
 * imports nothing.
 */

/** The server's own cap, `EspnUpload.MAX_BYTES`. */
export const MAX_UPLOAD_BYTES = 1_048_576;

/**
 * Before the cut, and the most the server reads of the same page (`espn-max-body-bytes`). A real league of 12 teams is
 * 11 MB. Past this it is some other file.
 */
export const MAX_FILE_BYTES = 40 * 1_048_576;

const MAX_LEAGUE_ID = 2_147_483_647;

/** The league's number out of a link to any of its pages on ESPN, or the number itself. Null when it is neither. */
export function espnLeagueId(typed: string): string | null {
  const text = typed.trim();
  const digits = /^\d+$/.test(text) ? text : fromLink(text);
  if (digits === null || !/^\d{1,10}$/.test(digits)) return null;
  const id = Number(digits);
  return id >= 1 && id <= MAX_LEAGUE_ID ? String(id) : null;
}

function fromLink(text: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.hostname !== "espn.com" && !url.hostname.endsWith(".espn.com")) return null;
  for (const [name, value] of url.searchParams) {
    if (name.toLowerCase() === "leagueid") return value;
  }
  return /\/leagues\/(\d+)/.exec(url.pathname)?.[1] ?? null;
}

/** The parts of a league the server reads. */
const EVERYTHING = ["mSettings", "mTeam", "mRoster", "mMatchup", "mStatus"];

/** The page to save: the one the server reads for a public league, which ESPN shows a member who is signed in. */
export function espnDataPage(externalLeagueId: string, season: number, views: readonly string[] = EVERYTHING): string {
  return (
    `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${externalLeagueId}` +
    `?${views.map((view) => `view=${view}`).join("&")}`
  );
}

/** Why a file can't be used, in words for the member. */
export class EspnFileError extends Error {}

export interface EspnFile {
  externalLeagueId: string;
  season: number;
  /** What is sent. */
  league: object;
  /** Every team's name as the file has it, by its number. For the member's own screen only. */
  teamNames: Map<string, string>;
  /** Names that had somebody's real name in them, and what is sent instead. */
  replaced: { from: string; to: string }[];
  /** How many people's names were looked for. None means that ESPN left its members out, and a name could be in there. */
  people: number;
}

/**
 * The file a member chose, read and cut down, with both caps checked. Throws `EspnFileError`, in words for them.
 *
 * With nobody to look for, a real name could still be in there and nobody would know, so it goes no further.
 */
export async function openEspnFile(file: Blob): Promise<EspnFile> {
  if (file.size > MAX_FILE_BYTES) {
    throw new EspnFileError("That file is too large to be a page of league data.");
  }
  const read = readEspnFile(await file.text());
  if (read.people === 0) {
    throw new EspnFileError(
      "That file doesn’t say who is in the league, so we can’t check it for real names, and nothing was sent. " +
        "Sign in to ESPN with the account that’s in the league, open your league’s data from the link above and save that page again.",
    );
  }
  // With room for the rest of what is sent: the team, and the braces around both.
  if (new Blob([JSON.stringify(read.league)]).size > MAX_UPLOAD_BYTES - 1_000) {
    throw new EspnFileError("That league is too large to send, even cut down to what we need.");
  }
  return read;
}

type Json = Record<string, unknown>;

/** Reads a saved page and keeps what the server needs of it. Throws `EspnFileError` for anything else. */
export function readEspnFile(text: string): EspnFile {
  let page: unknown;
  try {
    page = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new EspnFileError(
      "That file isn’t the page of league data. Save the page itself, and if Safari asks for a format, pick Page Source.",
    );
  }
  const league = object(page);
  if (JSON.stringify(league.details ?? "").includes("AUTH_LEAGUE_NOT_VISIBLE")) {
    throw new EspnFileError(
      "ESPN didn’t show you that league. Sign in to ESPN with the account that’s in it, open the page again and save it again.",
    );
  }
  if (number(league.gameId) !== undefined && league.gameId !== 1) {
    throw new EspnFileError("That league isn’t football.");
  }
  const id = number(league.id);
  const season = number(league.seasonId);
  if (id === undefined || season === undefined || !Array.isArray(league.teams) || league.settings === undefined) {
    throw new EspnFileError("That file is missing parts of the league. Open the page from the link here, then save all of it.");
  }

  const people = namesOf(league.members);
  const replaced: EspnFile["replaced"] = [];
  const nameless = (name: string | undefined, instead: string) => {
    if (name === undefined || !hasName(name, people)) return name;
    replaced.push({ from: name, to: instead });
    return instead;
  };
  const teamNames = new Map<string, string>();
  const teams = league.teams.map((item) => {
    const team = object(item);
    const teamId = number(team.id);
    // ESPN had a location and a nickname before it had one name.
    const name = words(string(team.name)) ?? words(`${string(team.location) ?? ""} ${string(team.nickname) ?? ""}`);
    if (teamId !== undefined && name !== undefined) teamNames.set(String(teamId), name);
    const overall = object(object(team.record).overall);
    const roster = team.roster === undefined ? undefined : object(team.roster);
    return {
      id: teamId,
      name: nameless(name, `Team ${teamId}`),
      record: {
        overall: {
          wins: number(overall.wins),
          losses: number(overall.losses),
          ties: number(overall.ties),
          pointsFor: number(overall.pointsFor),
          pointsAgainst: number(overall.pointsAgainst),
          streakLength: number(overall.streakLength),
          streakType: espnsWord(overall.streakType),
        },
      },
      roster: roster && {
        entries: list(roster.entries, (entry) => ({
          playerId: number(entry.playerId),
          lineupSlotId: number(entry.lineupSlotId),
        })),
      },
    };
  });

  const settings = object(league.settings);
  const schedule = object(settings.scheduleSettings);
  const scoring = object(settings.scoringSettings);
  return {
    externalLeagueId: String(id),
    season,
    teamNames,
    league: {
      gameId: number(league.gameId),
      id,
      seasonId: season,
      scoringPeriodId: number(league.scoringPeriodId),
      settings: {
        name: nameless(words(string(settings.name)), `ESPN league ${id}`),
        size: number(settings.size),
        draftSettings: { keeperCount: number(object(settings.draftSettings).keeperCount) },
        rosterSettings: { lineupSlotCounts: numbered(object(settings.rosterSettings).lineupSlotCounts, number) },
        scheduleSettings: {
          matchupPeriodCount: number(schedule.matchupPeriodCount),
          playoffTeamCount: number(schedule.playoffTeamCount),
          matchupPeriods: numbered(schedule.matchupPeriods, (weeks) => (Array.isArray(weeks) ? weeks.map(number) : undefined)),
        },
        scoringSettings: {
          scoringType: espnsWord(scoring.scoringType),
          scoringItems: list(scoring.scoringItems, (item) => ({
            statId: number(item.statId),
            points: number(item.points),
            pointsOverrides: numbered(item.pointsOverrides, number),
          })),
        },
      },
      teams,
      schedule: list(league.schedule, (game) => ({
        matchupPeriodId: number(game.matchupPeriodId),
        playoffTierType: espnsWord(game.playoffTierType),
        home: side(game.home),
        away: side(game.away),
      })),
    },
    replaced,
    people: people.length,
  };
}

/** A new value for each kind of thing we keep, so nothing comes along that was not asked for by name. */
function object(value: unknown): Json {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function string(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** One of ESPN's own words, H2H_POINTS and the like, and never anything else. */
function espnsWord(value: unknown): string | undefined {
  return /^[A-Z0-9_]{1,40}$/.exec(string(value) ?? "")?.[0];
}

function words(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

function list<T>(value: unknown, item: (of: Json) => T): T[] | undefined {
  return Array.isArray(value) ? value.map((v) => item(object(v))) : undefined;
}

function numbered<T>(value: unknown, item: (of: unknown) => T): Record<string, T> | undefined {
  if (value === undefined) return undefined;
  return Object.fromEntries(
    Object.entries(object(value))
      .filter(([name]) => /^\d+$/.test(name))
      .map(([name, v]) => [name, item(v)]),
  );
}

function side(value: unknown) {
  return value === undefined ? undefined : { teamId: number(object(value).teamId) };
}

/**
 * Everybody's first and last names, one list of words for each. ESPN names a new team "Team" and its owner's last name,
 * so the names are in the teams as well as beside them.
 */
function namesOf(members: unknown): string[][] {
  return (list(members, (member) => [member.firstName, member.lastName]) ?? [])
    .flat()
    .map((name) => letters(string(name) ?? ""))
    .filter((name) => name.length > 0);
}

/** "José's Team-2" is jose, s, team. */
function letters(text: string): string[] {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}+/gu) ?? [];
}

/**
 * Whether somebody's name is in it. A longer name counts inside a word too, for "The Smiths" and "SmithSquad"; a short
 * one only as a word, or every team with a "Dan" in the league would lose its "Danger". It would rather take out a name
 * that is only a word than leave one in. A nickname it can't know.
 */
function hasName(text: string, people: string[][]): boolean {
  const said = letters(text);
  return people.some((name) => {
    if (name.length > 1 && said.join("").includes(name.join(""))) return true;
    return name.some((part) => {
      if (part.length >= 4) return said.some((word) => word.includes(part));
      // One Latin letter is an initial. One character of another script can be a whole name.
      const whole = name.length === 1 && (part.length > 1 || !/[a-z]/.test(part));
      return whole && said.includes(part);
    });
  });
}
