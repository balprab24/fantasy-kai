# Week signals: a limit on what his role can do, and the bar for 2027

Asked for by the owner on December 25, 2026, before the [second version](week-signals-v2.md) goes live. That one's role
signal takes points off the right players and then seemed to go too far, and the points it adds to a top player are wrong
([what it is worth](week-signals-v2.md#what-that-is-worth)). So this limits how far his role can move a player, up and
down. Every word used here is defined in [`week-signals.md`](week-signals.md) and `week-signals-v2.md`. Measured by
`scripts/backtest.sh signals-v2-limits`, which reads no 2026 file.

**No limit helped, so `week-signals-v2` stays as it is, and there is no third version.** [What happened](#what-happened) has
the numbers. The [bar for 2027](#the-bar-for-2027-written-december-25-2026) is for `week-signals-v2`, unless a later file
replaces it before that season starts.

## The rule, committed before any limit was measured

**A limit has to make better guesses and put more close players in the right order, on seasons its effects were not fitted
on. The average miss decides nothing.** Exactly:

1. Only the limit changes. The effects, the other signals and the tenth-of-a-point rule are `week-signals-v2`'s.
2. Each season from 2018 to 2025 is graded with effects fitted on 2015 up to the season before it, over the same players'
   games as before, against the same signals with no limit.
3. A limit is a pair: the most his role can take off and the most it can add, the same for everybody. Two kinds are tried,
   and every pair of each:

   | | The most it can take off, or add |
   |---|---|
   | A share of his number | 5, 10, 15, 20, 25 or 30%, or no limit |
   | Points of his usual number, in Half PPR | 1, 1.5, 2, 2.5, 3 or 4, or no limit |

4. Two things are measured. **RMSE**, which a few big misses move more than many small ones. And **close pairs**: of two
   players at a position in the same week who are within 2 points of each other by their usual points and the line alone,
   how often the one with the higher number scored more. Two who scored the same don't count, and two with the same number
   count as half.
5. A pair passes if both are better than with no limit over everybody, and neither is worse among players with 15 or more
   usual points. There, both players of a close pair have 15 or more.
6. Of the pairs that pass, the one with the smallest RMSE is picked.
7. **Then the picking itself is tested on seasons it did not see.** For each season from 2020 to 2025, steps 5 and 6 are run
   on the graded seasons before it only, and what they pick is graded on that season. If nothing passes, the pick is no
   limit. Over the six seasons together, both have to be better than with no limit, and neither worse among players with 15
   or more usual points.

If a pair is picked and the picking passes, it is frozen as `week-signals-v3`, with effects fitted on 2015 to 2025 as
`week-signals-v2`'s are. If not, nothing helped, and `week-signals-v2` stays.

**What was known when this was written.** The size of the role's changes from 2018 to 2025, which is where the numbers to try
come from: half of them are under 7%, one in ten is over 18%, and the biggest is 67%. And the tables in
[`week-signals/v2-worth-2018-2025.md`](week-signals/v2-worth-2018-2025.md), which are why this was asked for. No limit had
been measured, and no 2026 file was opened.

## What happened

Everything is in [`week-signals/v2-limits-2018-2025.md`](week-signals/v2-limits-2018-2025.md).

| | RMSE | Close pairs in order | Average miss |
|---|---:|---:|---:|
| 2018 to 2025, no limit | 6.8697 | 56.76% | 5.3344 |
| The best of the 96: at most 4 points off and 1.5 added | 6.8673 | 56.77% | 5.3292 |
| 2020 to 2025, no limit | 6.8060 | 56.60% | 5.2936 |
| Each season with what the ones before it picked | 6.8058 | 56.59% | 5.2927 |

- **The best one is hardly better, and it was picked with hindsight.** 8 of the 96 pass step 5, and that one has the smallest
  RMSE: 0.035% smaller. With the weeks drawn again 4,000 times, the middle 95% runs from 0.015% bigger to 0.086% smaller.
- **Picked on earlier seasons, a limit is worth nothing on the next.** The RMSE is level, and of 145,358 close pairs 82,252
  are in the right order against 82,267 with no limit. That is step 7, and it does not pass.
- **Among players with 15 or more usual points it is level too:** in step 7, an RMSE of 8.2174 against 8.2182, and 53.57% of
  close pairs against 53.56%.
- **Nothing says to limit the cuts.** Of the 8 that pass, 6 limit only the raises and none limits only the cuts. Every pick in
  step 7 left the cuts alone, so no limit on those has been tested on a season it didn't see.
- **Tighter limits do harm.** At most 10% each way, the RMSE is 0.154% bigger and 0.38 fewer of a hundred close pairs are in
  the right order. Some do lower the RMSE among players with 15 or more, by up to 0.181%. That one makes it 0.192% bigger over
  everybody.

What his role gets wrong, from the games where it alone goes past that best limit, in points of his usual number:

- **The big cuts are right, give or take.** In 115 games it takes off more than 4 points. With no role signal those numbers
  were 4.04 too high, and with it they are 0.90 too low. Over that many games luck alone gives about 0.74, so whether they go
  too far isn't settled. (The [second version's page](week-signals-v2.md#what-that-is-worth) counts his role and EPA together,
  on the finished number, so its groups are smaller.)
- **The big raises for top players are wrong.** In 192 games it adds more than 1.5 points to a player with 15 or more. The
  numbers were 0.24 too high without it and are 2.27 too high with it, and luck gives 0.55. Stopping at 1.5 points leaves 1.66,
  so a limit isn't the cure. Below 15 usual points such a raise is right: 1.68 too low without it, and 0.23 too high with it.
  Switching them off for top players is [to be tested in summer 2027](../north-star.md#to-test-in-summer-2027).
- **What counts as typical looks wrong near the top, and nothing here shows that it matters.** It is a straight line on usual
  points, and real snap shares level off. Backs with 25 or more usual points played 82% of the snaps, and the line calls 95%
  typical. For receivers with 20 to 25 it is 90% against 101%, which nobody can play. But at 20 to 25 usual points the big
  cuts came out 0.09 too high, not too low, over 31 games where luck gives 1.65. And with the effects there are, a typical
  share that levels off would make the raises for top players bigger, which are too big already.

## The bar for 2027, written December 25, 2026

**It has two parts, and both have to pass.** The numbers have to beat his usual points and the line alone, and they have to
beat themselves with his role and EPA off. The first was committed before any limit was measured, and its rule is word for
word what it was. The owner added the second later that day.

### The first part: against his usual points and the line alone

2026 has been read for `week-signals-v2`, so 2027 is the first season left that nobody has looked at.

**On 2027, the numbers have to beat his usual points and the line alone in all three:**

1. **RMSE** is smaller.
2. **More close pairs are in the right order**, as defined above.
3. **The average miss** is smaller.

There is no margin. One that is level or worse is a miss, whatever the other two say. The rest is fixed now too:

- **What is graded** is the file the site uses when 2027 kicks off, frozen before that day. A file frozen later waits for
  2028.
- **"His usual points and the line alone"** is his usual points with only the `LINE` signal of that same file.
- **The games** are weeks 1 to 18, and the same players' games as in every test before it: 5 or more usual points, at least
  three games before that one, and he played in it. Quarterbacks count if they were expected to start.
- **It is read once,** after the last of those games, from nflverse's and ffopportunity's files, the way 2026 was. The
  result is published here whichever way it goes. If it misses, nothing is tuned to make it pass, and what the site does
  then is the owner's decision.
- **Each position, and players with 15 or more usual points, are reported beside it.** They don't decide.

**Why all three.** An average miss shrinks when every number is only lower, and that was the hole in the bar for 2026. Making
a position's numbers lower by the same share leaves every pair in the order it was in, so it can't pass the second.

**Made exact later the same day.** Nothing above changed.

- All three are taken over every position and every week together, before any rounding.
- The file the site uses is two files: the signals' and the injury odds', which says what the next man gains. Each is the one
  in use at the first kickoff. As things stand that is `week-signals-v2` and `injury-odds-v1`.
- Next men count, with the number the site gives them. The three are reported without them too.
- His games go back to 2020, as the site's do, and a quarterback was expected to start if the site would have expected it. That
  is how 2026 was read.
- The files are downloaded once, on one day after week 18's last game, and the report names the day and every file's sha256.
  That reading is the one that counts.

### The second part: against itself, with his role and EPA off

**On 2027, the same numbers also have to beat the same file with its `ROLE` and `EPA` signals off, in all three.** The other
signals stay as they are, and nothing is fitted again. Everything else is as in the first part: the same games, the same
close pairs, the same reading, and no margin. A miss in either part is a miss.

That is because with his role and his EPA off, the same file would have passed the first part in all eight seasons from 2018
to 2025. So the first part can't say whether they help. This one tests the two together, so it can't say which of them did.

### What to expect

`week-signals-v2` would have passed both parts in all eight seasons, each with effects fitted on the ones before it:

| | RMSE smaller by | More of a hundred close pairs in order | Average miss smaller by |
|---|---:|---:|---:|
| The first part | 0.8% to 1.9% | 1.4 to 3.7 | 1.4% to 2.5% |
| The second part | 0.6% to 1.7% | 0.6 to 2.9 | 0.7% to 1.7% |

Which pieces are in it was chosen on those same seasons, so 2027 can come out lower.

No command reads 2027 yet. `signals-v2-limits` works out both parts for the seasons there are.
