/**
 * `lib/espn.ts`: a member's link, and what is left of a saved league before it is sent. The league is made up
 * (`backend/src/test/resources/espn/`), and so is everybody in it.
 */
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import {
  EspnFileError,
  MAX_FILE_BYTES,
  MAX_UPLOAD_BYTES,
  espnDataPage,
  espnLeagueId,
  openEspnFile,
  readEspnFile,
} from "../src/lib/espn.ts";

const fixture = (name: string) =>
  readFileSync(new URL(`../../backend/src/test/resources/espn/${name}`, import.meta.url), "utf8");
const whole = fixture("league.json");

type Page = Record<string, unknown> & {
  members: { firstName: string; lastName: string }[];
  settings: { name: string };
  teams: { id: number; name?: string; location?: string; nickname?: string }[];
};

/** The made-up league with something changed, as a saved file. */
function changed(change: (page: Page) => void): string {
  const page = JSON.parse(whole) as Page;
  change(page);
  return JSON.stringify(page);
}

function refusal(text: string): string {
  try {
    readEspnFile(text);
  } catch (e) {
    assert.ok(e instanceof EspnFileError, String(e));
    return e.message;
  }
  throw new assert.AssertionError({ message: "it was read" });
}

describe("espnLeagueId", () => {
  it("takes a number, or a link to any of the league's pages", () => {
    for (const typed of [
      "1234567",
      " 1234567 ",
      "0001234567",
      "https://fantasy.espn.com/football/league?leagueId=1234567",
      "https://fantasy.espn.com/football/team?leagueId=1234567&teamId=4&seasonId=2026",
      "http://games.espn.com/ffl/leagueoffice?leagueId=1234567&seasonId=2018",
      "fantasy.espn.com/football/league?leagueId=1234567#top",
      "HTTPS://FANTASY.ESPN.COM/football/league?LEAGUEID=1234567",
      espnDataPage("1234567", 2026),
    ]) {
      assert.equal(espnLeagueId(typed), "1234567", typed);
    }
    assert.equal(espnLeagueId("2147483647"), "2147483647");
  });

  it("takes nothing else, as the server doesn't", () => {
    for (const typed of [
      "", " ", "0", "-5", "2147483648", "99999999999", "12e3", "1234567x", "12 34", "١٢٣", "my league",
      "https://fantasy.espn.com/football/league",
      "https://fantasy.espn.com/football/league?leagueId=",
      "https://fantasy.espn.com/football/league?leagueId=12x",
      "https://sleeper.com/leagues/1234567",
      "https://evil.com/?leagueId=1234567",
      "https://evil-espn.com/?leagueId=1234567",
      "https://espn.com.evil.com/?leagueId=1234567",
      "javascript:alert(1)//espn.com?leagueId=5",
    ]) {
      assert.equal(espnLeagueId(typed), null, typed);
    }
  });
});

