# Week signals, second version: his role, and the line's raises and cuts apart

Asked for by the owner on December 25, 2026. It changes two things in [`week-signals.md`](week-signals.md), which defines
every word used here, and tries four more. Measured by `scripts/backtest.sh signals-v2-choose` and `signals-v2-test`.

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
  made from the data has to carry the same license. So none of its rows are in this repository, which is MIT.
- **First reads** are charted by FTN Data and published by nflverse, also CC BY-SA 4.0, credited to "FTN Data via
  nflverse". **They start in 2022**, so that one test is fitted from 2022 and graded on 2023 to 2025 only, and has to be
  better in 2 of the 3.
- **ffopportunity's model was trained on 2006 to 2020**, so it had seen those plays when it priced them. The report shows
  the seasons after that on their own.
