# Prompts for Claude Code

Paste one at a time, in order. Each is one branch and one PR. Merge before you start the next. Every prompt assumes `docs/kai/` is in the repo. They work the same on the Mac and the PC.

**Merging updates the website, not the API.** Vercel deploys `main` by itself. The API only changes when you deploy it, so run the Deploy prompt below after any PR that touches `backend/`. If one PR has both, merge it and deploy right away.

---

## 0. Put the plan in the repo

```
I added docs/kai/ to this repo. Branch from the latest origin/main. If this folder has other uncommitted work, stop and tell me.

Read docs/kai/plan.md, docs/kai/findings.md and docs/kai/DESIGN.md first.

Docs only, one PR:
1. Replace the root DESIGN.md with docs/kai/DESIGN.md.
2. Record these owner decisions in docs/north-star.md, dated today, the way earlier ones are recorded. Keep the old text as history.
   - The product is "every story has a number": injuries, betting lines, weather and role changes priced in points, then turned into moves. The scoring engine is how it works, not the pitch.
   - Kickers and defenses get stats, projections and scoring. This reverses that row in section 9.
   - Until the win model passes its .225 bar, a trade is valued by the points a week it adds to each team's best lineup. It is still never a per-player number.
   - Rookies get a report built on draft pick and open work. No college-stats model.
   - Reports are our one-line note plus a link. We never store or show anyone else's text.
3. Replace the roadmap rows after Phase 7 with the order in plan.md. Keep row 11.5.
4. Commit docs/kai.

Don't touch code. Run /review-pass, open the PR and stop.
```

## 1. Save it before it's gone

```
Read docs/kai/plan.md: "What I found in your code", "Database" and "Pulls".

Every pull overwrites yesterday, so we lose the week's history. InjuryReportIngestor also reads only report_primary_injury, which is blank until the final report. On December 23, 2026 all 126 week 16 rows were blank there and all 126 had practice_primary_injury. Confirm both against the live file before changing anything.

Backend only, one PR:
1. Migration V12: injury_day, line_day and player_day, as in plan.md, plus a practice_injury column on injury_report. Pull the real values and size every column from them.
2. Fill practice_injury.
3. After each pull, copy that day's injuries into injury_day and lines into line_day. Same day updates the row. A new day adds one. Nothing is ever deleted.
4. Add a Sleeper ingestor for player_day: depth chart order, injury status, body part, practice participation, rostered percent and adds. One /v1/players/nfl call a day, no more. If Sleeper is down, everything else still runs.
5. That makes three new kinds of source, so extract the Ingestor interface section 8 of the north star asks for.
6. Keep the 6:00 AM Eastern pull. Add 8:00 PM Monday to Saturday for injuries, lines and Sleeper. On Sunday run Sleeper at 11:45 AM instead.
7. Log each file's Last-Modified time, so in a week we know when nflverse really updates injuries. Add a line to docs/development.md saying to check it.

Tests must prove: two pulls in one day leave one row, two days leave two, a Sleeper 500 fails nothing else, the freshness check covers the new sources.

Run /review-pass, open the PR and stop.
```

Merge it, then deploy the same day. Nothing is saved until you do.

## Deploy (after every PR that touches `backend/`)

Run it on the Mac if that's where your server key and `~/fantasykai-backups` are.

```
Put main on the live server by following section 7 of deploy/README.md. I'm here the whole time.

1. Tell me what's running now (GET /api/v1/version), what main adds to it, and which migrations will run.
2. Do every step in order, including the rollback proof and the restored backup. If one fails, stop.
3. Before any command that changes the server, show it to me and wait for my OK.
4. Run one ingest, then count the rows in every new table in production. "The pull ran" isn't proof.
5. Run deploy/acceptance.sh and paste what it prints.
```

After prompt 1, ask this the next morning: "Does injury_day in production have two days in it?"

## 2. Forecasts

```
Read docs/kai/plan.md: "Database", "Pulls" and "Sources and cost".

Backend only, one PR:
1. Migration V13: venues, seeded from docs/kai/data/venues.csv, and game_forecast.
2. Read weather.gov: /points/{lat},{lon}, then the forecastHourly URL it returns. Save that URL on the venue. Send a User-Agent with the site and a contact address.
3. Only outdoor games in the United States in the next seven days. From kickoff to three hours after: lowest temperature, highest wind, highest rain chance, and the short text at kickoff.
4. Each issued forecast is a new row. Never change an old one.
5. Pull at 6 AM, noon and 6 PM Eastern, and 10 AM on Sunday.
6. No forecast is normal: domes, games abroad, weather.gov down. It can't block or slow anything else.

Test with recorded responses, including a 500, a dome and a game in London.
Run /review-pass, open the PR and stop.
```

Merge it and run Deploy again.

## 3. Spring Boot 4

