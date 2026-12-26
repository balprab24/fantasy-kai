# Week signals, second version: his role, and the line's raises and cuts apart

Asked for by the owner on December 25, 2026. It changes two things in [`week-signals.md`](week-signals.md), which defines
every word used here, and tries four more. Measured by `scripts/backtest.sh signals-v2-choose` and `signals-v2-test`.

**It passed, and the site uses it.** The average miss on 2026 is 1.32% smaller than with the signals before it, and no
position is worse. Read [what that is worth](#what-that-is-worth) before saying more than that.

## The bar, committed before 2026 was read

On every finished 2026 week, over the same players' games `week-signals-v1` was graded on, against `week-signals-v1` itself:

1. **The average miss is at least 1% smaller** over everyone.
2. **No position gets worse.** For quarterbacks, backs, receivers and tight ends, the average miss is no bigger than with
   the current signals.

2026 is read once. If a line misses, the result is published here, nothing is tuned to make it pass, and the site keeps
`week-signals-v1`.

## The rule for what goes in, on 2015 to 2025

**A piece stays only if it lowers the average miss on seasons it was not fitted on, in most seasons.** Exactly:

1. Each season from 2018 to 2025 is graded with effects fitted on 2015 up to the season before it. The current signals are
   fitted the same way, so neither side has seen the season.
2. A piece passes if the average miss over all eight seasons is smaller with it than without it, and smaller in at least 5
   of the 8.
3. An effect that is the wrong way round, or that moves the players it touches by less than a tenth of a point on average,
   is dropped at that position, as before.
4. What is left is fitted once more on 2015 to 2025 and frozen as `week-signals-v2`.

**The line.** What his team should score, above or below what it was due to in his recent games, had one effect. Now a raise
and a cut have one each, and each has to pass at each position, against the same signals without it. By position, because
the owner's own count had already found backs worse with raises.

**His role.** One signal, applied after the other four. It is made from his games before that week, weighted as his usual
points are (half-life four games). Five inputs are tried, and one that the others don't need goes:

| Input | What it is |
|---|---|
| Snap share | His share of the offense's plays, less what is typical for his usual points at his position |
| Its change | His snap share in his last two games, less the same in the games before them |
| Target share | His share of the team's targets, less what is typical for his usual points |
| Air yards share | His share of the team's air yards, the same way |
| Expected points | What his chances were worth in Half PPR, by ffopportunity, against what he scored |

More of any of them can only help him, or it is dropped. "Typical" is a straight line on usual points, fitted with the
effects. A player with under one usual point gets no role signal, because there is nothing to multiply. Nor does the next
man up while the starter is out: his number is already about this week's job and not his old one.

**Four more, each added alone to what passed.** These were defined here before any of them was measured, and none gets a
second definition. If more than one passes, they also have to pass together.

| Tried | What it is |
|---|---|
| His own EPA | Expected points added on each play of his (passes, sacks, carries, targets), less what is typical for his usual points |
| Opponent EPA | What this week's opponent allows on a pass play, for quarterbacks, receivers and tight ends, or on a carry, for backs |
| Opponent points allowed | Read both ways: the points scored on them a game, and the Half PPR points they allow to his position a game |
| First-read share | His share of the throws where the quarterback went to his first read, less what is typical for his usual points. Not for quarterbacks |

The opponent's numbers are its last 34 games, half-life 16, less the average team's at the time. That is how
`streamers-v2` weighs a team's games, so it was not chosen here. A better EPA, a softer opponent or a bigger share can only
help him, or it is dropped.

**With this many tries, luck will pass some.** So each of the four is also dealt to the wrong players 200 times, within a
position and season, and the report says how often that nonsense passes. It decides nothing.

**What was known when this was written.** The split of the line and the five role inputs had been explored on 2015 to
2025, and that is where their definitions come from. None of the four had been measured. No 2026 file had been opened for
any of it.

## Where the data comes from, and its licenses

- **Snaps, targets, air yards, EPA and scores** are nflverse's, CC BY 4.0, like the rest of the site.
- **Expected points** are [ffopportunity](https://github.com/ffverse/ffopportunity)'s, by ffverse. Its code is GPL v3, and
  we use none of it. Its models and data are
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): free to use, with a credit, and anything we share that is
  made from the data has to carry the same license. This repository is MIT, so what is in it from ffopportunity is kept
  apart and says so ([README](../../README.md#data-sources-and-attribution)): three rows for a test, and the effects and
  reports made with it.
- **First reads** are charted by FTN Data and published by nflverse, also CC BY-SA 4.0, credited to "FTN Data via
  nflverse". **They start in 2022**, so that one test is fitted from 2022 and graded on 2023 to 2025 only, and has to be
  better in 2 of the 3.
- **ffopportunity's model was trained on 2006 to 2020**, so it had seen those plays when it priced them. The report shows
  the seasons after that on their own.

## Settled after the rule was committed, before 2026 was read

- **An input outside what the effects were fitted on counts as the nearest one that was**, so nobody is moved further than
  the games behind the effect could show.
- **A game he only played on special teams is 0% of the snaps**, not a game without a count.
- **Everything that is in was taken out once more at the end**, one piece at a time, and had to pass again. All of it did.
- **His EPA is a signal of its own, after his role.** Like the role, it needs one usual point and skips the next man up.
- The test's code was run on 2025 first, only to see that it works. The effects were fitted on that season, so its numbers
  say nothing.

## What was chosen, on 2015 to 2025

Every table is in [`week-signals/v2-choose-2025.md`](week-signals/v2-choose-2025.md). Over 23,453 players' games from 2018 to
2025 the average miss goes from 5.4485 points to 5.3344, **2.09% smaller**, and it is smaller in all eight seasons:
quarterbacks 0.66%, backs 2.30%, receivers 2.22%, tight ends 3.45%.

| | Miss smaller by | Seasons smaller | |
|---|---:|---:|---|
| Line, cuts: QB, RB, WR, TE | 0.94%, 1.83%, 0.75%, 1.90% | 8 of 8 each | in |
| Line, raises: QB | 0.26% | 6 of 8 | in |
| Line, raises: RB, WR, TE | -1.31%, -0.36%, -0.54% | 0 of 8 each | **out** |
| Snap share | 0.14% | 5 of 8 | in, but dropped for quarterbacks |
| Its change | 0.15% | 6 of 8 | in, but dropped for quarterbacks |
| Expected points | 0.53% | 8 of 8 | in |
| Target share | -0.06% | 3 of 8 | **out**: it helps alone, and the others don't need it |
| Air yards share | -0.01% | 2 of 8 | **out**, the same way |
| His own EPA | 0.06% | 7 of 8 | in |
| Opponent EPA | -0.07% | 2 of 8 | **out** |
| Points the opponent allows | -0.12% | 0 of 8 | **out** |
| Points the opponent allows his position | -0.02% | 4 of 8 | **out** |
| First-read share, 2023 to 2025 | -0.04% | 0 of 3 | **out** |

**His own EPA is in because the rule says so, and it is tiny**: about 0.003 points a game. Of 200 copies dealt to the wrong
players, 3.5% passed the rule and none did as well as the real one.

## 2026, read once: it passed

"Before" is `week-signals-v1`. The whole report is in
[`week-signals/v2-test-2026.md`](week-signals/v2-test-2026.md).

| | Players' games | Average miss before | Now | Smaller by | RMSE smaller by |
|---|---:|---:|---:|---:|---:|
| QB | 429 | 6.3768 | 6.3502 | 0.42% | 0.58% |
| RB | 687 | 5.5597 | 5.5237 | 0.65% | 0.20% |
| WR | 935 | 5.1974 | 5.0986 | 1.90% | 0.88% |
| TE | 411 | 4.4587 | 4.3445 | 2.56% | 0.77% |
| **Everyone** | 2,462 | 5.3807 | 5.3094 | 1.32% | 0.59% |

### What that is worth

- **It is 0.07 of a point a game.** The bar was 1%, and with luck this could have missed it: smaller in 12 of 15 weeks,
  and with the weeks drawn again 4,000 times the middle 95% runs from 0.72% to 1.92%.
- **More than half of it is the line.** Raises and cuts apart give 0.71%, his role takes that to 1.26%, and his own EPA to
  1.32%.
- **On the average miss, the gain is in the cuts.** Players his role takes points from: 2.72% smaller. Players it adds
  points to: 0.07%. By squared error, which counts big misses most, it is the other way round: 0.26% and 1.07%.
- **The numbers now run low.** On average they are 0.38 points under what he scored. Before, 0.01. A few huge games pull an
  average up, and the best guess at one game sits below it. So the number is closer to what usually happens, and nine of
  them added up come out about 3.4 points short.
- **It isn't chance that it is his.** His role and EPA dealt to other players at his position, 200 times: 0.04% smaller, not
  1.32%.
- **Quarterbacks and backs gain little** (0.42% and 0.65%). Receivers and tight ends carry it.

## What the site does with it

- **Two more reasons, after the four there were:** `ROLE` and `EPA`. Each carries what it was made from. What each is worth
  is the score after it less the score before it, so the parts still add up under any rules, and one worth under a tenth
  of a point is left out, as before.
- **A quarterback's role is only what his chances were worth.** His snaps count for nothing, so they aren't sent.
- **The effects reach down to one usual point**, where nothing was fitted. In 2026 the 1,779 games from 1 to 5 usual points
  had a 3.80% smaller miss.
- **Every game he has played has to be stored first.** If one has no snaps, no plays or no expected stats, the signal is
  skipped and says `GAMES_UNKNOWN`. ffopportunity made its files again at 7:38 AM Eastern on December 25, 2026, after our
  6:00 AM pull, so the 8:00 PM one reads them too. On a Tuesday, the two teams that played on Monday night have no role
  until then.
- **The app stores games from 2020 on.** The test went back to 2014. That matters only for somebody who has hardly played
  since.

**The job against the test.** On December 25, 2026 the app's own loaders read the test's files into a throwaway database, and
its projection and signal jobs ran as of 36 hours before weeks 2, 5, 12 and 17 of 2025. For the 1,361 players' games the test
counts in those weeks, both kept the same 1,884 signals (483 line, 27 first game back, 935 role, 439 EPA). With both starting
in 2020 no multiplier was more than 0.000000000000001 apart. With the test starting in 2014, the furthest was 0.03. Weather
and teammates weren't in it: they were compared [when they were built](week-signals.md#the-job-against-the-test).
