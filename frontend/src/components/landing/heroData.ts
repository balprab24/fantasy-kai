import type { GameWeek, RankingRow } from "@/lib/types";

/**
 * The public pages' evidence: real API responses, captured. Written by
 * `scripts/capture-landing.mjs`, which lists every request it makes; re-run it to bring the pages up
 * to date. Do not edit by hand.
 *
 * It goes stale as the season moves. The pages say which week and which day it is from, and
 * `scripts/session-check.sh` warns once a newer week has finished.
 */

/** The day of the capture, Eastern. */
export const HERO_CAPTURED = "2026-12-24";

/** The season of the board and the games. */
export const HERO_SEASON = 2026;

/** The last week the board counts. */
export const HERO_THROUGH_WEEK = 15;

/** The week being played when captured: every game, its line and its latest forecast. */
export const HERO_GAMES: GameWeek = {
  "season": 2026,
  "week": 16,
  "games": [
    {
      "id": 1918,
      "kickoff": "2026-12-25T01:15:00Z",
      "away": {
        "team": "HOU",
        "expected": 21,
        "score": null,
        "quarterback": {
          "playerId": 21319,
          "name": "C.J. Stroud"
        }
      },
      "home": {
        "team": "PHI",
        "expected": 14.5,
        "score": null,
        "quarterback": {
          "playerId": 14860,
          "name": "Tanner McKee"
        }
      },
      "spreadLine": -6.5,
      "totalLine": 35.5,
      "stadium": {
        "id": "PHI00",
        "name": "Lincoln Financial Field"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 49,
        "wind": 10,
        "rainChance": 100,
        "shortText": "Light Rain",
        "issuedAt": "2026-12-24T14:07:25Z"
      }
    },
    {
      "id": 1919,
      "kickoff": "2026-12-25T18:00:00Z",
      "away": {
        "team": "GB",
        "expected": 22.5,
        "score": null,
        "quarterback": {
          "playerId": 13707,
          "name": "Jordan Love"
        }
      },
      "home": {
        "team": "CHI",
        "expected": 26,
        "score": null,
        "quarterback": {
          "playerId": 23961,
          "name": "Caleb Williams"
        }
      },
      "spreadLine": 3.5,
      "totalLine": 48.5,
      "stadium": {
        "id": "CHI98",
        "name": "Soldier Field"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 29,
        "wind": 20,
        "rainChance": 0,
        "shortText": "Sunny",
        "issuedAt": "2026-12-24T18:21:07Z"
      }
    },
    {
      "id": 1920,
      "kickoff": "2026-12-25T21:30:00Z",
      "away": {
        "team": "BUF",
        "expected": 27.75,
        "score": null,
        "quarterback": {
          "playerId": 344,
          "name": "Josh Allen"
        }
      },
      "home": {
        "team": "DEN",
        "expected": 24.75,
        "score": null,
        "quarterback": {
          "playerId": 16418,
          "name": "Bo Nix"
        }
      },
      "spreadLine": -3,
      "totalLine": 52.5,
      "stadium": {
        "id": "DEN00",
        "name": "Empower Field at Mile High"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 47,
        "wind": 5,
        "rainChance": 2,
        "shortText": "Partly Sunny",
        "issuedAt": "2026-12-24T18:46:01Z"
      }
    },
    {
      "id": 1921,
      "kickoff": "2026-12-26T01:15:00Z",
      "away": {
        "team": "LA",
        "expected": 17.5,
        "score": null,
        "quarterback": {
          "playerId": 20944,
          "name": "Matthew Stafford"
        }
      },
      "home": {
        "team": "SEA",
        "expected": 21,
        "score": null,
        "quarterback": {
          "playerId": 5158,
          "name": "Sam Darnold"
        }
      },
      "spreadLine": 3.5,
      "totalLine": 38.5,
      "stadium": {
        "id": "SEA00",
        "name": "Lumen Field"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 43,
        "wind": 7,
        "rainChance": 9,
        "shortText": "Partly Sunny",
        "issuedAt": "2026-12-24T10:00:38Z"
      }
    },
    {
      "id": 1924,
      "kickoff": "2026-12-26T21:30:00Z",
      "away": {
        "team": "CIN",
        "expected": 30.5,
        "score": null,
        "quarterback": {
          "playerId": 3167,
          "name": "Joe Burrow"
        }
      },
      "home": {
        "team": "IND",
        "expected": 23,
        "score": null,
        "quarterback": {
          "playerId": 18560,
          "name": "Anthony Richardson"
        }
      },
      "spreadLine": -7.5,
      "totalLine": 53.5,
      "stadium": {
        "id": "IND00",
        "name": "Lucas Oil Stadium"
      },
      "abroad": false,
      "roof": "RETRACTABLE",
      "forecast": null
    },
    {
      "id": 1926,
      "kickoff": "2026-12-27T01:00:00Z",
      "away": {
        "team": "WAS",
        "expected": 17.75,
        "score": null,
        "quarterback": {
          "playerId": 5106,
          "name": "Jayden Daniels"
        }
      },
      "home": {
        "team": "MIN",
        "expected": 24.75,
        "score": null,
        "quarterback": {
          "playerId": 4715,
          "name": "Kirk Cousins"
        }
      },
      "spreadLine": 7,
      "totalLine": 42.5,
      "stadium": {
        "id": "MIN01",
        "name": "U.S. Bank Stadium"
      },
      "abroad": false,
      "roof": "INDOORS",
      "forecast": null
    },
    {
      "id": 1922,
      "kickoff": "2026-12-27T18:00:00Z",
      "away": {
        "team": "TB",
        "expected": 22.75,
        "score": null,
        "quarterback": {
          "playerId": 14420,
          "name": "Baker Mayfield"
        }
      },
      "home": {
        "team": "ATL",
        "expected": 19.75,
        "score": null,
        "quarterback": {
          "playerId": 5071,
          "name": "Andy Dalton"
        }
      },
      "spreadLine": -3,
      "totalLine": 42.5,
      "stadium": {
        "id": "ATL97",
        "name": "Mercedes-Benz Stadium"
      },
      "abroad": false,
      "roof": "RETRACTABLE",
      "forecast": null
    },
    {
      "id": 1923,
      "kickoff": "2026-12-27T18:00:00Z",
      "away": {
        "team": "CLE",
        "expected": 19.25,
        "score": null,
        "quarterback": {
          "playerId": 19445,
          "name": "Shedeur Sanders"
        }
      },
      "home": {
        "team": "BAL",
        "expected": 22.25,
        "score": null,
        "quarterback": {
          "playerId": 2470,
          "name": "Jacoby Brissett"
        }
      },
      "spreadLine": 3,
      "totalLine": 41.5,
      "stadium": {
        "id": "BAL00",
        "name": "M&T Bank Stadium"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 46,
        "wind": 5,
        "rainChance": 14,
        "shortText": "Mostly Cloudy",
        "issuedAt": "2026-12-24T18:23:31Z"
      }
    },
    {
      "id": 1925,
      "kickoff": "2026-12-27T18:00:00Z",
      "away": {
        "team": "LAC",
        "expected": 23.5,
        "score": null,
        "quarterback": {
          "playerId": 9744,
          "name": "Justin Herbert"
        }
      },
      "home": {
        "team": "MIA",
        "expected": 19,
        "score": null,
        "quarterback": {
          "playerId": 24343,
          "name": "Malik Willis"
        }
      },
      "spreadLine": -4.5,
      "totalLine": 42.5,
      "stadium": {
        "id": "MIA00",
        "name": "Hard Rock Stadium"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 77,
        "wind": 8,
        "rainChance": 48,
        "shortText": "Chance Rain Showers",
        "issuedAt": "2026-12-24T19:01:50Z"
      }
    },
    {
      "id": 1927,
      "kickoff": "2026-12-27T18:00:00Z",
      "away": {
        "team": "ARI",
        "expected": 19,
        "score": null,
        "quarterback": {
          "playerId": 1397,
          "name": "Carson Beck"
        }
      },
      "home": {
        "team": "NO",
        "expected": 25.5,
        "score": null,
        "quarterback": {
          "playerId": 18216,
          "name": "Spencer Rattler"
        }
      },
      "spreadLine": 6.5,
      "totalLine": 44.5,
      "stadium": {
        "id": "NOR00",
        "name": "Caesars Superdome"
      },
      "abroad": false,
      "roof": "INDOORS",
      "forecast": null
    },
    {
      "id": 1928,
      "kickoff": "2026-12-27T18:00:00Z",
      "away": {
        "team": "NE",
        "expected": 19.25,
        "score": null,
        "quarterback": {
          "playerId": 5491,
          "name": "Tommy DeVito"
        }
      },
      "home": {
        "team": "NYJ",
        "expected": 22.25,
        "score": null,
        "quarterback": {
          "playerId": 20508,
          "name": "Geno Smith"
        }
      },
      "spreadLine": 3,
      "totalLine": 41.5,
      "stadium": {
        "id": "NYC01",
        "name": "MetLife Stadium"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 48,
        "wind": 3,
        "rainChance": 9,
        "shortText": "Mostly Cloudy",
        "issuedAt": "2026-12-24T18:07:17Z"
      }
    },
    {
      "id": 1929,
      "kickoff": "2026-12-27T18:00:00Z",
      "away": {
        "team": "CAR",
        "expected": 22.75,
        "score": null,
        "quarterback": {
          "playerId": 24907,
          "name": "Bryce Young"
        }
      },
      "home": {
        "team": "PIT",
        "expected": 19.75,
        "score": null,
        "quarterback": {
          "playerId": 10404,
          "name": "Will Howard"
        }
      },
      "spreadLine": -3,
      "totalLine": 42.5,
      "stadium": {
        "id": "PIT00",
        "name": "Acrisure Stadium"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 42,
        "wind": 5,
        "rainChance": 40,
        "shortText": "Chance Light Rain",
        "issuedAt": "2026-12-24T18:16:23Z"
      }
    },
    {
      "id": 1930,
      "kickoff": "2026-12-27T21:05:00Z",
      "away": {
        "team": "TEN",
        "expected": 24.25,
        "score": null,
        "quarterback": {
          "playerId": 23182,
          "name": "Cam Ward"
        }
      },
      "home": {
        "team": "LV",
        "expected": 27.25,
        "score": null,
        "quarterback": {
          "playerId": 15119,
          "name": "Fernando Mendoza"
        }
      },
      "spreadLine": 3,
      "totalLine": 51.5,
      "stadium": {
        "id": "VEG00",
        "name": "Allegiant Stadium"
      },
      "abroad": false,
      "roof": "INDOORS",
      "forecast": null
    },
    {
      "id": 1931,
      "kickoff": "2026-12-27T21:25:00Z",
      "away": {
        "team": "SF",
        "expected": 25.25,
        "score": null,
        "quarterback": {
          "playerId": 18022,
          "name": "Brock Purdy"
        }
      },
      "home": {
        "team": "KC",
        "expected": 22.25,
        "score": null,
        "quarterback": {
          "playerId": 13961,
          "name": "Patrick Mahomes"
        }
      },
      "spreadLine": -3,
      "totalLine": 47.5,
      "stadium": {
        "id": "KAN00",
        "name": "GEHA Field at Arrowhead Stadium"
      },
      "abroad": false,
      "roof": "OUTDOORS",
      "forecast": {
        "temp": 42,
        "wind": 5,
        "rainChance": 0,
        "shortText": "Sunny",
        "issuedAt": "2026-12-24T11:11:39Z"
      }
    },
    {
      "id": 1932,
      "kickoff": "2026-12-28T01:20:00Z",
      "away": {
        "team": "JAX",
        "expected": 29,
        "score": null,
        "quarterback": {
          "playerId": 13137,
          "name": "Trevor Lawrence"
        }
      },
      "home": {
        "team": "DAL",
        "expected": 25.5,
        "score": null,
        "quarterback": {
          "playerId": 17878,
          "name": "Dak Prescott"
        }
      },
      "spreadLine": -3.5,
      "totalLine": 54.5,
      "stadium": {
        "id": "DAL00",
        "name": "AT&T Stadium"
      },
      "abroad": false,
      "roof": "RETRACTABLE",
      "forecast": null
    },
    {
      "id": 1933,
      "kickoff": "2026-12-29T01:15:00Z",
      "away": {
        "team": "NYG",
        "expected": 22.25,
        "score": null,
        "quarterback": {
          "playerId": 14513,
          "name": "J.J. McCarthy"
        }
      },
      "home": {
        "team": "DET",
        "expected": 28.25,
        "score": null,
        "quarterback": {
          "playerId": 8050,
          "name": "Jared Goff"
        }
      },
      "spreadLine": 6,
      "totalLine": 50.5,
      "stadium": {
        "id": "DET00",
        "name": "Ford Field"
      },
      "abroad": false,
      "roof": "INDOORS",
      "forecast": null
    }
  ]
};