```
Do row 11.5 in docs/north-star.md, Spring Boot 3.5 to 4, following its brief. No features in this PR. If something it needs isn't ready, stop and tell me instead of working around it.

Run every gate in CONTRIBUTING.md and paste what they print. Then /review-pass, open the PR and stop.
```

## 4. The new look

```
Read DESIGN.md. Then look at the pictures in docs/kai/design/. The exact CSS for every page is in docs/kai/design/source/.

Frontend only, one PR. No new pages yet:
1. Put the tokens from DESIGN.md in globals.css. Self-host Mona Sans (variable, with the width axis) and docs/kai/assets/kai-zero.woff2. No outside requests: csp.ts stays as strict as it is.
2. Build the shared pieces with tests: Beam, PracticeLamp, OddsFork, WeekLamps, Segmented, DetailPanel, the top nav and the phone tab bar.
3. The nav links only to pages that exist today. Add each new page when it ships.
4. Restyle the current pages with the tokens and pieces so nothing looks half done. Keep every feature, every URL parameter and the player overlay.

Check: text contrast 4.5 to 1, everything works from the keyboard, no sideways scroll at 390px, reduced motion respected.
Show me each page at 1440 and 390 wide. Then stop and wait for my OK.
```

## 5. Injury odds

```
Read docs/kai/findings.md: "Injuries" and "Next man up".

Backend only, one PR:
1. Add an injuries mode to scripts/backtest.sh with the same validate and test split we use for projections. Fit on 2015 to 2024, choose on 2025, test once on 2026.
2. Before running test, commit the bar: each practice group within 5 points of what happened, and a Brier score at least 40% lower than always guessing the average. My run got .108 against .204.
3. Freeze the rates as versioned JSON in resources, by body part and last practice, with the shrinkage formula in findings.md.
4. A posted game status wins: Out is 0, Doubtful uses its own rate, Questionable uses the questionable table.
5. Next man up is the healthy player behind him on the depth chart. Refit the table in findings.md. Store the result as a multiplier on his stat line, never points, so any league's scoring works.
6. Migration V14: player_week_call. It locks at kickoff with the same trigger pattern as player_week_projection.
7. GET /api/v1/injuries?season=&week= returns, for each player: odds now, odds after each kind of practice, how many cases that rests on, practice by day from injury_day, what he scores if he plays, the next man with both numbers, and the official report link.

If the test misses the bar, publish the result in docs/perf and stop. Don't tune until it passes.
Run /review-pass, open the PR and stop.
```

## 6. Injuries page

```
Build the Injuries page to match docs/kai/design/Injuries-1440.webp and Injuries-390.webp. Source: docs/kai/design/source/Injuries.html and Phone-Injuries.html.

Data comes from GET /api/v1/injuries. Keep the selected player and the filter in the URL.
Cover these states: no practice yet, no next man, nobody hurt on my matchup, the call failed, still loading.
Reports are our own one-line note and a link. Nothing else for now.

Show me 1440 and 390. Then stop and wait for my OK.
```

## 7. Lines, weather and roles in every projection

```
Read docs/kai/findings.md: "Lines and weather". Read docs/kai/plan.md: "How a number is built".

Backend only, one PR:
1. Migration V16: player_week_signal. One row per player, week and signal: line, weather, back, teammate. Store one multiplier on his stat line and the inputs behind it. Never points.
2. Points for a signal are the score after it minus the score before it, always in that order. Test that the parts add up to the total under all three presets and one custom ruleset with bonuses.
3. Refit the effects on 2015 to 2024, choose on 2025, test once on 2026. Commit this bar first: no position gets worse, and players a signal touches improve by at least 2%. My run got 2.8%.
4. Drop any signal worth less than a tenth of a point.
5. Return the parts from /projections and /players/{id}/projection.
6. Use the depth chart so a healthy backup quarterback isn't ranked.
7. A missing line or forecast skips that signal and says so. It never fails the request.

Run /review-pass, open the PR and stop.
```

## 8. Games, Rankings and Player pages

```
Three pages, three PRs. Stop after each and wait for my OK.

1. Games. Add GET /api/v1/games?season=&week=, with what each team should score, the line, the latest forecast and the players who change most. Match docs/kai/design/Games-1440.webp and Games-390.webp. The map: docs/kai/assets/map/us.webp with one st-<stadium_id>-<level>.webp on top per game, positioned from layers.json, blend mode plus-lighter. Level by game total: under 39 is 1, under 42 is 2, under 45.5 is 3, under 49 is 4, else 5. Weather is only loud at 60% rain or 15 mph wind.
2. Rankings. Match Rankings-1440.webp and Rankings-390.webp. Keep scoring profiles, search, filters and every URL parameter we have.
3. Player. Match Player-1440.webp and Player-390.webp. It opens as the overlay from any list and as its own page from a link, like today.

Show me 1440 and 390 each time.
```

## 9. Kickers and defenses

