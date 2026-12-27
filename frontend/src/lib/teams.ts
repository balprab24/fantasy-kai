/**
 * What people call a team. The API sends nflverse's abbreviations, and "RB, Lions" reads where
 * "RB, DET" has to be decoded. The Rams are `LA` in nflverse's files and `LAR` in others; both are
 * here, and so are the three abbreviations a career can still carry from before a move.
 */
const NICKNAMES: Record<string, string> = {
  ARI: "Cardinals", ATL: "Falcons", BAL: "Ravens", BUF: "Bills", CAR: "Panthers", CHI: "Bears",
  CIN: "Bengals", CLE: "Browns", DAL: "Cowboys", DEN: "Broncos", DET: "Lions", GB: "Packers",
  HOU: "Texans", IND: "Colts", JAX: "Jaguars", KC: "Chiefs", LA: "Rams", LAR: "Rams",
  LAC: "Chargers", LV: "Raiders", MIA: "Dolphins", MIN: "Vikings", NE: "Patriots", NO: "Saints",
  NYG: "Giants", NYJ: "Jets", PHI: "Eagles", PIT: "Steelers", SEA: "Seahawks", SF: "49ers",
  TB: "Buccaneers", TEN: "Titans", WAS: "Commanders",
  OAK: "Raiders", SD: "Chargers", STL: "Rams",
};

/** "Lions" for `DET`; an abbreviation this list does not have is shown as it came. */
export function teamNickname(abbr: string): string {
  return Object.hasOwn(NICKNAMES, abbr) ? NICKNAMES[abbr] : abbr;
}

/** The same in a table's narrow column, by the letters: "vs NYG", "at PIT". */
export function matchupShort(opponent: string, home: boolean): string {
  return `${home ? "vs" : "at"} ${opponent}`;
}

/**
 * Who he plays and where, as a list says it: "vs Giants" at home, "at Steelers" away. The name
 * alone when the data cannot say whose field it was, a dash when it cannot say who.
 */
export function matchup(opponent: string | null, home: boolean | null): string {
  if (opponent === null) return "–";
  const name = teamNickname(opponent);
  return home === null ? name : `${home ? "vs" : "at"} ${name}`;
}