describe("a saved league", () => {
  it("is cut down to the fields the server reads", () => {
    const { league, externalLeagueId, season } = readEspnFile(whole);
    assert.equal(externalLeagueId, "1234567");
    assert.equal(season, 2026);
    // The server's own tests read this file too, and get the same league out of it as out of the whole one.
    assert.deepEqual(JSON.parse(JSON.stringify({ myTeamExternalId: "1", league })), JSON.parse(fixture("upload.json")));
  });

  it("has nobody in it: no names, no account ids, no stats", () => {
    const sent = JSON.stringify(readEspnFile(whole).league);
    for (const secret of [
      "Avery", "Rowan", "Jules", "Casey", "Quillfeather", "Brackenmoor", "Thistlewood", "Lanternhook",
      "fixture_person", "00000000-0000-4000-8000", "members", "owner", "Owner", "displayName", "stats", "Points", "212.4",
      "1203.4", "fullName", "Fixture Quarterback",
    ]) {
      assert.ok(!sent.includes(secret), secret);
    }
    assert.ok(sent.includes("Fixture Falcons") && sent.includes("9000001"));
    assert.ok(sent.length < whole.length / 2);
  });

  it("leaves out whatever ESPN adds, wherever it adds it", () => {
    const text = changed((page) => {
      page.brandNew = "Avery Quillfeather";
      const mark = (value: unknown) => {
        if (Array.isArray(value)) value.forEach(mark);
        else if (typeof value === "object" && value !== null) {
          Object.values(value).forEach(mark);
          (value as Record<string, unknown>).commissionerNote = "Avery Quillfeather";
        }
      };
      mark(page);
    });
    assert.deepEqual(readEspnFile(text).league, readEspnFile(whole).league);
  });

  it("keeps no words where a number belongs", () => {
    const sent = JSON.stringify(
      readEspnFile(
        changed((page) => {
          const settings = page.settings as unknown as Record<string, Record<string, unknown>>;
          settings.scoringSettings.scoringType = "Avery's scoring";
          const record = (page.teams[0] as unknown as { record: { overall: Record<string, unknown> } }).record.overall;
          Object.assign(record, { pointsFor: "Avery", pointsAgainst: { of: "Avery" }, streakLength: "Avery", streakType: "Avery's" });
          (page.schedule as Record<string, unknown>[])[0].playoffTierType = "Avery won";
          settings.scheduleSettings.matchupPeriods = { 1: ["Avery"], Avery: [1] };
          settings.rosterSettings.lineupSlotCounts = { 0: "Avery", Avery: 1 };
          (page as Record<string, unknown>).scoringPeriodId = "Avery";
        }),
      ).league,
    );
    assert.ok(!sent.includes("Avery"), sent.slice(0, 400));
  });
});

describe("real names in a team's or a league's name", () => {
  const sentNames = (names: string[], members: [string, string][]) => {
    const file = readEspnFile(
      changed((page) => {
        page.members = members.map(([firstName, lastName]) => ({ firstName, lastName }));
        page.teams = names.map((name, i) => ({ id: i + 1, name, roster: { entries: [] } }));
      }),
    );
    return (file.league as { teams: { name: string }[] }).teams.map((t) => t.name);
  };

  it("are replaced, and the member is told which", () => {
    const file = readEspnFile(whole);
    assert.deepEqual(file.replaced, [{ from: "Team Lanternhook", to: "Team 4" }]);
    assert.equal(file.teamNames.get("4"), "Team Lanternhook", "for their own screen, to know their team by");
    assert.equal(file.teamNames.get("2"), "Second Stringers", "a location and a nickname are one name");
  });

  it("are found however they're written", () => {
    const members: [string, string][] = [["José", "Van Dam"], ["Al", "Li"], ["李", "J"], ["Michael", "Smith-Jones"], ["", ""]];
    for (const name of [
      "Team Li", "team li", "JOSE's Giants", "José FC", "The Smiths", "SmithSquad", "smith123", "Jones & Co", "Team Van Dam",
      "VanDam United", "李 United", "Al's Pals", "Michael",
    ]) {
      assert.deepEqual(sentNames([name], members), ["Team 1"], name);
    }
    for (const name of ["Lights Out", "All In", "Van Halen", "Fixture Falcons", "Just Joshing", "J Train", "🏈🏈🏈", "Aloha"]) {
      assert.deepEqual(sentNames([name], members), [name], name);
    }
  });

  it("are looked for in the league's name too", () => {
    const file = readEspnFile(changed((page) => (page.settings.name = "The Brackenmoor Bowl")));
    assert.equal((file.league as Page).settings.name, "ESPN league 1234567");
    assert.ok(file.replaced.some((r) => r.from === "The Brackenmoor Bowl"));
  });
});

describe("a file that is something else", () => {
  it("is refused with what to do about it", () => {
    assert.match(refusal("<!DOCTYPE html><html>"), /isn’t the page of league data/);
    assert.match(refusal(""), /isn’t the page of league data/);
    assert.match(refusal(whole.slice(0, 5000)), /isn’t the page of league data/);
    for (const text of ["null", "[]", "{}", "7", '"league"', '{"id":1,"seasonId":2026,"teams":{},"settings":{}}']) {
      assert.match(refusal(text), /missing parts/, text);
    }
    assert.match(refusal(changed((page) => delete (page as Partial<Page>).settings)), /missing parts/);
    assert.match(refusal(changed((page) => (page.gameId = 2))), /isn’t football/);
  });

  it("is ESPN's own no, when the member wasn't signed in", () => {
    const no = '{"messages":["You are not authorized to view this League."],"details":[{"message":"x","type":"AUTH_LEAGUE_NOT_VISIBLE"}]}';
    assert.match(refusal(no), /Sign in to ESPN/);
  });

  it("is read past the mark some programs put first", () => {
    assert.equal(readEspnFile(`\uFEFF${whole}`).externalLeagueId, "1234567");
  });
});