/** The top 60 of the season under Half PPR. */
export const HERO_BOARD: RankingRow[] = [
  {
    "rank": 1,
    "playerId": 7871,
    "name": "Jahmyr Gibbs",
    "position": "RB",
    "team": "DET",
    "gamesPlayed": 13,
    "points": 354.1,
    "pointsPerGame": 27.24,
    "espnId": null
  },
  {
    "rank": 2,
    "playerId": 344,
    "name": "Josh Allen",
    "position": "QB",
    "team": "BUF",
    "gamesPlayed": 14,
    "points": 327.58,
    "pointsPerGame": 23.4,
    "espnId": null
  },
  {
    "rank": 3,
    "playerId": 3167,
    "name": "Joe Burrow",
    "position": "QB",
    "team": "CIN",
    "gamesPlayed": 14,
    "points": 312.44,
    "pointsPerGame": 22.32,
    "espnId": null
  },
  {
    "rank": 4,
    "playerId": 10441,
    "name": "Chuba Hubbard",
    "position": "RB",
    "team": "CAR",
    "gamesPlayed": 14,
    "points": 307.5,
    "pointsPerGame": 21.96,
    "espnId": null
  },
  {
    "rank": 5,
    "playerId": 20739,
    "name": "Jaxon Smith-Njigba",
    "position": "WR",
    "team": "SEA",
    "gamesPlayed": 14,
    "points": 304.76,
    "pointsPerGame": 21.77,
    "espnId": null
  },
  {
    "rank": 6,
    "playerId": 17878,
    "name": "Dak Prescott",
    "position": "QB",
    "team": "DAL",
    "gamesPlayed": 14,
    "points": 299.16,
    "pointsPerGame": 21.37,
    "espnId": null
  },
  {
    "rank": 7,
    "playerId": 18022,
    "name": "Brock Purdy",
    "position": "QB",
    "team": "SF",
    "gamesPlayed": 13,
    "points": 296.54,
    "pointsPerGame": 22.81,
    "espnId": null
  },
  {
    "rank": 8,
    "playerId": 13707,
    "name": "Jordan Love",
    "position": "QB",
    "team": "GB",
    "gamesPlayed": 14,
    "points": 284.78,
    "pointsPerGame": 20.34,
    "espnId": null
  },
  {
    "rank": 9,
    "playerId": 14480,
    "name": "Christian McCaffrey",
    "position": "RB",
    "team": "SF",
    "gamesPlayed": 14,
    "points": 281.9,
    "pointsPerGame": 20.14,
    "espnId": null
  },
  {
    "rank": 10,
    "playerId": 24907,
    "name": "Bryce Young",
    "position": "QB",
    "team": "CAR",
    "gamesPlayed": 14,
    "points": 269.68,
    "pointsPerGame": 19.26,
    "espnId": null
  },
  {
    "rank": 11,
    "playerId": 21319,
    "name": "C.J. Stroud",
    "position": "QB",
    "team": "HOU",
    "gamesPlayed": 14,
    "points": 263.46,
    "pointsPerGame": 18.82,
    "espnId": null
  },
  {
    "rank": 12,
    "playerId": 8050,
    "name": "Jared Goff",
    "position": "QB",
    "team": "DET",
    "gamesPlayed": 14,
    "points": 251.7,
    "pointsPerGame": 17.98,
    "espnId": null
  },
  {
    "rank": 13,
    "playerId": 4715,
    "name": "Kirk Cousins",
    "position": "QB",
    "team": "MIN",
    "gamesPlayed": 15,
    "points": 249.32,
    "pointsPerGame": 16.62,
    "espnId": null
  },
  {
    "rank": 14,
    "playerId": 4536,
    "name": "James Cook",
    "position": "RB",
    "team": "BUF",
    "gamesPlayed": 14,
    "points": 249.3,
    "pointsPerGame": 17.81,
    "espnId": null
  },
  {
    "rank": 15,
    "playerId": 12945,
    "name": "CeeDee Lamb",
    "position": "WR",
    "team": "DAL",
    "gamesPlayed": 14,
    "points": 246.6,
    "pointsPerGame": 17.61,
    "espnId": null
  },
  {
    "rank": 16,
    "playerId": 13961,
    "name": "Patrick Mahomes",
    "position": "QB",
    "team": "KC",
    "gamesPlayed": 14,
    "points": 243.1,
    "pointsPerGame": 17.36,
    "espnId": null
  },
  {
    "rank": 17,
    "playerId": 18803,
    "name": "Bijan Robinson",
    "position": "RB",
    "team": "ATL",
    "gamesPlayed": 14,
    "points": 240.6,
    "pointsPerGame": 17.19,
    "espnId": null
  },
  {
    "rank": 18,
    "playerId": 23056,
    "name": "Kenneth Walker III",
    "position": "RB",
    "team": "KC",
    "gamesPlayed": 11,
    "points": 234.2,
    "pointsPerGame": 21.29,
    "espnId": null
  },
  {
    "rank": 19,
    "playerId": 23182,
    "name": "Cam Ward",
    "position": "QB",
    "team": "TEN",
    "gamesPlayed": 14,
    "points": 232.7,
    "pointsPerGame": 16.62,
    "espnId": null
  },
  {
    "rank": 20,
    "playerId": 3865,
    "name": "Ja'Marr Chase",
    "position": "WR",
    "team": "CIN",
    "gamesPlayed": 14,
    "points": 226.7,
    "pointsPerGame": 16.19,
    "espnId": null
  },
  {
    "rank": 21,
    "playerId": 24100,
    "name": "Javonte Williams",
    "position": "RB",
    "team": "DAL",
    "gamesPlayed": 14,
    "points": 224.1,
    "pointsPerGame": 16.01,
    "espnId": null
  },
  {
    "rank": 22,
    "playerId": 10769,
    "name": "Bucky Irving",
    "position": "RB",
    "team": "TB",
    "gamesPlayed": 13,
    "points": 221.4,
    "pointsPerGame": 17.03,
    "espnId": null
  },
  {
    "rank": 23,
    "playerId": 13137,
    "name": "Trevor Lawrence",
    "position": "QB",
    "team": "JAX",
    "gamesPlayed": 13,
    "points": 220.88,
    "pointsPerGame": 16.99,
    "espnId": null
  },
  {
    "rank": 24,
    "playerId": 23961,
    "name": "Caleb Williams",
    "position": "QB",
    "team": "CHI",
    "gamesPlayed": 11,
    "points": 220.06,
    "pointsPerGame": 20.01,
    "espnId": null
  },
  {
    "rank": 25,
    "playerId": 23372,
    "name": "Christian Watson",
    "position": "WR",
    "team": "GB",
    "gamesPlayed": 14,
    "points": 218.8,
    "pointsPerGame": 15.63,
    "espnId": null
  },
  {
    "rank": 26,
    "playerId": 21702,
    "name": "Jonathan Taylor",
    "position": "RB",
    "team": "IND",
    "gamesPlayed": 14,
    "points": 216.6,
    "pointsPerGame": 15.47,
    "espnId": null
  },
  {
    "rank": 27,
    "playerId": 20925,
    "name": "Amon-Ra St. Brown",
    "position": "WR",
    "team": "DET",
    "gamesPlayed": 14,
    "points": 215.4,
    "pointsPerGame": 15.39,
    "espnId": null
  },
  {
    "rank": 28,
    "playerId": 16418,
    "name": "Bo Nix",
    "position": "QB",
    "team": "DEN",
    "gamesPlayed": 14,
    "points": 204.38,
    "pointsPerGame": 14.6,
    "espnId": null
  },
  {
    "rank": 29,
    "playerId": 8073,
    "name": "Matthew Golden",
    "position": "WR",
    "team": "GB",
    "gamesPlayed": 14,
    "points": 203.7,
    "pointsPerGame": 14.55,
    "espnId": null
  },
  {
    "rank": 30,
    "playerId": 17722,
    "name": "Tony Pollard",
    "position": "RB",
    "team": "TEN",
    "gamesPlayed": 14,
    "points": 202.4,
    "pointsPerGame": 14.46,
    "espnId": null
  },
  {
    "rank": 31,
    "playerId": 14975,
    "name": "Tetairoa McMillan",
    "position": "WR",
    "team": "CAR",
    "gamesPlayed": 14,
    "points": 200.4,
    "pointsPerGame": 14.31,
    "espnId": null
  },
  {
    "rank": 32,
    "playerId": 9715,
    "name": "Derrick Henry",
    "position": "RB",
    "team": "BAL",
    "gamesPlayed": 14,
    "points": 199.48,
    "pointsPerGame": 14.25,
    "espnId": null
  },
  {
    "rank": 33,
    "playerId": 20944,
    "name": "Matthew Stafford",
    "position": "QB",
    "team": "LA",
    "gamesPlayed": 14,
    "points": 196.5,
    "pointsPerGame": 14.04,
    "espnId": null
  },
  {
    "rank": 34,
    "playerId": 21490,
    "name": "D'Andre Swift",
    "position": "RB",
    "team": "CHI",
    "gamesPlayed": 13,
    "points": 196.4,
    "pointsPerGame": 15.11,
    "espnId": null
  },
  {
    "rank": 35,
    "playerId": 11156,
    "name": "Ashton Jeanty",
    "position": "RB",
    "team": "LV",
    "gamesPlayed": 14,
    "points": 195.4,
    "pointsPerGame": 13.96,
    "espnId": null
  },
  {
    "rank": 36,
    "playerId": 20508,
    "name": "Geno Smith",
    "position": "QB",
    "team": "NYJ",
    "gamesPlayed": 14,
    "points": 195.18,
    "pointsPerGame": 13.94,
    "espnId": null
  },
  {
    "rank": 37,
    "playerId": 16743,
    "name": "Chris Olave",
    "position": "WR",
    "team": "NO",
    "gamesPlayed": 14,
    "points": 192.4,
    "pointsPerGame": 13.74,
    "espnId": null
  },
  {
    "rank": 38,
    "playerId": 5106,
    "name": "Jayden Daniels",
    "position": "QB",
    "team": "WAS",
    "gamesPlayed": 12,
    "points": 188.96,
    "pointsPerGame": 15.75,
    "espnId": null
  },
  {
    "rank": 39,
    "playerId": 20079,
    "name": "Tyler Shough",
    "position": "QB",
    "team": "NO",
    "gamesPlayed": 11,
    "points": 183.12,
    "pointsPerGame": 16.65,
    "espnId": null
  },
  {
    "rank": 40,
    "playerId": 4658,
    "name": "Blake Corum",
    "position": "RB",
    "team": "LA",
    "gamesPlayed": 14,
    "points": 182.5,
    "pointsPerGame": 13.04,
    "espnId": null
  },
  {
    "rank": 41,
    "playerId": 14406,
    "name": "Drake Maye",
    "position": "QB",
    "team": "NE",
    "gamesPlayed": 10,
    "points": 182.2,
    "pointsPerGame": 18.22,
    "espnId": null
  },
  {
    "rank": 42,
    "playerId": 9871,
    "name": "Tee Higgins",
    "position": "WR",
    "team": "CIN",
    "gamesPlayed": 12,
    "points": 180.9,
    "pointsPerGame": 15.08,
    "espnId": null
  },
  {
    "rank": 43,
    "playerId": 14473,
    "name": "Trey McBride",
    "position": "TE",
    "team": "ARI",
    "gamesPlayed": 14,
    "points": 180.5,
    "pointsPerGame": 12.89,
    "espnId": null
  },
  {
    "rank": 44,
    "playerId": 9744,
    "name": "Justin Herbert",
    "position": "QB",
    "team": "LAC",
    "gamesPlayed": 13,
    "points": 179.32,
    "pointsPerGame": 13.79,
    "espnId": null
  },
  {
    "rank": 45,
    "playerId": 24155,
    "name": "Kyren Williams",
    "position": "RB",
    "team": "LA",
    "gamesPlayed": 14,
    "points": 177.7,
    "pointsPerGame": 12.69,
    "espnId": null
  },
  {
    "rank": 46,
    "playerId": 2470,
    "name": "Jacoby Brissett",
    "position": "QB",
    "team": "BAL",
    "gamesPlayed": 13,
    "points": 177.5,
    "pointsPerGame": 13.65,
    "espnId": null
  },
  {
    "rank": 47,
    "playerId": 21132,
    "name": "Rhamondre Stevenson",
    "position": "RB",
    "team": "NE",
    "gamesPlayed": 14,
    "points": 175.2,
    "pointsPerGame": 12.51,
    "espnId": null
  },
  {
    "rank": 48,
    "playerId": 11174,
    "name": "Justin Jefferson",
    "position": "WR",
    "team": "MIN",
    "gamesPlayed": 13,
    "points": 174.8,
    "pointsPerGame": 13.45,
    "espnId": null
  },
  {
    "rank": 49,
    "playerId": 22604,
    "name": "Bhayshul Tuten",
    "position": "RB",
    "team": "JAX",
    "gamesPlayed": 12,
    "points": 172.6,
    "pointsPerGame": 14.38,
    "espnId": null
  },
  {
    "rank": 50,
    "playerId": 13471,
    "name": "Isaiah Likely",
    "position": "TE",
    "team": "NYG",
    "gamesPlayed": 14,
    "points": 170.8,
    "pointsPerGame": 12.2,
    "espnId": null
  },
  {
    "rank": 51,
    "playerId": 7100,
    "name": "Zay Flowers",
    "position": "WR",
    "team": "BAL",
    "gamesPlayed": 13,
    "points": 170.5,
    "pointsPerGame": 13.12,
    "espnId": null
  },
  {
    "rank": 52,
    "playerId": 12621,
    "name": "George Kittle",
    "position": "TE",
    "team": "SF",
    "gamesPlayed": 14,
    "points": 169.7,
    "pointsPerGame": 12.12,
    "espnId": null
  },
  {
    "rank": 53,
    "playerId": 24092,
    "name": "Jameson Williams",
    "position": "WR",
    "team": "DET",
    "gamesPlayed": 14,
    "points": 169.2,
    "pointsPerGame": 12.09,
    "espnId": null
  },
  {
    "rank": 54,
    "playerId": 13617,
    "name": "Drake London",
    "position": "WR",
    "team": "ATL",
    "gamesPlayed": 14,
    "points": 168.7,
    "pointsPerGame": 12.05,
    "espnId": null
  },
  {
    "rank": 55,
    "playerId": 17541,
    "name": "George Pickens",
    "position": "WR",
    "team": "DAL",
    "gamesPlayed": 13,
    "points": 167.6,
    "pointsPerGame": 12.89,
    "espnId": null
  },
  {
    "rank": 56,
    "playerId": 23240,
    "name": "Jaylen Warren",
    "position": "RB",
    "team": "PIT",
    "gamesPlayed": 14,
    "points": 165.9,
    "pointsPerGame": 11.85,
    "espnId": null
  },
  {
    "rank": 57,
    "playerId": 16151,
    "name": "Malik Nabers",
    "position": "WR",
    "team": "NYG",
    "gamesPlayed": 14,
    "points": 165.1,
    "pointsPerGame": 11.79,
    "espnId": null
  },
  {
    "rank": 58,
    "playerId": 5158,
    "name": "Sam Darnold",
    "position": "QB",
    "team": "SEA",
    "gamesPlayed": 11,
    "points": 159.74,
    "pointsPerGame": 14.52,
    "espnId": null
  },
  {
    "rank": 59,
    "playerId": 3072,
    "name": "Luther Burden III",
    "position": "WR",
    "team": "CHI",
    "gamesPlayed": 14,
    "points": 157.4,
    "pointsPerGame": 11.24,
    "espnId": null
  },
  {
    "rank": 60,
    "playerId": 23375,
    "name": "Deshaun Watson",
    "position": "QB",
    "team": "CLE",
    "gamesPlayed": 10,
    "points": 156.72,
    "pointsPerGame": 15.67,
    "espnId": null
  }
];
