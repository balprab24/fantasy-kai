# Kickers and defenses: is the one nobody drafted worth picking up?

Roadmap P9. Measured by `scripts/backtest.sh streamers-*`.

## The bar, committed before any model was built

Each week, take the defense with the best projection among those nobody drafted.

1. **From 2018 to 2025 it averages at least 8.5 points a week.** Every season is projected from the seasons
   before it.
2. **In 2026 it averages at least 1 point a week more than the drafted defenses.**

Both have to hold. If either misses, the result is published here, nothing is tuned to make it pass, and no
page or endpoint is built on it. If the first misses, 2026 is not read, so a later version still has a season it
has never seen.

Kickers have no bar. The owner's own run lost to the drafted ones in 9 of 15 weeks of 2026
([`../kai/findings.md`](../kai/findings.md)), so they are measured the same way and reported.

## Method, fixed before the first run

- **Drafted** is the first 12 at the position by average draft position, from Fantasy Football Calculator's real
  12-team drafts in the days before each season. Its standard, half PPR and PPR drafts are put together, weighted
  by how often each was drafted, because one format alone lists as few as 5 defenses in some years. The drafted
  score is the average of those of the 12 with a game that week.
- **Points** are Sleeper's default scoring. Its table pays 1 point for 14 to 20 points allowed, as the league we
  captured does. Sleeper's own `pts_std` column pays 0 there, so the report shows the first line that way too.
- **Points allowed** follow Sleeper: the opponent's score, less 6 for each touchdown its defense scored and 2 for
  each safety. On weeks 1 to 8 of 2025 that matched Sleeper's number in 241 of 242 team games.
- **Weeks** are every regular-season week but the last, which fantasy leagues do not play: 1 to 16 through 2020,
  1 to 17 since. For 2026, every finished week.
- **Defense inputs** are findings.md's: the points the opponent should score, the spread, home, the sacks and
  interceptions the opponent gives up, how well it passes (adjusted net yards an attempt), and the defense's own
  sacks, interceptions and points. Recent form is a weighted average of a team's last 34 games.
- **What is projected** is a stat line, one ridge regression for each of sacks, interceptions, fumbles recovered,
  fumbles forced, points allowed and yards allowed. Defensive touchdowns are the league's rate per takeaway.
  Return touchdowns, safeties and blocked kicks are the league average.
- **Points allowed are a spread, not one number.** The past misses around the projection are kept, and a tier table
  is averaged over them. So any league's table works.
- **Kicker inputs** are his team's expected points, the total, indoors, wind, home, and his recent field goal tries
  and points. Tries are split by distance at the league's rates.
- **Two settings are chosen, on 2016 and 2017 only**: the half-life of recent form (4, 8 or 16 games) and the
  ridge penalty (.01, .1 or 1), by the smallest average miss in points.
- Lines are nflverse's closing lines and wind is what was measured. On the day a member looks, both can still move,
  so the live number will be a little worse than this one.

```bash
./scripts/backtest.sh streamers-choose     # 2016 and 2017 pick the two settings
./scripts/backtest.sh streamers-validate   # 2018 to 2025, and writes the model
./scripts/backtest.sh streamers-test       # 2026
```

Each stage refuses to run until the file the one before it wrote is committed. No database.

## Result: missed

Read once on December 25, 2026, weeks 1 to 15, with the model frozen in `d6ba8f3`.

| | Our undrafted pick | Drafted | Lead | The bar | |
|---|---:|---:|---:|---|---|
| 2018 to 2025, 133 weeks | **10.00** | 8.07 | +1.93 | at least 8.5 a week | met |
| 2026, 15 weeks | 6.33 | 7.81 | **−1.47** | a lead of at least 1.0 | **missed** |

Both lines had to hold, so roadmap P9 stops here. There is no `V17`, no kicker or defense in the lineup, no
`/api/v1/streamers`, and no page. The model stays in test code and is not in the application. Full reports:
[`choose-2017.md`](streamers/choose-2017.md), [`validate-2025.md`](streamers/validate-2025.md) and
[`test-2026.md`](streamers/test-2026.md). The 2026 scores and the lead were worked out a second time outside the
harness and agreed in all 15 weeks.

**Kickers:** ahead by 0.42 a week from 2018 to 2025 and behind by 0.33 in 2026, ahead in 65 of 133 weeks and then
5 of 15. A coin flip, as findings.md says.

## Reading it

- **The projections held up; the picks did not.** Across every defense and week, the correlation between what we
  said and what happened was .279 from 2018 to 2025 and .285 in 2026. But the bar grades one defense a week. We said
  those 15 would average 10.0 and they averaged 6.3.
- **Fifteen weeks is few.** The 95% range on 2026's lead is −3.55 to +0.92. That leaves out the +1.0 we needed,
  and it does not show that picking this way is worse than drafting.
- **What "drafted" means changes the answer, and that is not a way around the miss.** San Francisco counts as drafted
  in 2026 on 6 drafts, while Buffalo with 26, Tennessee with 22 and Baltimore with 16 do not. Counting the 12 taken
  most often instead turns −1.47 into +1.38. That reading was in the report before 2026 was read, but as a side
  note. The first 12 by draft position was the bar.
- **The opponent's expected points do nearly all the work.** Alone they get .270 through 2025 and .304 in 2026,
  better than the whole model. A defense's own recent points get .116 and .086.
- **findings.md said 9.3 against 7.1 for the same 15 weeks.** This is not that code or that list of drafted
  defenses, and which difference matters most has not been worked out.

Known and not fixed: two drafted kickers are spelled differently by the two sources (Michael Badgley in 2019 and
2024, Eddy Pineiro in 2026), so they counted as undrafted. It touches the kicker numbers only.

## If this is tried again

2026 has now been read, so it cannot grade a second version. That takes 2027's games, and a bar that says which
"drafted" it means.

What the application already stores was measured on the way, so a second version need not repeat it. On 2016 and
2025, the columns `player_game_stats` keeps, added up by team from the same file, match nflverse's own team totals for
sacks, interceptions, forced and recovered fumbles, blocked kicks, return touchdowns and every kicking total. What
is missing:

- touchdowns on recovered fumbles: 23 in 2016 and 20 in 2025, against 35 and 31 the table has;
- safeties credited to no player, in 11 team games in 2016 and 3 in 2025;
- yards allowed, which needs the yards lost on sacks;
- the distance of missed kicks, which Sleeper leagues can score one by one;
- everything before 2020.

Points allowed need no column: they come from the score, those touchdowns and the safeties. A stored league already
keeps its kicker and defense settings, in `leagues.unmodeled_scoring`.
