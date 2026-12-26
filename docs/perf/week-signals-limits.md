# Week signals, third version: a limit on what his role can do

Asked for by the owner on December 25, 2026, before the [second version](week-signals-v2.md) goes live. That one's role
signal takes points off the right players and then goes too far, and the points it adds to a top player are wrong
([what it is worth](week-signals-v2.md#what-that-is-worth)). So this one limits how far his role can move a player, up and
down. Every word used here is defined in [`week-signals.md`](week-signals.md) and `week-signals-v2.md`.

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

## The bar for 2027, written December 25, 2026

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
