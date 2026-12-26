# Week signals: what the line, the weather and absences change

Roadmap P7. The effects behind `player_week_signal`, fitted by `scripts/backtest.sh` and applied by
`com.fantasykai.signals.WeekSignals`, the same class the backtest asks.

**The site now uses the second version**, [`week-signals-v2.md`](week-signals-v2.md): a cut and a raise by the line have an
effect each, and his role and his own EPA are signals too. This page is how the first four were made and tested, and who
the site ranks.

## The bar, committed before 2026 was read

On every finished 2026 week, against his usual points alone:

1. **No position gets worse.** For quarterbacks, backs, receivers and tight ends, the average miss with the
   signals is no bigger than without them.
2. **Players a signal touches improve by at least 2%.** Their average miss is at least 2% smaller.

**Both lines have to hold twice: with the next man's rows, and without them.** The next man's number is
`injury-odds-v1`'s, and it has already been read on 2026 ([`injury-odds.md`](injury-odds.md)). It helped there, so
it must not be what carries this.

If a line misses, the result is published here and the site keeps showing usual points. The effects are not
touched to make it pass.

### What the words mean

- **Average miss.** What he scored against what we said, in Half PPR points, whichever way it went.
- **Who counts.** A QB, RB, WR or TE who played, with 5 or more usual points. Usual points are a weighted
  average of his regular-season games before that week, half-life four games, from at least three games. A
  quarterback counts only if he was the healthy one highest on his team's depth chart, because the site ranks no
  other. A rule added on December 25, 2026 also ranks [a regular one who is healthy
  again](#a-regular-quarterback-who-is-healthy-again), so the 2026 test counts him too. The result is the same.
- **Touched.** He has a weather, first-game-back or teammate signal worth a tenth of a point or more. The betting
  line doesn't count as touching him: nearly every number has one. `docs/kai/findings.md` says 2.8% "on
  players a signal touched" and doesn't say who that was. This is the only reading found that gives it.
- **As served.** The four signals in order (line, weather, first game back, teammate), each one multiplier on his
  stat line, and any worth less than a tenth of a point dropped.

### Printed beside the bar, and not part of it

The squared error (RMSE), each signal on its own, everyone with any signal including the line, players under 5
usual points, and **the same signals dealt to the wrong players**. That last one matters: a player's usual points
are usually a little high, so cutting anybody's number helps the average miss. What the signals are worth is the
gap between the two.

## Method

- **The split** is the one projections use: fitted on 2015 to 2024, every choice made on 2025, fitted again on
  2015 to 2025 with those choices, then 2026 read once. `backtest.sh` refuses the test until
  `week-signals-v1.json` is committed.
- **One regression a position**, on his usual points and every effect, for players with 5 or more.
- **Line.** What his team should score, `total / 2 + spread / 2` from its own side, less the same over his recent
  games with his usual points' weights.
- **Weather.** Wind of 10 to 14 mph, wind of 15 or more, under 25 degrees, and rain or snow, outdoors or under
  an open roof. Temperature and wind are nflverse's `games.csv`. Rain is the weather note in its play-by-play,
  which also fills in a missing temperature or wind.
- **First game back.** He missed his team's last game this season, and was on that week's injury report or on a
  reserve list. A healthy player who was simply not used is not coming back from anything.
- **Teammate.** The quarterback who has started most of his team's recent games is out. Or the man ahead of him at
  quarterback or running back is out, and then it is the next man's number from `injury-odds-v1`. "Out" is what
  was known before the game: Out, Doubtful or on a reserve list.
- **An effect is dropped** if it is worth less than a tenth of a point to the players it touches, or if it comes out
  helping them: bad weather, a first game back and a lost quarterback can only cost a player.

```bash
./scripts/backtest.sh signals-validate   # writes week-signals-v1.json
./scripts/backtest.sh signals-test       # only once that file is committed
```

## What was chosen on 2025

The full report is [`week-signals/validate-2025.md`](week-signals/validate-2025.md). The average miss on everyone,
fitted on 2015 to 2024:

| Choice | Served | The other way |
|---|---|---|
| The line is against | his own recent games: **5.424** | the average team: 5.455 |
| Being indoors | is no signal: **5.424** | has an effect: 5.443 |
| An effect is | a share of his usual points: **5.424** | a number of points: 5.428 |
| Small and backward effects | are dropped: **5.424** | are kept: 5.427 |
| First game back | only if he was hurt: 5.424 | after any missed game: **5.420** |

Only the first two are more than a few thousandths of a point. On the last, 2025 leans very slightly the other
way. Hurt stays the rule, because the site tells people why: "first game back" would be the wrong reason for a
healthy player who wasn't used.

**The quarterback in `findings.md` who loses 4.7 points in his first game back is mostly not coming back.** From 2015
to 2025, 644 quarterbacks with 5 or more usual points missed their team's last game and then appeared. The 135 the
chart had first scored 13.0 against a usual 13.4. The other 509 scored 5.1 against 10.1, and two in three of them
weren't the one who threw the most that day. That is why the fit counts only the man listed first. (A one-off count
on the same data, not in the reports.)

