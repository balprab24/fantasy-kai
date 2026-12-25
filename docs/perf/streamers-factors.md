# Kickers and defenses: can more be known before kickoff?

Asked for by the owner on December 25, 2026. Eleven things are tried against the model the application uses,
`streamers-v2` ([`streamers.md`](streamers.md)). Measured by `scripts/backtest.sh streamers-factors`.

## The rule, committed before any of it was measured

**A factor stays only if it lowers the average miss on seasons it was not fitted on, in most seasons.** Exactly:

1. Each season from 2018 to 2025 is projected by a model fitted on 2015 up to the season before it.
2. The average miss is the points scored less the points projected, whichever way, in Sleeper's default scoring, over
   every team's game in weeks 1 to 16, and 1 to 17 since 2021. Nothing is rounded.
3. **A factor passes if, added alone to the current model, the average miss over all eight seasons is lower, and it is
   lower in at least 5 of the 8.**
4. The factors that pass are then put in together, and that model has to pass the same test. If it does not, the one that
   helped least alone is taken out, and it is tried again.
5. What passes goes into `streamers-v3`, fitted on 2015 to 2025. What does not is published here and left out. If nothing
   passes, `streamers-v2` stays and no code of the application changes.

Kickers and defenses are judged apart. Nothing is tuned after a result is seen: a factor that misses is not given
another definition.

**2027 is the real test.** Every one of these seasons has been read before, by the model these are added to. And with eleven
tries, luck alone will pass a few. The rule is the owner's and is kept as it is. To show how much it
proves, each factor is also dealt out at random 200 times among the teams of its own season, and the report says how often that
nonsense passes. That does not decide anything.

**Not read:** 2026. No 2026 play-by-play, injury, roster or snap file is downloaded, and the harness stops at 2025.

Shown beside the rule, and deciding nothing: the squared error, the correlation, a 95% range over weeks, all the factors
together, and **the betting line alone**, which is the same method with one input, the points the line expects of the
opponent (for a kicker, of his own team).

## What is tried

Everything a factor uses is from games before that week, or from the week's own injury report, roster and weather. Recent form is
the current model's: a team's last 34 games, each counting half as much as one 16 games later. The two settings, that
half-life and the penalty (.1), are the current ones and are not chosen again. A value nobody knows is the average one.

**The wind first.** Where `games.csv` has no wind outdoors, the weather note in play-by-play fills it in. That is a mistake being
fixed and not a factor. The factors are compared with the current model on the filled-in wind, so that none gets the
credit for it, and what the fix does by itself is shown.

"In range" is the opponent's 37-yard line or closer, a kick of about 55 yards.

| Kickers | What it is |
|---|---|
| Goes for it | On fourth downs in range, how often his team ran or passed, less how often the league does in the same situation. The situation is the yards to go (1, 2, 3 to 5, 6 or more), the yard line (1 to 5, 6 to 20, 21 to 37), and the game: down by 4 or more in the fourth quarter, any other fourth quarter, or earlier. The league's rate is this season's so far and all of last season's |
| Drives that stall | Of drives that reached the range, the share that ended in a field goal try, a punt or a failed fourth down. Two numbers: his offense's, and what the defense across from it forces |
| His accuracy | His kicks made less what the league makes from the same distances, over his last 100 games, divided by his tries plus a number that pulls it toward the average. That number (25, 50, 100, 200, 400 or 800) is picked on the seasons being fitted. It changes the share of tries he makes and not how many he gets, more from the distances that are missed more |
| Rain | Rain or snow in the weather note, as week signals read it |
| Cold | Degrees under 40, outdoors |
| Altitude | Denver's or Mexico City's stadium |

Rain, cold and altitude can change how many tries he gets, and also how many of them he makes.

| Defenses | What it is |
|---|---|
| Backup quarterback | The opponent's regular quarterback, the one who threw the most in most of its last eight games, is listed Out or Doubtful or is on a reserve list. This is the rule week signals already use |
| Pressure allowed | Of the opponent's dropbacks, the share where its quarterback was hit or sacked |
| Pace | Seconds of game clock between snaps in the same drive, in the first three quarters with the score within 8. Two numbers: the opponent's offense, and its own |
| Weather | Indoors, the wind, degrees under 40, and rain or snow |
| Its own starters out | How many of its starters are listed Out or Doubtful or are on a reserve list. A starter averaged at least half of the defense's snaps over its last eight games, and a game he missed counts as none |

**What was known before kickoff, and what was only nearly known.** The weather is what was measured at the game, because
nobody has kept the forecasts back to 2015. The line is the closing one. A live projection has a forecast and an earlier line, so
it will do a little worse. A quarterback who is benched, and not hurt, is not counted as out.
