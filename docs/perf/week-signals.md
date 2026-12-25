# Week signals: what the line, the weather and absences change

Roadmap P7. The effects behind `player_week_signal`, fitted by `scripts/backtest.sh` and applied by
`com.fantasykai.signals.WeekSignals`, the same class the backtest asks.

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
  other.
- **Touched.** He has a weather, first-game-back or teammate signal worth a tenth of a point or more. The betting
  line doesn't count as touching him: nearly every number has one. `docs/kai/findings.md` says 2.8% "on
  players a signal touched" and doesn't say who that was. This is the only reading I found that gives it.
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

## What the test can't show

- **It knows the weather that happened and the last line before kickoff.** The site has a forecast and the line
  as it stands, so it will do a little worse than this. `game_forecast` and `line_day` began in December 2026
  and can measure it once they hold a season.
- **The site has a chance of rain, not rain.** It takes that share of the rain effect: at 35%, 35% of it.