## Result on 2026: passed

Read once on December 24, 2026, with the effects frozen in `ad5228f`: weeks 1 to 15, 2,462 players' games. The
full report is [`week-signals/test-2026.md`](week-signals/test-2026.md).

| Average miss, Half PPR points | Usual points | With the signals | Smaller by | Without the next man's rows |
|---|---:|---:|---:|---:|
| QB | 6.59 | 6.38 | 3.3% | 2.5% |
| RB | 5.68 | 5.56 | 2.2% | 1.8% |
| WR | 5.25 | 5.20 | 1.0% | 1.0% |
| TE | 4.60 | 4.46 | 3.0% | 3.0% |
| Everyone | 5.50 | 5.38 | 2.1% | 1.8% |
| **Touched** (810, and 778) | 5.31 | 5.09 | **4.2%** | **3.4%** |

Read beside it, and not part of the bar:

- **Of that 3.4%, 0.95 isn't skill.** The same signals dealt to the wrong players still made the average miss
  0.95% smaller, because usual points run a little high. The squared error isn't fooled by that: dealt to the
  wrong players it got 1.1% bigger, and on the right ones 1.6% smaller.
- **If the line counted as touching a player**, it would be 2.3% on 2,190 games: over the bar too, but not by much.
- **First game back is the weak one.** On 106 games the average miss was 1.1% smaller and the squared error 1.3%
  bigger. In 2025 it was 5.0% and 2.4% smaller. Keep grading it.
- Receivers gained least, and their squared error barely moved (0.25%).
- **A stronger wind can cost less.** Wind of 10 to 14 mph and wind of 15 or more have an effect each. A back loses
  2.4% in the first and nothing in the second, a receiver 6.2% and then 5.8%. So a forecast that goes from 14 to
  15 mph can lift a number a little.
- Under 5 usual points, where nothing was fitted, touched players improved by 4.7% (387 games). The site uses the
  signals there too.

## Where the site differs from the test

- **The test knows the weather that happened and the last line before kickoff.** The site has a forecast and the
  line as it stands, so it will do a little worse than this. `game_forecast` and `line_day` began in December
  2026 and can measure it once they hold a season.
- **A forecast is the worst of three hours, and the test had one reading.** The site stores the lowest temperature
  and the highest wind and rain chance from kickoff on. It hardly matters: over 198 usual kickoff times at 11
  stadiums, in the forecasts of December 25, 2026, it moved no position's average weather effect by more than 0.1%.
- **A game abroad has no forecast**, because weather.gov covers the United States only. The test had its weather.
- **The site has a chance of rain, not rain.** It takes that share of the rain effect: at 35%, 35% of it.
- **"Out" is what the injury calls say** (`player_week_call`), so the odds and the signals can't disagree about who
  is out. A regular quarterback with under 7 usual points mostly has no call, so his teammates get no signal. From
  2015 to 2025 that would have missed 6 of the 387 weeks a team was without him. (Also a one-off count.)
- **A starter who was ruled out goes back to his old place on the chart** before the man behind him is picked
  (`InjuryCallJob.nextMan`). The test read the chart as it stood, with him already moved down or off it, so it
  never graded some of the next men the site gives a number.
