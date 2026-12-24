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
  that week's report. When two share an order, it is the one with more usual points.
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
  97% of the time. His practice alone would say 73% after a limited one. The rule was first tried for everybody
  with no status, and was worse on 2025 (.0596 against .0588 without it): a player who did not practice and
  has no status is either resting or on his way to injured reserve.
- **Questionable is by last practice only.** Splitting it by body part as well changed nothing (.0552 both).
- **A Questionable player who plays scores 14% less than usual**, measured against healthy players with the
  same usual points, who also drift down a little.
- **The next man's fit is used for every position.** On receivers alone 2025 was a hair the other way (an
  error of 4.53 against 4.49 on 82 cases); all four positions together it was 6.62 against 7.37.

**2025 itself would have missed line 1.** Players limited in their last practice played 62% of the time that
year, against 75% over the ten before. They were mostly stars practicing for weeks before a return (Burrow,
Daniels, Godwin, Purdy), 36 of them ruled Out after a limited practice where 10 a year is normal. Nothing was
changed for it.

## Result on 2026

Not read yet.
