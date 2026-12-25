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