- **A player with fewer than three games gets no signals at all.** Nobody like that was in the test.
- **2026 had been looked at before**, by the owner's own run on December 22 and 23, which is where the bar's 2%
  comes from, and for the next man by `injury-odds-v1`. These effects were chosen without it.

## A regular quarterback who is healthy again

Added on December 25, 2026, after the test, at the owner's request. Sleeper moves a starter down its chart once he
is ruled out. Until it moved him back up, the board ranked only the man who had filled in. Now it ranks both, as long
as the regular one has no game status. He counts beside the one listed first (`RegularQuarterbacks`) if:

1. **he is the regular one:** he threw the most in most of the team's last eight games, by the count the teammate
   signal uses, leaving out the games either of the two missed hurt;
2. **an injury took his place:** he missed at least one of those games hurt, this season;
3. **he has not sat out since:** he missed the last game hurt too, or he threw the most in it; and
4. **he has no game status,** in the official report or from Sleeper. If he is Questionable, Doubtful or Out, only the
   one listed first is ranked.

With no game status, the teammate signal's count on its own finds 276 men and is right 94 times, because it also finds
starters who were benched. That is what 2 and 3 are for. How often the rule was right from 2015 to 2025, on nflverse's
charts and the week's last injury report:

| | Times | He threw the most | The man listed first did |
|---|---:|---:|---:|
| **No game status, so both are ranked** | 69 | **50** | 16 |
| On a chart for the week (2015 to 2024) | 66 | 50 | 13 |
| On a chart for the day (2025) | 3 | 0 | 3 |
| Questionable, so only the one listed first is | 33 | 10 | 21 |

- **That is about six men a season.** In the other three games somebody else threw the most, or the file doesn't say.
- **He is worth his usual points when he plays.** 30 of them had missed the last game, had 5 or more usual points and
  played: they scored 15.9 against a usual 15.0. The site still takes off the 12% it takes off any quarterback's first
  game back. With so few, the average miss doesn't say whether it should.
