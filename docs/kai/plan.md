# Fantasy Kai: every story has a number

Written December 23, 2026. Design: [the canvas](https://claude.ai/artifact/4QgAptckymdpFoTaQyQmxL), page "Every story has a number". Evidence: `findings.md`. Prompts: `prompts.md`.

## The change

Every fantasy site scores points. Stop selling that. Sell what changed this week: an injury, a betting line, a forecast or a new role becomes points for your team, then a move to make.

Your scoring engine stays. It's how a story becomes a number, for any league's rules.

## What I found in your code

| Found | Why it matters | Fixed in prompt |
|---|---|---|
| `InjuryReportIngestor` reads only `report_primary_injury`. It's blank until the final report. On December 23, all 126 week 16 rows had no body part, and the file had it for all 126 in `practice_primary_injury`. | The site can't say what's hurt until the last day | 1 |
| Each pull deletes the week's injury rows and writes new ones | Monday's practice is gone by Tuesday, and you can't get it back later | 1 |
| One pull a day, 6:00 AM ET | Practice reports come out in the afternoon. Sunday's inactive lists come out 90 minutes before kickoff | 1 |
| `games` already stores the spread and total, overwritten each day. No endpoint returns them. | The Games page needs history and an endpoint, not a new source | 1, 8 |
| `temp` and `wind` are filled in after the game | There is no forecast anywhere | 2 |
| The board ranks backup quarterbacks | Sleeper's depth chart order fixes it | 1, 7 |
| Spring Boot 3.5 stopped getting free security fixes on June 30, 2026 (your row 11.5) | Upgrade before adding most of thirteen new tables | 3 |
| Your win model has missed its bar three times, last by .0007 | Trades can ship now if they're valued in points a week | 12 |

## What earned a page

| Idea | Result | Decision |
|---|---|---|
| Injuries | Said 95 / 71 / 15% to play, got 94 / 73 / 18% on 2026 games it had never seen | Lead with it |
| Next man up | 7.9 to 11.7 points when a starting back sits | Lead with it |
| Defenses | 9.3 points a week against 7.1 for drafted ones in 2026. **Did not hold when refitted: 6.3 against 7.8** ([`../perf/streamers.md`](../perf/streamers.md)) | Build. Claim that our order beats recent points, and give the 2018 to 2025 lead over drafted ones only next to the 2026 miss |
| Rookies | No edge on draft day. 2.4 points a game better late than early | Build before the April draft |
| Waivers | Ranking by work beats last week's points, 6.4 to 5.9 a week | Build |
| Betting lines | Small, but there every week | Part of every number |
| Weather | Matters in one game in seven | Say nothing the other six times |
| Kickers | Lost 9 of 15 weeks in 2026 | Show, call it a coin flip |
| College stats | Nothing beyond the draft pick | Don't build |
| All of it, as accuracy | 1% better | Never claim "most accurate" |

## Order

| When | Prompts | Why then |
|---|---|---|
| Now, before week 17 | 0 to 2: save every injury, line and forecast daily. Deploy after 1 and again after 2 | Games run to the Super Bowl on February 14. Each day you don't save is gone |
| January | 3 to 6: Spring Boot 4, the new look, injuries | You can watch it work during the NFL playoffs |
| February and March | 7 to 9: signals, games, rankings, player, kickers and defenses | Nothing is live, so you can backtest in peace |
| Before April 29 | 10: rookies | The NFL draft |
| May to July | 11 and 12: moves, waivers, trades | These need everything above |
| August | 13 and 14: track record, landing, dry run | Preseason is the rehearsal |

If school gets heavy, protect prompts 0 to 2 and 5. The rest can slip. Lost days can't be bought back.

## Database

Every new table keeps your rules: raw facts only, no stored points, no stored rank.

| Migration | Table | Key | Holds |
|---|---|---|---|
| V12 | `injury_day` | season, week, player, seen_on | practice status, game status, body part |
| V12 | `line_day` | game, seen_on | spread, total |
| V12 | `player_day` | player, seen_on | depth chart order, Sleeper's injury status, rostered %, adds |
| V13 | `venues` | stadium_id | name, lat, lon, roof, weather.gov grid URL |
| V13 | `game_forecast` | game, kickoff_at, issued_at | temp, wind, rain chance, short text |
| V14 | `player_week_call` | season, week, player | odds to play, the reason, next man. Locks at kickoff |
| V15 | `player_week_call` | season, week, player | adds hurt players we list without odds: under 7 usual points, on half of Sleeper's teams or more |
| V16 | `player_week_signal` | season, week, provider, player, signal | one multiplier on his stat line, plus its inputs. Locks at kickoff |
| V17 | `kicker_game_stats`, `defense_game_stats` | player or team, game | only what `player_game_stats` lacks: missed kicks by distance and yards of made ones; fumble touchdowns, safeties and yards allowed |
| V17 | `kicker_week_projection`, `defense_week_projection` | season, week, provider, player or team | projected raw stats, and the line after each reason. Locks at kickoff |
| V18 | `team_game_plays`, `defense_game_snaps` | team or player, game | an offense's dropbacks, pressures and clock between snaps; each defender's share of the snaps. This season and the two before |
| V18 | `team_game_fourth_downs` | team, game, situation | fourth downs in range, and how many were not kicked. Only shown |
| V18 | `defense_week_projection` | season, week, provider, team | adds what the new reasons name: pressure, pace, weather, starters out. And a fact that is not counted: the opponent's backup quarterback |
| V18 | `kicker_week_projection` | season, week, provider, player | adds two facts that are not counted: how often his team goes for it, and his accuracy by distance |
| V19 | `player_game_role` | player, game | snaps, plays and expected points added, from 2020. For the role and EPA signals |
| V19 | `player_game_expected_stats` | player, game | the stat line an average player makes of his chances (ffopportunity). Never points |
| V19 | `player_week_signal` | season, week, provider, player, signal | adds what the role and EPA signals were made from |
| V20 | `player_draft` | player | season, round, pick, team |
| V20 | `report_link` | id | player, source, author, time, URL, our one-line note. Never their text |

`player_game_stats` doesn't change.

## Backend

**How a number is built**

```
usual stat line            his projection today (weighted average, unchanged)
x line x weather x back x teammate x role x EPA     one multiplier each, from player_week_signal
= this week's stat line    scored by ScoringEngine, for any rules
```

Points for each reason are the score after it minus the score before it, always in that order. So the parts add up to the total under every league's rules.

**Pulls (Eastern time)**

| When | What |
|---|---|
| 6:00 AM daily | nflverse: stats, play-by-play, snaps, rosters, injuries, lines. ffopportunity: expected stats |
| 6 AM, noon, 6 PM daily, plus 10 AM Sunday | weather.gov |
| 8:00 PM Monday to Saturday | nflverse injuries and lines, then Sleeper's one players call, then ffopportunity again |
| 11:45 AM Sunday | Sleeper's one players call, so inactives are in before 1:00 |

After each pull, rebuild the coming week's calls, signals and projections. Requests only read. That keeps the free server quick.

**Endpoints**

| Path | For |
|---|---|
| `GET /api/v1/injuries?season&week` | Injuries, Player |
| `GET /api/v1/games?season&week` | Games |
| `GET /api/v1/projections` (add `reasons`) | Rankings, Player |
| `GET /api/v1/streamers?season&week&leagueId` | Kickers and defenses |
| `GET /api/v1/rookies?season` | Rookies |
| `GET /api/v1/leagues/{id}/moves` | This week |
| `GET /api/v1/leagues/{id}/waivers` | Waivers |
| `POST /api/v1/leagues/{id}/trades/evaluate` | Trades |
| `GET /api/v1/record?season` | Track record |

## Sources and cost

| Source | Cost | Rule to respect |
|---|---|---|
| nflverse | Free | Credit it (CC BY 4.0) |
| ffopportunity, by ffverse | Free | Credit it, and share what is made from it under the same license (CC BY-SA 4.0) |
| Sleeper | Free | Non-commercial only. One players call a day |
| weather.gov | Free | US only. Send a contact in the User-Agent |
| Fantasy Football Calculator (August drafts) | Free | Credit it |
| CollegeFootballData (the 2027 class) | Free key | Monthly call limit |
| The Odds API (fresher lines, optional) | 500 credits a month free, then $30 | Don't need it yet |
| X API (reporters and doctors, optional) | Half a cent a post read | See below |

## Reporters and Twitter doctors

Don't scrape them. X's terms want reuse to go through its API, and deleted posts have to come down.

1. **Start free:** practice reports, game status and a link to each team's official report. That is all the odds above needed.
2. **Add X in September if you miss it.** Follow a short list of beat reporters and doctors, search only for injury words, and store the post's ID, author, time and link. Show "Jeff McLane posted about Barkley, 6:54 PM" and link out. My guess is $8 to $15 a month in season, at 50 to 100 posts a day.

## Your calls

1. Kickers and defenses reverse north-star §9. I'd do it.
2. Trades in points a week reverse part of §4 and §7 until the win model passes. I'd do it.
3. The landing page only shows what's live, so it changes near the end. I'd hold to that.

## What could go wrong

- Merging doesn't update the API. Vercel deploys the website, and you deploy the API by hand (`deploy/README.md`, section 7). A merged change once sat undeployed from September 29 to October 8. Prompt 1 saves nothing until it's deployed. On December 23 the live API had the same code as `main`, so that deploy carries only prompt 1.
- nflverse's injury file may update too late for Thursday games. Prompt 1 logs when it really changes. If it's late, use Sleeper's status that night.
- One Sleeper call a day covers inactives for the 1:00 games. Later games keep their Friday odds until you add X.
- Odds move all week. Barkley's 17% on Tuesday isn't his number after Wednesday. The page says "as it stands".
- Next man up rests on 20 cases this season. Keep grading it.
- Signals can't be allowed to break a projection. Missing line or forecast means skip it and say so.
- You'd still open Flock for mock drafts. They aren't in this plan. Decide in June.
