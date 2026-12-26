# What the data says

Tests run December 22 and 23, 2026, on nflverse data for 2014 to 2026. Points are half PPR. Refit everything in the repo's own backtest harness before you ship it. These numbers are the bar to beat, not values to copy.

"Usual points" means a weighted average of past games, half-life four games, at least three games.

## Injuries

8,889 cases, 2015 to 2025: a player whose usual points were 7 or more, on that week's injury report, whose team had a game.

| Last practice of the week | Cases | Played |
|---|---|---|
| Full | 4,226 | 95.2% |
| Limited | 2,443 | 72.5% |
| None | 2,220 | 21.5% |

Once the team posts a game status, use that first:

| Game status | Cases | Played |
|---|---|---|
| Out | 1,457 | 0% |
| Doubtful | 281 | 0.7% (2 players) |
| Questionable after a full practice | 357 | 87.7% |
| Questionable after a limited practice | 1,525 | 71.1% |
| Questionable after no practice | 341 | 48.4% |

By body part, each group pulled toward the all-injury rate: `(played + 40 x all-injury rate) / (cases + 40)`.

| Part | Full | Limited | None |
|---|---|---|---|
| Concussion | 91 | 54 | 6 |
| Hamstring | 95 | 68 | 8 |
| Shoulder | 97 | 69 | 10 |
| Hand | 96 | 70 | 10 |
| Ribs | 94 | 65 | 12 |
| Ankle | 97 | 76 | 13 |
| Knee | 95 | 71 | 13 |
| Foot | 96 | 77 | 14 |
| Quad | 96 | 71 | 15 |
| Neck | 94 | 58 | 17 |
| Illness | 91 | 78 | 44 |

**Check on 2026, which none of this had seen (710 cases):** said 95.0 / 71.3 / 14.9, got 93.7 / 72.8 / 17.5. Brier score .108, against .204 for always guessing the average.

If he plays while questionable he scores 1.5 fewer points (13% less). A questionable hamstring plays 61% of the time and costs 2.4. First game back after missing one: 1.2 fewer.

## Next man up

When a running back with 8 or more usual points sat out, the next back went from 7.9 to 11.7 points, and his carries plus targets rose 63%. In 2026: 6.8 to 11.5, on only 20 cases.

What the next man scores, fitted by position:

| Position | Start | x his usual points | x the starter's usual points |
|---|---|---|---|
| RB | 6.8 | .58 | -.03 |
| WR | 2.4 | .61 | .19 |
| TE | -.9 | .30 | .44 |
| QB | 9.1 | .14 | .12 |

A quarterback out costs his receivers: first receiver 1.5, second 1.0, tight end 1.0.

## Lines and weather

One regression per position on his usual points plus everything below, players with 5 or more usual points. In points:

| | QB | RB | WR | TE |
|---|---|---|---|---|
| Each extra point his team should score, against his recent games | +.10 | +.22 | +.10 | +.15 |
| Wind 10 to 14 mph | -.7 | -.2 | -.5 | 0 |
| Wind 15 mph or more | -1.2 | 0 | -.6 | -.8 |
| Under 25 degrees | -2.2 | +.2 | -.8 | -.5 |
| Rain | -1.6 | -.4 | -.9 | -.6 |
| Indoors | +.4 | +.2 | +.4 | -.2 |
| First game back | see note | -1.3 | -1.0 | -.9 |

Note: quarterbacks came out at -4.7 from very few cases. The design uses -1.2.

A team should score `total / 2 + spread / 2` from its own side. The weather effects are what's left after the betting line, so they don't count twice. Weather mattered in 13.5% of games.

What the site uses was refitted on 2015 to 2025 and tested on 2026: `docs/perf/week-signals.md`, and then `docs/perf/week-signals-v2.md`, which adds his role and his own EPA and raises only quarterbacks for a high line. Being indoors came out as nothing, and the quarterbacks' -4.7 was mostly backups who came on late.

All of it together moved the average miss from 5.42 to 5.36 (1.1%). On players a signal touched, 2.8%. **So never claim to be the most accurate.** The value is in the reasons and the moves.

## Defenses

Each week, take the best defense nobody drafted (outside the first 12 by draft position).

| | Our pick | Average drafted defense |
|---|---|---|
| 2018 to 2025, 119 weeks | 9.3 | 7.75 |
| 2026 weeks 1 to 15, unseen | 9.3 | 7.1 |

The gain in the first row is 1.5 points a week, give or take 1.1. Ahead in 9 of 15 weeks in 2026, tied in one.

How well each predicts next week's points: season average .10, the model .29. Nearly all of the model is how many points the opponent should score. Inputs: opponent's expected points, spread, home, sacks and interceptions the opponent gives up, opponent passing efficiency, and the defense's own sacks, interceptions and points.

**Refitted in the repo's harness on December 25, 2026, this did not hold:** 10.0 against 8.1 from 2018 to 2025, then 6.3 against 7.8 in 2026. See [`../perf/streamers.md`](../perf/streamers.md).

## Kickers

9.4 against 8.2 for drafted kickers from 2018 to 2025. In 2026: 9.9 against 9.4, and the drafted ones won 9 of 15 weeks. Show the list and call it a coin flip. Inputs: his team's expected points, total, indoors, wind, home, recent field goal tries and points.

## Rookies

- Drafted at the same spot, rookies and veterans score the same over a season (191 rookies, 2014 to 2025).
- Against their own season average, by weeks 1 to 3 / 4 to 6 / 7 to 9 / 10 to 12 / 13 to 17: -1.6 / -0.5 / +0.1 / +0.6 / +0.8. Veterans stay flat.
- Chance he finishes as a fantasy starter in his first season, by pick:

| | 1 to 15 | 16 to 32 | Round 2 | Round 3 | Later |
|---|---|---|---|---|---|
| RB, top 24 | 89% | 50% | 42% | 14% | 2% |
| WR, top 36 | 55% | 36% | 21% | 5% | 3% |
| TE, top 12 | 50% | 14% | 8% | 3% | 0% |
| QB, top 12 | 16% | 0% | 0% | 0% | 4% |

- College stats add almost nothing once you know the pick (share of points explained: receivers 28.1% to 28.6%, backs 42.4% to 43.8%). Tight ends moved more, 30.8% to 37.5%, on few players. Don't build that model.
- Open work does add something: backs 42.3% to 44.9%, receivers 26.2% to 30.1%. Open work is the share of last year's carries and targets that belonged to players who left the team. Backs in the top 105 picks scored 8.1 a game with more of it and 5.4 with less.

## Waivers

Players on fewer than half of teams, 2021 to 2025. Points a week over the next three weeks from the top three pickups: ranked by work 6.4, by last week's points 5.9, by how many teams have them 5.35. Inputs: last week's points, average points, targets plus carries (last week, average, and the change), snap share (same three).