**The backtest missed its bar on December 25, 2026, and the owner decided that day to build it anyway with a smaller claim** (`docs/perf/streamers.md`). For the page: the lead our defense picks had over drafted ones from 2018 to 2025 may only appear next to the 2026 miss (owner, later that day). Nothing may say our kicker picks beat drafted ones, so the design's week-by-week chart of our kicker against drafted kickers, and its "9.9 against 9.4", don't ship. It may say our defense order predicted scores better than recent points, in 2018 to 2025 and in 2026. Kickers are close to a coin flip. **The Backend half is done (PR #138)**, with stats back to 2020 and not 2015. The page is what is left.

```
Read docs/kai/findings.md: "Defenses" and "Kickers".

Two PRs.

Backend:
1. Migration V17: the kicker and defense stats and projection tables in plan.md. Backfill 2015 to 2026 from nflverse. Leave player_game_stats alone.
2. Read each league's Sleeper settings for kickers and defenses. Use Sleeper's defaults otherwise.
3. Project raw stats: sacks, picks, fumbles, touchdowns and points allowed for defenses, kicks by distance for kickers. Score them on read. Take points allowed as a spread around what the opponent should score, so any tier table works.
4. Backtest season by season from 2018. Commit this bar first: the best undrafted defense each week averages at least 8.5 from 2018 to 2025, and at least 1 point more than drafted ones in 2026.
5. Give both a real slot in LineupOptimizer.
6. GET /api/v1/streamers?season=&week=&leagueId=.

Page: match docs/kai/design/Streamers-1440.webp and Streamers-390.webp.

Run /review-pass on each, show me the page at 1440 and 390, then stop.
```

## 10. Rookies (before April 29)

```
Read docs/kai/findings.md: "Rookies".

Two PRs.

Backend:
1. Migration V20: player_draft from nflverse's draft picks, and report_link.
2. Compute open work on read: the share of last season's carries and targets that belonged to players no longer on the team.
3. Recompute the starter odds by draft slot and the week-by-week curve. Freeze them as versioned JSON.
4. GET /api/v1/rookies?season= returns this year's class week by week, the odds table, open work by team, and next year's class.
5. Next year's class comes from CollegeFootballData with a free key. Juniors and seniors only, listed by production. Label it as a list, not a ranking.

Page: match docs/kai/design/Rookies-1440.webp and Rookies-390.webp.

Run /review-pass on each, show me the page at 1440 and 390, then stop.
```

## 11. Moves, waivers and This week

```
Read docs/kai/plan.md: "Backend". Read docs/kai/findings.md: "Waivers".

Three PRs. Stop after each.

1. Engine and endpoints. For my league: my best lineup today, then the free player, defense or kicker that adds the most, then the next one with the first already added. Stop when a move adds less than 1 point. Each move carries who he replaces, both numbers and the reasons. Weight a backup by the chance the starter sits. Add GET /leagues/{id}/moves and /leagues/{id}/waivers. For everyone else, rank by work, refit from findings.md.
2. This week page: match Week-1440.webp and Week-390.webp. "Done" only updates this page. We can't make moves on Sleeper for them, so never suggest that we did.
3. Waivers page: match Waivers-1440.webp and Waivers-390.webp.

Test a league with superflex, one with no kicker, a full bye week and an empty free agent list.
Show me 1440 and 390 for each page.
```

## 12. Trades

```
Read docs/kai/plan.md: "Your calls".

Two PRs.

1. POST /api/v1/leagues/{id}/trades/evaluate with the other team and both lists of players. For each remaining week, solve both teams' best lineups before and after, byes and injuries included. Return the change per week and the average, for both teams, plus up to four trades that help both. Reuse LineupOptimizer and RestOfSeason. Measure it on the server's hardware and cap the search.
2. Trades page: match docs/kai/design/Trades-1440.webp and Trades-390.webp. Keep the trade in the URL so it can be shared.

Never show a value next to a single player. After the league's trade deadline, say so and keep the page readable.
Run /review-pass on each, show me 1440 and 390, then stop.
```

## 13. Track record, then the landing page

```
Two PRs. Stop after each.

1. Track record. GET /api/v1/record?season= grades every locked call against what happened: odds to play, next man up, defense and kicker picks, projections. Nothing is typed in by hand. Include what didn't work. Match docs/kai/design/Record-1440.webp and Record-390.webp.
2. Landing, sign-up and the shared-link picture. Match Landing, SignUp and LinkPreview. Captured data like today's hero, not live calls. Include a section only if its feature is live. Every number must come from the track record or findings.md.

Show me 1440 and 390.
```

## 14. Preseason dry run

```
Act as if it's the Wednesday before week 1. Using week 16 of 2026 from our own tables, replay the week pull by pull: Tuesday, Wednesday, Thursday night, Sunday 11:45 AM, Monday night.

Report, with evidence:
1. Every number that changed and why.
2. Anything late, missing or wrong on a page at each step.
3. Response times on the production server while a pull is running.
4. What happens when Sleeper, nflverse and weather.gov each go down.

Fix nothing yet. Give me a ranked list and stop.
```
