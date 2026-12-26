# Kickers and defenses: is the one nobody drafted worth picking up?

Roadmap P9. Measured by `scripts/backtest.sh streamers-*`.

**The application uses `streamers-v3`** since December 25, 2026: `streamers-v2` with four more things known about a defense's game.
The rule, committed first, and what passed and missed: [`streamers-factors.md`](streamers-factors.md).

## The bar, committed before any model was built

Each week, take the defense with the best projection among those nobody drafted.

1. **From 2018 to 2025 it averages at least 8.5 points a week.** Every season is projected from the seasons
   before it.
2. **In 2026 it averages at least 1 point a week more than the drafted defenses.**

Both have to hold. If either misses, the result is published here, nothing is tuned to make it pass, and no
page or endpoint is built on it. If the first misses, 2026 is not read, so a later version still has a season it
has never seen.

Kickers have no bar. The owner's own run lost to the drafted ones in 9 of 15 weeks of 2026
([`../kai/findings.md`](../kai/findings.md)), so they are measured the same way and reported.

## Method, fixed before the first run

- **Drafted** is the first 12 at the position by average draft position, from Fantasy Football Calculator's real
  12-team drafts in the days before each season. Its standard, half PPR and PPR drafts are put together, weighted
  by how often each was drafted, because one format alone lists as few as 5 defenses in some years. The drafted
  score is the average of those of the 12 with a game that week.
- **Points** are Sleeper's default scoring. Its table pays 1 point for 14 to 20 points allowed, as the league we
  captured does. Sleeper's own `pts_std` column pays 0 there, so the report shows the first line that way too.
- **Points allowed** follow Sleeper: the opponent's score, less 6 for each touchdown its defense scored and 2 for
  each safety. On weeks 1 to 8 of 2025 that matched Sleeper's number in 241 of 242 team games.
- **Weeks** are every regular-season week but the last, which fantasy leagues do not play: 1 to 16 through 2020,
  1 to 17 since. For 2026, every finished week.
- **Defense inputs** are findings.md's: the points the opponent should score, the spread, home, the sacks and
  interceptions the opponent gives up, how well it passes (adjusted net yards an attempt), and the defense's own
  sacks, interceptions and points. Recent form is a weighted average of a team's last 34 games.
- **What is projected** is a stat line, one ridge regression for each of sacks, interceptions, fumbles recovered,
  fumbles forced, points allowed and yards allowed. Defensive touchdowns are the league's rate per takeaway.
  Return touchdowns, safeties and blocked kicks are the league average.
- **Points allowed are a spread, not one number.** The past misses around the projection are kept, and a tier table
  is averaged over them. So any league's table works.
- **Kicker inputs** are his team's expected points, the total, indoors, wind, home, and his recent field goal tries
  and points. Tries are split by distance at the league's rates.
- **Two settings are chosen, on 2016 and 2017 only**: the half-life of recent form (4, 8 or 16 games) and the
  ridge penalty (.01, .1 or 1), by the smallest average miss in points.
- Lines are nflverse's closing lines and wind is what was measured. On the day a member looks, both can still move,
  so the live number will be a little worse than this one.

```bash
./scripts/backtest.sh streamers-choose     # 2016 and 2017 pick the two settings
./scripts/backtest.sh streamers-validate   # 2018 to 2025, and writes the model
./scripts/backtest.sh streamers-test       # 2026
```

Each stage refuses to run until the file the one before it wrote is committed. No database.

## Result: missed

Read once on December 25, 2026, weeks 1 to 15, with the model frozen in `d6ba8f3`.

| | Our undrafted pick | Drafted | Lead | The bar | |
|---|---:|---:|---:|---|---|
| 2018 to 2025, 133 weeks | **10.00** | 8.07 | +1.93 | at least 8.5 a week | met |
| 2026, 15 weeks | 6.33 | 7.81 | **−1.47** | a lead of at least 1.0 | **missed** |

