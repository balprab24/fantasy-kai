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

## Result: four of the five for defenses, none of the six for kickers

Read on December 25, 2026. The full report, with every season, is [`factors-2025.md`](streamers/factors-2025.md). The average
miss is in Sleeper's default points, and lower is better.

| Defenses, 3,998 games | Average miss | Change | Seasons lower | | Random copies that do as well |
|---|---:|---:|---:|---|---:|
| Current model, `streamers-v2`'s method | 4.7299 | | | | |
| The betting line alone | 4.7378 | +.0078 | 3 of 8 | | |
| Backup quarterback | 4.7277 | −.0023 | 4 of 8 | **misses** | 1% |
| Pressure allowed | 4.7281 | −.0018 | 5 of 8 | passes | 14.5% |
| Pace | 4.7255 | −.0045 | 7 of 8 | passes | 30.5% |
| Weather | 4.7244 | −.0056 | 6 of 8 | passes | 2.5% |
| Its own starters out | 4.7218 | −.0081 | 7 of 8 | passes | 0% |
| All five together | 4.7101 | −.0198 | 8 of 8 | | |
| **The four that passed, together** | **4.7112** | **−.0187** | **7 of 8** | **passes** | 0% |

| Kickers, 3,990 games | Average miss | Change | Seasons lower | | Random copies that do as well |
|---|---:|---:|---:|---|---:|
| Current model, wind still missing | 3.6114 | +.0010 | | | |
| Current model | 3.6104 | | | | |
| The betting line alone | 3.6277 | +.0172 | 0 of 8 | | |
| Goes for it | 3.6096 | −.0008 | 4 of 8 | **misses** | 9% |
| Drives that stall | 3.6121 | +.0017 | 2 of 8 | **misses** | 89.5% |
| His accuracy | 3.6100 | −.0005 | 4 of 8 | **misses** | 17% |
| Rain | 3.6088 | −.0016 | 4 of 8 | **misses** | 3.5% |
| Cold | 3.6068 | −.0037 | 4 of 8 | **misses** | 0% |
| Altitude | 3.6100 | −.0004 | 4 of 8 | **misses** | 11% |
| All six together | 3.6054 | −.0051 | 5 of 8 | not judged | |

"Random copies that do as well" was added after the first run was read. It decides nothing. The report also has the share that
pass the rule.

**So `streamers-v3` is the current model with four more things known about a defense's game.** The kicker half gets no new
input. It is fitted again only because the wind is filled in: 168 of the 178 outdoor games without one have it now.

## How much to believe

- **It is a small gain.** The four together take 0.02 points off an average miss of 4.7, which is 0.4%. The correlation
  with what was scored goes from .279 to .285, against .274 for the line alone.
- **The rule proves little about one factor.** Dealt out at random, the defense factors still pass it 21% to 49% of the time.
  The four together do better than all 200 random copies of themselves, so there is something in them.
- **Pace could be luck.** Three random copies in ten did as well. Pace changes from season to season, and the copies keep that.
- **Weather is mixed.** It lowers the average miss, but alone it raises the squared error a little (6.0051 to 6.0063) and
  lowers the correlation (.279 to .278).
- **Its own starters out is the strongest.** No random copy did as well. The 95% range on the change only just reaches zero.
- **The backup quarterback missed by one season.** The line has already moved by kickoff when a starter is out.
  That is the likely reason, and it was not tested.
- **All six kicker factors together would have met the same test.** The rule judges each one alone, so none is added.
- **2027 is the real test.** The model these are added to had been through all eight seasons already.
  `streamers-v3` has not been graded on a season nobody had seen. The test is in
  [`streamers.md`](streamers.md#the-test-for-2027-written-december-25-2026), and it now grades this model.

What each is worth in default points, from the low end of the middle 90% of games to the high end:

| | From | To | Points |
|---|---:|---:|---:|
| Opponent's dropbacks under pressure | 9.9% | 19.0% | +0.70 |
| Its own starters out | 0 | 2 | −0.63 |
| Wind | 0 | 16 mph | +0.51 |
| Rain or snow | no | yes | +0.38 |
| Seconds between its own offense's snaps | 28.7 | 33.0 | −0.34 |
| Cold | 40° or warmer | 34° | +0.15 |
| Seconds between the opponent's snaps | 28.7 | 33.0 | −0.09 |
| Indoors, apart from having no wind, cold or rain | no | yes | −0.07 |

These are what the model learned, not proof of a cause.

## What was checked

- **What is served is what was graded.** Pressure, pace and who counts as a starter are worked out by the application's own
  classes, in the harness too. `streamers-refit-v3` writes the model only if all 17 inputs of all 5,790 games match.
- **One mistake was found that way.** In the first run a man who averaged exactly half of the snaps came out just under half,
  from adding fractions. That changed 24 team games since 2014. The numbers above are after the fix. The first run's were 4.7113
  for the four together, and every factor passed or missed the same.
- **Pressure and drives that stall** were counted a second time in Python for all of 2023, and matched.

**2026 was not read for any of this.** Afterwards, the finished code was run once on a scratch copy of the database, to see that
a real pull works. That pull reads 2026's files, as production's does. Nothing was graded on it or changed because of it.

**Where the live number differs from the test's:**

- The live forecast has a chance of rain, where the fit had rain or no rain. A 40% chance counts as 0.4 of a wet game.
- More than about six days out there is no forecast, and a later week counts only starters on a reserve list. Outdoors with no
  forecast, a defense's wind is the average over all games, 5.8 mph with domes at 0, where outdoor games average about 8. That is worth
  under 0.1 points.
- 2015's average number of starters out is higher than any later season's (1.06, against .5 to .9), and nobody has found out why. It
  is only ever a season the model is fitted on.

## Three that missed are still shown, as facts

Owner decision, December 25, 2026. `/api/v1/streamers` returns them under `notCounted`, because no projection is made from them. The
projections, the model and the results above are the same with them and without.

| Fact | Field | What it says |
|---|---|---|
| Goes for it | `goesForIt`, `goesForItNormal` | The share of his team's fourth downs in range that it ran or passed on, over the last 34 games, the newest counting most. And the league's share in the same situations, that season and the one before |
| His accuracy | `accuracy` | Makes and tries from each distance he has tried, over his last 100 games, and the share kickers make from there |
| Backup quarterback | `opponentBackupQuarterback` | The opponent's regular quarterback is known to be out |

- **Dome or outdoors is not among them, because it is counted.** The kicker model has always used the roof and the wind. It is
  `indoors`, as before, and its points are in `WEATHER`.
- **The quarterback fact is not quite the factor that was tested.** The factor counted every one of the last eight games, so after
  about three a stand-in was the regular one. The fact leaves out the games that either man missed hurt. False means nobody has said
  the regular one is out, and a quarterback who was benched is nobody's regular.
- **Each is null when it is not known,** and locks at kickoff with the projection it is beside.
