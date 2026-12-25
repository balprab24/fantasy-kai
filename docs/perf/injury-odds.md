# Injury odds: how often a hurt player plays

Roadmap P5. The rates behind `GET /api/v1/injuries`, counted by `scripts/backtest.sh` and served by
`com.fantasykai.injuries.InjuryOdds`, the same class the backtest asks.

## The bar, committed before 2026 was read

On every finished 2026 week, both sets of odds the site shows have to clear both lines:

1. **Each practice group (full, limited, none) is within 5 points of what happened.**
2. **The Brier score is at least 40% lower than always guessing the average.** "The average" is the best
   single number for those same 2026 cases, which nobody could have known beforehand, so it is the hardest
   version of that comparison.

The two sets are the odds **before a game status** (last practice and body part), and the odds **with the
game status** once the team posts one. The first is the one the owner's own run measured: .108 against .204.

If either set misses either line, the result is published here and nothing ships. The rates are not touched
to make it pass.

## Method

- **A case** is a quarterback, back, receiver or tight end on a regular-season week's injury report, whose
  team had a game, and whose usual points were 7 or more. Usual points are Half PPR, weighted with a half-life
  of four games, from at least three games.
- **He played** if he has a stat line or an offensive snap.
- **The split** is the one projections use: counted on 2015 to 2024, every choice made on 2025, counted again
  on 2015 to 2025 with those choices, then 2026 read once. `backtest.sh` refuses the test until
  `injury-odds-v1.json` is committed.
- **Body parts** are pulled toward the all-injury rate: `(played + 40 x all-injury rate) / (cases + 40)`.
- **The next man** is the lowest order below the hurt player at his position on the depth chart, healthy by
  that week's report. Receivers go three to a string, so behind any starter is the second string. When two
  share an order, it is the one with more usual points. The site does the same with Sleeper's chart, except
  that Sleeper moves a man down once he is ruled out. He is put back above the first man without more usual
  points (at quarterback, on top). That step was written from the real week 16 charts and has not been
  backtested.
- Data is nflverse's: reports, stats, snap counts, weekly rosters and depth charts. No database.

```bash
./scripts/backtest.sh injuries-validate   # writes injury-odds-v1.json
./scripts/backtest.sh injuries-test       # only once that file is committed
```

## What was chosen on 2025

The full report is [`injury-odds/validate-2025.md`](injury-odds/validate-2025.md).

- **Rest days are kept apart.** A veteran's day off is on the report but is not an injury. Counted as one, it
  pulled every injury's no-practice rate up (a concussion read 6% where 3% is closer) and its own rate down
  (84% where 171 of 174 played). This is the one place the rates differ from the table in
  `docs/kai/findings.md`.
- **Cleared is its own rate.** Once a team posts its game statuses, a player who practiced and has none played
  97% of the time. His practice alone would say 73% after a limited one. It is not used for a player
  who did not practice: with no status he is either resting or on his way to injured reserve.
- **Questionable is by last practice only.** Splitting it by body part as well changed nothing (.0552 both).
- **A Questionable player who plays scores 14% less than usual**, measured against healthy players with the
  same usual points, who also drift down a little.
- **The next man's fit is used for every position.** On receivers alone 2025 was a hair the other way (an
  error of 4.53 against 4.49 on 82 cases); all four positions together it was 6.62 against 7.37.

**2025 itself would have missed line 1.** Players limited in their last practice played 62% of the time that
year, against 75% said. Nothing was changed for it.

## Result on 2026: passed

Read once on December 24, 2026, with the rates frozen in `8b6c2e5`: weeks 1 to 15, 700 cases. The full report
is [`injury-odds/test-2026.md`](injury-odds/test-2026.md).

| Last practice | Cases | Played | Before a status, said | With the status, said |
|---|---:|---:|---:|---:|
| Full | 376 | 94.7% | 96.5% | 95.9% |
| Limited | 166 | 73.5% | 73.5% | 75.3% |
| None | 158 | 17.1% | 20.2% | 16.6% |
| **Brier score** (.2010 for the average) | | | **.0943, 53% lower** | **.0675, 66% lower** |

Read beside it, and not part of the bar:

- 97 players listed Questionable played. Their usual was 11.1, we said 9.5, and they scored 9.8.
- **The next man is a rougher number than the odds.** We said backs would go from 5.0 to 8.3 and they went to
  9.3 (44 cases). Quarterbacks: 7.8 to 12.4, and it was 10.9 (24). Receivers: 3.5 to 4.9, and it was 3.8 (48).
  Tight ends: 3.3 to 5.1, and it was 3.6 (15). For receivers and tight ends his usual points were the closer
  guess in 2026, as they were for receivers in 2025. Keep grading it, and refit it as `injury-odds-v2`.