Both lines had to hold, so the bar is missed. What was decided after that is [below](#decided-after-seeing-2026-build-it-and-claim-less).
The model graded here is `streamers-v1`, and the application does not use it. Full reports:
[`choose-2017.md`](streamers/choose-2017.md), [`validate-2025.md`](streamers/validate-2025.md) and
[`test-2026.md`](streamers/test-2026.md). The 2026 scores and the lead were worked out a second time outside the
harness and agreed in all 15 weeks.

**Kickers:** ahead by 0.42 a week from 2018 to 2025 and behind by 0.33 in 2026, ahead in 65 of 133 weeks and then
5 of 15. A coin flip, as findings.md says.

## Reading it

- **The projections held up; the picks did not.** Across every defense and week, the correlation between what we
  said and what happened was .279 from 2018 to 2025 and .285 in 2026. But the bar grades one defense a week. We said
  those 15 would average 10.0 and they averaged 6.3.
- **Fifteen weeks is few.** The 95% range on 2026's lead is −3.55 to +0.92. That leaves out the +1.0 we needed,
  and it does not show that picking this way is worse than drafting.
- **What "drafted" means changes the answer, and that is not a way around the miss.** San Francisco counts as drafted
  in 2026 on 6 drafts, while Buffalo with 26, Tennessee with 22 and Baltimore with 16 do not. Counting the 12 taken
  most often instead turns −1.47 into +1.38. That reading was in the report before 2026 was read, but as a side
  note. The first 12 by draft position was the bar.
- **The opponent's expected points do nearly all the work.** Alone they get .270 through 2025 and .304 in 2026,
  against the whole model's .279 and .285. A defense's own recent points get .116 and .086.
- **findings.md said 9.3 against 7.1 for the same 15 weeks.** This is not that code or that list of drafted
  defenses, and which difference matters most has not been worked out.

## What the method section got wrong

Found in review, after 2026 was read. The method above is left as it was committed, and nothing was run again with
a fix, because every season has now been read.

- **2026's drafts are not all from before the season.** The first game was September 9. The three lists run to
  September 12, 13 and 15, so some of those drafters had seen week 1. In 2018 to 2025 every list ended before the first
  game. How far this moved the 12 cannot be told from the lists.
- **Wind is often missing, and missing counted as calm.** Of games not marked indoors, nflverse has no wind for 91 of
  187 in 2022, 41 of 191 in 2023 and 114 of 158 in 2026, against 11 or fewer in every other season. Only the kicker
  model reads wind, so 2026's kicker numbers are weaker than they look.
- **A team that scores by recovering its own fumble was credited as a defensive touchdown.** One of our picks is
  affected: Tennessee in week 11 of 2021 scored 0, not 6, which makes the first line 9.95. No 2026 pick is. The model
  was fitted with the same mistake in it.
- **The kicker list is whoever kicked that week**, which nobody knows for certain beforehand. One pick, Johnny Hekker in
  2018, is a punter who filled in.
- **Two drafted kickers counted as undrafted.** Michael Badgley is "Mike" in one source (2019 and 2024). Eddy Piñeiro
  lost his ñ when names were compared (2026), and was our "undrafted" pick in 3 of the 15 weeks.
- **Two checks were one-offs with no code kept:** points allowed against Sleeper (241 of 242 team games), and the
  default kicking points against Sleeper's (459 of 459 lines). Both used weeks 1 to 8 of 2025, from Sleeper's public
  weekly stats.

## Decided after seeing 2026: build it, and claim less

Decided by the owner on December 25, 2026, **after** the result above was read. **The bar is still missed.** Kickers
and defenses are built anyway, on a smaller claim.

**What the site may say:** our defense order predicted scores better than recent points did, both in 2018 to 2025 and
in 2026. **What else it may say**, by an owner decision later the same day: that our defense pick led the drafted ones by 1.9 points a
week from 2018 to 2025, but only next to the 1.5 it trailed them by in 2026, through week 15. Both are `streamers-v1`'s, and it
picked from the defenses nobody drafted. **What it may never say:** either of those without the other, or that our kicker picks beat
drafted ones.

The claim is the correlation, over every team and week, between an order and the points that followed. Recent points
are the same weighted average of past games the model uses. The range is the middle 95% over weeks drawn again and
again.

| | Games | Our order | Recent points | Better by | 95% range |
|---|---:|---:|---:|---:|---:|
| Defenses, 2018 to 2025 | 3,998 | .279 | .116 | **+.162** | +.128 to +.200 |
| Defenses, 2026 | 448 | .285 | .086 | **+.199** | +.115 to +.277 |
| Kickers, 2018 to 2025 | 3,998 | .166 | .096 | +.070 | +.044 to +.096 |
| Kickers, 2026 | 448 | .090 | .082 | +.009 | −.101 to +.120 |

**Kickers are close to a coin flip, and the site says so.** Their order was better through 2025, but in 2026 it was
level with recent points, and .09 predicts almost nothing.

These are the numbers of the model that was graded, `streamers-v1`, mistakes included.

## The model before this one: `streamers-v2`

`streamers-v3` keeps its method, its settings and its fixes. A game that kicked off under it keeps the projection it made.

**It has not been graded on a season it had not seen, and none is left before 2027.** It is the same method and the same
two settings, with the mistakes above put right, fitted on 2015 to 2025 only. Nothing was chosen again. The report is
[`refit-2025.md`](streamers/refit-2025.md), from `./scripts/backtest.sh streamers-refit`.

- **Wind nobody recorded** now counts as the outdoor average, 8.2 miles an hour, and not as calm: 178 games, 2014 to 2025.
- **A touchdown an offense scores on its own fumble** no longer counts for its defense: 26 of them.
- **A kick by a punter or somebody else filling in** is no longer a kicker's game: 19 of them.
- **Michael Badgley (2019) and Eddy Piñeiro** are found under both spellings. Badgley in 2024 and Tyler Bass in 2025 really did not
  kick, so their absence was right.
- **Not fixed: 2026's draft lists still run past the opener.** Only the comparison with drafted ones used them, and
  nothing in the application does.

This moved very little. For 2025 the two versions' projections correlate at 1.000 for defenses and .999 for kickers, and the
furthest apart is 0.19 points. That compares two models and says nothing about how right either is.

**What is stored is what it was fitted on.** The application builds a team's form from its own database, and the fit read
nflverse's files. Compared once, with no code kept, over 3,680 team games and 3,677 kicker games since 2020: every kicker game is the same, and
so is every defensive stat, except the sacks in one game. The sacks a team gave up differ by at most 1 in 61 games, where nflverse credits one
to a team and no player. The largest effect on a projected defense was 0.07 points.

**What a member should know:**

- The weeks in the claim used the closing line and the wind that was measured. A day ahead, both can still move. The live wind
  is the forecast's highest over the game, where the fit had one reading.
- A roof that opens counts as closed until somebody says otherwise: it was in 407 of 469 regular-season games since 2015
  (nflverse's `games.csv`).
- Weeks without a line are projected as an average game for that opponent and form.
- We don't store how often a defense is rostered. Kickers have it.

## The test for 2027, written December 25, 2026

**In 2027 our defense order has to predict scores better than the opponent's expected points alone. If it doesn't, we
switch to the betting line.** Owner decision. The rest is fixed now, before any 2027 game, and is not changed after the
first kickoff.

- **What is graded:** the projections production stored before each game, `defense_week_projection`, for weeks 1 to 17 of
  2027. Both orders come from the same row, so they know the same things: ours is the projected points in Sleeper's
  default scoring, and the line's is `opponent_points`, fewest first. A row with no line is left out of both.
- **How:** the correlation of each with the points that followed, as in the table above.
- **The decision:** if ours is higher, we keep the model. Level to three decimals or lower, we switch. There is no
  margin, and the 95% range is reported but does not decide.
- **The model:** `streamers-v3`, as committed in `e1f4acf` (it was `streamers-v2`, `30aea67`, until later the same day). If a new fit replaces it before the season, its id goes here
  before the first kickoff. If one replaces it during the season, the test still grades the model in use at that
  kickoff, on the same games.
- **If fewer than 90% of the team games are stored with a line,** both orders are worked out from nflverse's files and
  closing lines instead, with the same model.
- **It is read once,** after week 17's last game, and published here whichever way it goes. No command does this yet.
- **What switching means:** defenses are listed by the points the line expects of the opponent, fewest first. Their
  projected points are fitted again on that one number, so lineups still have some, and the site stops crediting our
  order.
- **Kickers** have no bar. The same comparison, with their own team's expected points, is reported next to it.

**What to expect.** The table is the method before `streamers-v3`. With `streamers-v3`'s four factors, 2018 to 2025 together is
.285, against .274 for the line fitted the same way. This is a closer race than the one against recent points, and one season can go either way by luck.
Measured once on December 25, 2026, with no code kept, each season projected from the ones before it:

| | Our order | The line alone | |
|---|---:|---:|---|
| 2018 | .278 | .288 | behind |
| 2019 | .295 | .271 | ahead |
| 2020 | .256 | .265 | behind |
| 2021 | .283 | .270 | ahead |
| 2022 | .191 | .183 | ahead |
| 2023 | .242 | .249 | behind |
| 2024 | .364 | .348 | ahead |
| 2025 | .285 | .281 | ahead |
| 2018 to 2025 together | .279 | .270 | ahead |
| 2026, from [`test-2026.md`](streamers/test-2026.md) | .285 | .304 | behind |

Drawing 17 weeks at random from 2018 to 2025, ours came out ahead 3 times in 4. So even if the model is as good as it was
then, there is about a 1 in 4 chance of switching. That costs little, because the two are nearly level, and the line is
simpler.

### Save the draft lists before the first kickoff

They do not decide the test. They are the only way to say later how the drafted defenses did, and they can't be had
afterwards: Fantasy Football Calculator shows about the last week of drafts, which is how 2026's ran past the opener. On
December 25, 2026 it had nothing for 2027 yet (HTTP 400).

On the day of the first game, before it kicks off, from the checkout:

```bash
season=2027
dir=.cache/streamers; mkdir -p "$dir"
for format in standard half-ppr ppr; do for position in DEF PK; do
  file="$dir/adp_${format}_${position}_$season.json"
  curl -fsS -o "$file" "https://fantasyfootballcalculator.com/api/v1/adp/$format?teams=12&year=$season&position=$position" \
    && python3 -c 'import json,sys; m=json.load(open(sys.argv[1])); print(sys.argv[1], len(m["players"]), m["meta"]["start_date"], m["meta"]["end_date"])' "$file"
done; done
shasum -a 256 "$dir"/adp_*_"$season".json
```

1. Six lines have to print, and no end date may be after the day you run it.
2. Commit the six hashes and dates to this section the same day. That is what shows they were not fetched later.
3. Copy the files somewhere that is backed up. `.cache/` is not in git, and the backtest reads what is there and never
   downloads it again.

"Drafted" then means what it meant above: the first 12 by average draft position over the three formats together.

## What the application stores, and what was missing

2026 has been read, so it can't grade a second version of anything here.

What the application already stored was measured on the way, and `V17` adds what was missing. On 2016 and
2025, the columns `player_game_stats` keeps, added up by team from the same file, match nflverse's own team totals for
sacks, interceptions, forced and recovered fumbles, blocked kicks, return touchdowns and every kicking total. What
was missing:

- touchdowns on recovered fumbles: 23 in 2016 and 20 in 2025, against 35 and 31 the table has;
- safeties credited to no player, in 11 team games in 2016 and 3 in 2025;
- yards allowed, which needs the yards lost on sacks;
- the distance of missed kicks, which Sleeper leagues can score one by one;
- everything before 2020. **`V17` does not add it**: `games` starts in 2020, and only the fit needs 2015 to 2019, which it
  reads from the files.

Points allowed need no column: they come from the score, those touchdowns and the safeties. A stored league already
keeps its kicker and defense settings, in `leagues.unmodeled_scoring`.