- **Nobody else is ranked, hurt or not,** wherever the chart has him, but for [one man who can
  wait](#out-only-on-sleeper). The next section says why.
- **Early in the week, no status can mean not yet.** The official report gives them on the last day of practice, Friday
  for a Sunday game, so a man ranked on Wednesday can come off before the game. It goes the other way with Sleeper: its
  status carries no week, so last week's Out keeps him off until Sleeper clears it.
- **The charts for a day are the ones to watch.** nflverse has had those since 2025. The rule has found five men on
  them, two of them in 2026, and the man listed first threw the most all five times. If Sleeper's chart is that prompt,
  the rule adds men who won't start. `player_day` can say once it holds a few weeks.

**The 2026 result does not change, to the last digit.** The rule finds two men in weeks 1 to 15, Tanner McKee in week 11
and Kyler Murray in week 12. Neither played, and the test only counts men who did. So it is no evidence for the rule,
or against it. The fit still leaves these men out, and `week-signals-v1.json` comes out byte for byte the same.

(The table and the 30 are one-off counts too. The first three conditions were chosen on 2015 to 2025, before the rule
was run on 2026. The owner added the fourth after that, and it leaves out nobody there.)

## A Doubtful quarterback

Also added on December 25, 2026, at the owner's request. A Doubtful quarterback is not ranked, even while the chart
still lists him first. Only the healthy man behind him is. How many of them played, from 2015 through week 15 of 2026:

| Listed Doubtful | Times | Played |
|---|---:|---:|
| **Quarterback, above the healthy one on the chart** | 36 | **0** |
| Quarterback, below him or off the chart | 19 | 0 |
| Running back, receiver or tight end | 498 | 6 |

- **Quarterbacks only.** Anybody else who is Doubtful keeps his place and his label, though he rarely plays either.
- **Any status but Questionable does the same,** in the official report or from Sleeper, when the chart has a healthy
  man to rank. Only [one from Sleeper alone](#out-only-on-sleeper) can wait.
- **"Not ranked" counts him** (`excluded.backups`). His line is kept, and the API says who starts instead (`starter`).
- **The man behind him can show far too few points.** He gets a raised number once the official report has the starter
  Doubtful or Out, or Sleeper has him Out on game day. He also needs three games and a usual point of his own. On week
  15's charts, with week 16's rosters and projections, that was 20 of the 30 teams still to play. On 9 he would show
  what he usually scores as a backup (0.3 for Kyle Allen). On one he has no line, so nobody would be ranked. It was
  already like this behind a starter who is Out.
- **The 2026 result does not change.** The test only ever counted the healthy man, so no Doubtful quarterback was in it.
  The site ranked them anyway, and now the two agree. One of the 36 is from 2026: Tua Tagovailoa, in week 2.

(A one-off count of nflverse's last injury report of each week, for players on a team's 53.)

## Out only on Sleeper

Also added on December 25, 2026, at the owner's request: for quarterbacks first, then for everybody. Sleeper's Out carries
no week, so early in a week it can still be about the last game. When nothing official rules a man out, there are two
times the board listens to Sleeper:

- **On any day, for a quarterback it lists first and has Out.** The healthy man behind him is ranked too.
- **On the day of his game, for anybody it rules out:** Out, a reserve list, suspended, anything but Questionable and
  Doubtful. Only what it said that day, Eastern time, before kickoff counts. The injury calls go by the same reading.

Either way the board waits for the official report:

- **Until this week's report covers his team, he keeps his place,** with a label (`outOnSleeper` in the API).
- **After that he comes off.** His line is kept, and "Not ranked" counts him: a quarterback in `excluded.backups`, anybody
  else in `excluded.unavailable`.
- **The report covers a team once anybody on it has a row,** with a game status or without. That starts with the week's
  first practices, not with Friday's statuses: on Thursday, December 24, 2026, 30 teams had a row and two had given
  anybody a status. From 2015 through week 15 of 2026, 7 of 6,238 team weeks never had a row (a one-off count of the
  same files). In a week like that he would keep his place until the game.
- **For a quarterback, nothing else waits.** Not Sleeper's other words (Doubtful, IR, suspended), and not an Out on a man it
  lists lower. With a healthy man on the chart to rank instead, those take him off on any day.
- **An old Out can still take a quarterback off** if a Sleeper pull fails once the report is in, until the next one works.
- **15 of 2026's 272 games have kicked off by that day's Sleeper pull:** six at 9:30 on a Sunday morning, and nine on other days,
  like Thanksgiving's first two and December 26's at 4:30 and 8:00. For those there is no reading from the day in time, so
  only a quarterback can come off on Sleeper's word, from the pull before, and the injury calls don't hear it either.
- **The 2026 result does not change.** The test has no Sleeper statuses to read.

## The job against the test

The test and the site share the effects and the arithmetic. They don't share the code that decides who is
coming back, who is out and what a team's recent games were: the test reads nflverse's files, and
`WeekSignalJob` reads the database. So on December 25, 2026 the three jobs were run once for every finished 2026
week, an hour before its first kickoff, on a copy of the local database. The test's depth charts and weather stood
in for Sleeper's and weather.gov's, which weren't stored yet. Then every multiplier was compared. No score was read,
and the code is in PR #136.

| The test's 5,216 players' games | The same | Not the same |
|---|---:|---|
| Ranked by the site | 5,216 | 0. The site also ranks 192 with under three games, whom the test leaves out |
| Usual points | 5,199 | 17: Cody White and Nate Carter, see below |
| Line | 2,789 | 6: the same two |
| Weather | 882 | 33, in two games abroad: Houston and Jacksonville in London, Minnesota and San Francisco in Mexico City |
| First game back | 166 | 0 |
| Teammate | 247 | 22: 18 are next men, all from a starter put back in his place (16 only the site numbers, 2 only the test). 4 are Kansas City in week 1, whose regular quarterback had under 7 usual points |

Cody White and Nate Carter have games from before 2026 where they played and did nothing worth a stat. The local
database is missing those, so their usual points come out as much as a point high. That is older than the signals.

It was run again after each change to who is ranked at quarterback, on the test's own files. Every row came out the
same. The two also agree on every quarterback the injury report didn't rule out, in all 448 team weeks: 1,186 of them,
one Doubtful. Both find McKee and Murray.