## Decided after seeing 2026: no number behind a receiver or a tight end

Decided by the owner on December 24, 2026, **after** the result above was read, so it is not part of what was
tested. The rates, the fit and both reports are unchanged. The site still names the next man at every position
and gives his usual points. It gives a number for what he scores if the starter sits only at quarterback and
running back.

Why: at these two positions the fit did worse than leaving his usual points alone.

| Average error (RMSE) | 2025: fit, his usual | 2026: fit, his usual |
|---|---:|---:|
| QB | **8.28**, 9.63 | **8.69**, 9.39 |
| RB | **9.21**, 10.51 | **6.03**, 7.60 |
| TE | **3.96**, 4.04 | 3.93, **3.76** |
| WR | 4.53, **4.49** | 4.09, **3.94** |

The gaps are small and so are the counts (15 tight ends a year, 82 and 48 receivers). This says the number was
not worth showing, not that a receiver's absence helps nobody. Because the choice was made on 2026, 2026 cannot
also prove it right: `injury-odds-v2` has to choose this on seasons it is not then graded on.

## One number behind two hurt men

The number for a backup leans on the usual points of the man ahead of him. With two hurt men ahead of him he
had two numbers: on December 24, 2026 Tanner McKee was worth 11.8 behind Jalen Hurts and 10.0 behind Joe
Milton. He now has one, on every row that names him. `InjuryCallJob` picks whose:

1. **A man whose practice is on this week's injury report comes first.** The fit was made and tested on nobody
   else (see "A case" above). Milton was on the report. Hurts was on injured reserve and on no report, so 11.8
   was never tested. Next comes a man hurt too lately to be on it, because he will be.
2. **Two on the report:** the one with more usual points.
3. **Nobody but men on reserve and on no report:** no number at all. See the next section.

Compared on 2015 to 2025, the seasons the fit was made on, so this shows which man to use and not how good the
number is. 2026 was not read for it. It was a one-off through the backtest's own loader; the code is in PR #134.
The error is RMSE, in Half PPR points:

| Backups who played behind | Weeks | The one used | The other | His usual points |
|---|---:|---:|---:|---:|
| QB: one on the report, one on reserve | 25 | **6.79** | 7.19 | 7.66 |
| RB: one on the report, one on reserve | 85 | 7.36 | **7.34** | 7.90 |
| RB: two on the report (QB: none) | 8 | **3.85** | 4.05 | 4.89 |

Rule 1 rests on how the test was built, and the quarterbacks agree with it. Rule 2 rests on 8 weeks.

## Not tested: a starter who is only on injured reserve

**No test here covers a backup whose starter is on injured reserve with no practice on that week's report.** A
case in this file is a man on the report. So `GET /api/v1/injuries` names that backup and gives his usual points,
with no number for what he scores in the starter's place, at quarterback and running back alike. Decided by the
owner on December 24, 2026. The rates and the fit are unchanged.

What the one-off above showed for these weeks, 2015 to 2025. The fit was not made on them, but it was made on the
same seasons, so this is a reason to test it and not a test. Behind two such starters it uses the one with more
usual points:

| Backups who played behind a starter only on reserve | Weeks | The fit said | He scored | Error of the fit | Error of his usual |
|---|---:|---:|---:|---:|---:|
| QB | 325 | 14.30 | 13.42 | **7.32** | 7.60 |
| QB, starter's first week out | 28 | 12.22 | 10.65 | **6.90** | 7.28 |
| QB, weeks 2 to 4 | 110 | 13.86 | 13.91 | **7.12** | 7.93 |
| QB, week 5 on | 187 | 14.88 | 13.55 | 7.50 | **7.45** |
| RB | 503 | 9.60 | 7.22 | 6.58 | **6.19** |
| RB, starter's first week out | 46 | 7.81 | 9.57 | **7.69** | 9.19 |
| RB, weeks 2 to 4 | 180 | 9.36 | 7.07 | 6.22 | **5.82** |
| RB, week 5 on | 277 | 10.06 | 6.94 | 6.61 | **5.79** |

The likely reason: once a backup has had the job a while, his usual points already have it in them, and the fit adds
it again.

**To do in `injury-odds-v2`:** test this case as its own group, at both positions, by how many weeks the starter has
been out. Choose on seasons it is not then graded on. Until it passes, no number.

## What this does not say

- **Wednesday's practice is read as if it were the last.** The files hold only each week's final report, so the
  rates are for the last practice of the week. How a Wednesday "limited" differs can be measured once
  `injury_day` has a season in it.
- **Nobody under 7 usual points was counted**, so none of them has odds. One who is on half of Sleeper's teams or
  more is still listed, with the reason there are none.
- **2026 had been looked at before**, by the owner's own run on December 22 and 23, which is where the bar's
  .108 comes from. These rates were chosen without it.