describe("the two caps", () => {
  it("are the server's, and a big league is far under it", () => {
    const java = readFileSync(
      new URL("../../backend/src/main/java/com/fantasykai/leagues/EspnUpload.java", import.meta.url),
      "utf8",
    );
    assert.equal(Number(/MAX_BYTES = ([\d_]+);/.exec(java)?.[1].replaceAll("_", "")), MAX_UPLOAD_BYTES);
    const settings = readFileSync(new URL("../../backend/src/main/resources/application.yml", import.meta.url), "utf8");
    assert.equal(Number(/espn-max-body-bytes: (\d+)/.exec(settings)?.[1]), MAX_FILE_BYTES, "the same page, read by either");
    const league = readEspnFile(
      changed((page) => {
        const team = page.teams[0] as unknown as { roster: { entries: unknown[] } };
        const entries = Array.from({ length: 40 }, () => team.roster.entries[0]);
        page.teams = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, name: "A team with a rather long name", roster: { entries } }));
        page.schedule = Array.from({ length: 200 }, () => (page.schedule as unknown[])[0]);
      }),
    ).league;
    assert.ok(JSON.stringify(league).length < MAX_UPLOAD_BYTES / 10);
  });

  it("stop a file that doesn't say who is in the league, because nobody could look for their names", async () => {
    // ESPN leaves the members out for somebody it doesn't know, or gives them without a name.
    for (const change of [
      (page: Page) => void delete (page as Record<string, unknown>).members,
      (page: Page) => void (page.members = []),
      (page: Page) => void (page.members = page.members.map(() => ({ firstName: "", lastName: " " }))),
    ]) {
      await assert.rejects(openEspnFile(new Blob([changed(change)])), (e: Error) => {
        assert.ok(e instanceof EspnFileError, String(e));
        assert.match(e.message, /doesn’t say who is in the league.*nothing was sent/);
        assert.match(e.message, /Sign in to ESPN.*open your league’s data.*save that page again/);
        return true;
      });
    }
  });

  it("stop a file before it is read, and a league before it is sent", async () => {
    let opened = false;
    // A real league of 12 was 11 MB, and most of that is what we take out. Three of them fit.
    const large = new Blob([changed((page) => (page.padding = "x".repeat(3 * 11_008_219)))]);
    assert.equal((await openEspnFile(large)).externalLeagueId, "1234567");

    const huge = { size: MAX_FILE_BYTES + 1, text: async () => ((opened = true), whole) } as unknown as Blob;
    await assert.rejects(openEspnFile(huge), /too large to be a page/);
    assert.equal(opened, false);

    const wide = changed((page) => {
      const game = (page.schedule as unknown[])[0];
      page.schedule = Array.from({ length: 20_000 }, () => game);
    });
    await assert.rejects(openEspnFile(new Blob([wide])), /too large to send/);
    assert.equal((await openEspnFile(new Blob([whole]))).externalLeagueId, "1234567");
  });
});

describe("ESPN's sign-in cookies", () => {
  /** Owner decision, 2026-12-27: a private league comes in as a file, or by the extension. We never ask for, read or name their cookies. */
  it("are named nowhere in the site, the API or the browser extension", () => {
    for (const [root, least] of [["../src/", 50], ["../../backend/src/main/", 50], ["../../extension/src/", 5]] as const) {
      const base = new URL(root, import.meta.url);
      const files = readdirSync(base, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|java|yml|sql)$/.test(f));
      assert.ok(files.length >= least, root);
      for (const file of files) {
        assert.doesNotMatch(readFileSync(new URL(file, base), "utf8"), /espn_?s2|\bswid\b/i, file);
      }
    }
  });
});
