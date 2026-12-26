# Advanced metrics: what helps, and for which question

December 26, 2026. Research only: no app code changed. The scripts and every result are in
[`research/advanced-metrics`](../../research/advanced-metrics/README.md).

**Short version.** How much a player is used is most of what advanced metrics can tell you. Of the new ones, only who is out or coming
back, age, draft pick and the opponent added anything, and they added little. Man and zone splits, first-read share, motion, contested
catches, blocking and the playoff schedule added nothing we could see.

- **Half PPR, 2015 to 2026.** Fitted through 2024, chosen on 2025. The pass mark was
  [committed](../../research/advanced-metrics/PASS-MARK.md) before 2026 was downloaded, and 2026 was read once.
- **2026 is used up. The next clean test is the 2027 season.** Anything changed from here on can't be proven on 2026.
- **Numbers in brackets are the 95% range.** If it includes zero, the gain could be luck.

## The first tests could not be run

**`kai-metrics-tests.zip` was not in Downloads or anywhere else we looked, only `kai-advanced-metrics.md`.** So the saved `.txt` files
were never compared. The tests were made again from that page instead:

| | Saved page | Made again |
|---|---|---|
| Player games | about 24,000 | 23,959 |
| All the role stats, this week: QB, RB, WR, TE | +1.3, +1.2, +1.3, +1.3% | +1.3, +1.1, +0.9, +1.0% |
| Pickups that hit, by last week's points | 15.0% | 14.4% |
| By usual points | 23.4% | 22.8% |
| **By points, role, age and draft pick** | **27.8%** | **24.8%** |
| Buy low: WR, TE, RB | +1.1, +1.0, +0.3 | +0.95, +1.30, +0.48 |
| Bust odds, safest and riskiest tenth | 9% and 45% | 10% and 44% |

**These don't match:** the 27.8%. Pickups by last week's expected points (19.0% there, 17.2% here). For receivers and tight ends: snaps
(+0.9% there, +0.6% here), targets and air yards (+0.7 to +0.8%, and +0.1 to +0.5%) and first downs (+0.3 to +0.4%, and 0). Role's help
with 20-point games (0.7% there, 0.2% here). The pickup number depends on how
the model is fitted: 30 ways gave 24.9% to 29.5%.

## 1. Who to start this week

**Use: role, who is out or coming back, and the points an opponent allows his position.**

- **Role** (snaps, expected points, targets) makes the typical miss 1.19% smaller (0.94 to 1.44), in 7 of 7 seasons. The site has it.
- **Teammates out and coming back, age, draft pick and the opponent** together take off 0.46% more (0.34 to 0.57). Passed on 2026:
  0.53% (0.30 to 0.78).
- **That is small.** On 2026 the typical miss went from 6.91 points to 6.87. Of two players within 2 usual points, the better one was
  picked 58.3% of the time instead of 57.9%, which could be luck. Tight ends got no better.
- **When a fifth of a team's carries is newly freed, its other backs score 1.7 over their usual.** With nobody newly out they score 0.75
  under. Receivers, for a fifth of the targets, go from 0.64 under to 0.9 over. The site already does this for the next back and for a lost quarterback, not for receivers.
- **Age and draft pick did nothing for starts in 2026** (+0.05%, -0.10 to +0.22).
- **The opponent mostly helps with quarterbacks.** `week-signals-v2` tried something close and dropped it, by average miss. It has to
  pass the repo's own test before it ships.

## 2. Who to pick up

**Use: points and role together, then age, draft pick and who is out.** It clearly beats chasing last week's points. It only just beats
usual points, and it isn't proven to beat taking the most rostered player who is still free.

**What broke in the first test:** most of those pickups weren't available. Of the full model's ten a week, 67% were already on at least half of
Sleeper teams. Everything below counts only players on under half of teams before that week's games. Sleeper has that from 2020.

| Top five free players a week, points a week over the next three | 2020 to 2025 | 2026 |
|---|---:|---:|
| By last week's points | 5.97 | 4.88 |
| The most rostered of them | 6.35 | 5.53 |
| By usual points | 6.32 | 5.16 |
| By points and role | 6.70 | 6.22 |
| **And age, draft pick, teammates** | **6.82** | **6.25** |

- **Against last week's points: +0.85 a week (0.29 to 1.41), and +1.37 in 2026 (0.07 to 2.72).** Both marks passed.
- **Age and draft pick are real but small.** They make every free player's number better, 0.39% (0.13 to 0.66), and 0.76% in 2026 (0.19 to
  1.29). They hardly change the top five: +0.11 a week with teammates (-0.11 to +0.37), and +0.03 in 2026.
- **Role held at every cutoff** (under 60%, 30% and 10% of teams), for backs, receivers and tight ends, and in 5 of 6 seasons against last
  week's points. 2020 was even. Only 2022 is clear on its own: one season is few games.
- **Who is out is worth three times as much on Friday as on Tuesday** (0.81% against 0.26%), because Tuesday doesn't have the injury report.

### Against two harder rivals

Added later on December 26, 2026, on seasons through 2025 only. "The list" is points, role, age, draft pick and teammates. Points a week
over the next three games, free players only, 2020 to 2025, weeks 2 to 13:

| Picks a week | The list | Usual points | The list by | Most rostered still free | The list by |
|---|---:|---:|---:|---:|---:|
| Top 3 | 7.21 | 6.41 | +0.80 (0.08 to 1.51) | 6.32 | +0.89 (-0.07 to +1.80) |
| **Top 5** | **6.82** | 6.32 | **+0.50 (0.02 to 0.98)** | 6.35 | **+0.47 (-0.22 to +1.14)** |
| Top 10 | 6.57 | 6.06 | +0.51 (0.18 to 0.83) | 6.20 | +0.37 (-0.06 to +0.81) |

- **About half a point a week, not over a point.** That is against either rival. Last week's points was the easy one to beat.
- **Usual points: ahead, only just.** The list won 5 of 6 seasons and 61% of weeks. Half of its five picks are the same players.
- **Most rostered: ahead, not proven.** It won 4 of 6 seasons and 58% of weeks. Only a fifth of the picks are the same.
- **2020 went the other way**, by 0.68 and 0.80.
- **It leads most among players hardly anybody has.** On under 10% of teams it is ahead by 0.81 (0.39 to 1.27) and 1.39 (0.81 to 1.95).
- **By position, top 3 a week:** backs +1.07 on usual points (0.43 to 1.70), tight ends +0.58 (0.07 to 1.16), receivers +0.26 (-0.31 to
  +0.85). On the most rostered, no position is proven.
- **These leads may be a little flattering.** The list's pieces were chosen on some of the same seasons.
- **2018 and 2019 can't be tested properly.** Sleeper has no numbers for them, so there is no most rostered player to compare with, and who was
  free has to be guessed. By that guess the list beat usual points by 0.42 (-0.41 to +1.28): ahead in 2018, behind in 2019. Only 71%
  of the list's picks were really free when the same guess was tried on 2020 to 2025, so don't lean on it.

Each range redraws the players, then the weeks, and shows the wider one.
[Every number](../../research/advanced-metrics/out/rivals.txt).

### Where the roster numbers come from

- **They are Sleeper's own.** `api.sleeper.app/players/nfl/research/regular/{season}/{week}` gives the percent of Sleeper teams that have each player,
  one number a player a week. It is free and needs no account. All of ours were downloaded on December 26, 2026.
- **Past seasons go back to 2020.** Every week of 2018 and 2019 comes back empty.
- **Sleeper doesn't document it.** Its [public API page](https://docs.sleeper.com/) doesn't mention it. So nothing says which leagues are
  counted, what time of the week the number is from, or whether old weeks are ever changed.

**Were they known before each week's games? Almost entirely, by our own check. Sleeper doesn't say so.** If a week's number were taken after its
games, it would already show that week's surprises:

| Players on under 30% of teams | Players' games | Change into that week's number | Change into the next week's |
|---|---:|---:|---:|
| Scored 18 or more, with nothing beforehand to add him for | 28 | +0.6 | +16.1 |
| Scored 12 to 18, the same | 105 | +0.9 | +8.7 |
| Scored under 5, the same | 2,225 | -0.5 | -0.1 |

- **The surprise shows up a week later,** so the number is from before the games. Puka Nacua was at 9.9% for week 1 of 2023 and 80.6% for week 2.
- **A small part could still be late.** Good games rose 1.3 points more than bad ones in their own week (0.2 to 2.7). That can be news we didn't
  see, or a few teams adding him after the game.
- **It wouldn't change the answer.** With the number from a week earlier, which no later game could have touched, the list is ahead of usual
  points by 0.68 (0.14 to 1.24) and of the most rostered by 1.52 (0.76 to 2.27). The second is too kind, because that rival is a week out of
  date.
- **What we can't check is whether Sleeper changed old weeks afterwards.** The site has saved its own copy every day since December 2026
  (`player_day`), so the 2027 test won't depend on this.

"Nothing beforehand" means under 5 points the week before, no teammate newly out and no more snaps than usual.
[Every number](../../research/advanced-metrics/out/sleeper_when.txt).

## 3. Who to trade for or away

**Show as a fact, for receivers: his chances were worth more than he scored. Nothing here goes in a number.**

- **Buy low works for receivers.** With the same points so far, the unlucky half scored 0.94 a game more afterwards (0.50 to 1.40), in 11 of 11
  seasons, and 2.54 more in 2026 (1.31 to 3.87). It holds from 5 points a game to 12, and fades after week 10.
- **Tight ends and backs are weaker**: +1.38 (0.65 to 2.20) and +0.61 (0.07 to 1.18) before 2026, then -0.17 and +0.36 in it. Neither 2026
  number could be told from zero.
- **Most of it isn't luck. He was simply better or used more than his points so far.** With last season's points known too, it falls to
  +0.32 for receivers (-0.10 to +0.79). With his role known, it is gone.
- **It may already be in the price.** For receivers on 80% of teams or more it was +0.19 (-0.60 to +0.91) from 2020 to 2025, then +1.67 in 2026
  (0.13 to 3.23).
- **Role missed its mark**: 2.30% in 2026, but the range runs from -0.33 to +4.84.
- **Touchdowns over expected missed**: chosen on earlier seasons (+0.43%), then 0.92% worse in 2026.
- **The fantasy playoff schedule doesn't help** (-0.28%, -0.95 to +0.34), nor does the schedule for the next three games or the rest of the
  season.

## 4. Who is risky

**Show the odds of a bust as a fact. The gain is steady, but it missed the mark in 2026.**

- **Role makes the odds of under 5 points 1.8% better** (Brier score, 1.2 to 2.4), better in all eight seasons. In 2026, 1.51% (-0.27 to
  +3.49): enough, but the range touches zero, so it missed.
- **The odds are honest.** In 2026, by fifth, they said 10, 16, 22, 29 and 42%, and 11, 17, 22, 30 and 39% happened.
- **It works for players with 5 to 12 usual points and not above,** counting a bust there as under half his usual. For 12 to 16 it can't be told from zero, and over 16 role makes the odds
  worse. Show it only up to 12.
- **It holds at under 3 and under 7 points**, and for quarterbacks, backs and receivers. For tight ends it isn't proven.
- **Nothing finds 20-point games** (+0.2%, -0.2 to +0.7), and his own ups and downs add nothing once role is in.

## Every metric

**Percent smaller typical miss, 95% range in brackets. Bold means it passed the rule and the range is above zero.** The first six rows and the
line are added to points alone. The rest are added to points, line and role, which is why most are zero. Empty means it doesn't apply.
Risk is the miss on the odds of under 5 points, so it is about half the size of the Brier numbers above.

| Metric | Helps with | Start | Pick up | Trade | Risk | Verdict |
|---|---|---|---|---|---|---|
| Role, all together | Start, pick up | **+1.19 (+0.94 to +1.44)** | **+3.33 (+2.65 to +3.97)** | +0.22 (-0.75 to +1.21) | **+0.86 (+0.61 to +1.13)** | **Use in the number** for start (it is) and pick up. Not proven for trades |
| Snap share and its last two games | Start, pick up, risk | **+0.97 (+0.74 to +1.18)** | **+2.00 (+1.46 to +2.52)** | +0.46 (-0.08 to +1.02) | **+0.77 (+0.55 to +1.00)** | **Use in the number** |
| Expected points | Start, pick up, risk | **+0.38 (+0.25 to +0.51)** | **+1.27 (+0.93 to +1.59)** | -0.23 (-0.71 to +0.25) | **+0.35 (+0.24 to +0.45)** | **Use in the number** |
| Target share | Start, pick up, risk | **+0.25 (+0.17 to +0.35)** | **+0.88 (+0.42 to +1.31)** | +0.43 (-0.10 to +0.94) | **+0.27 (+0.14 to +0.40)** | **Use in the number** for pick up. For start the others cover it |
| Air yards share | Pick up, a little | **+0.08 (+0.03 to +0.14)** | **+0.33 (+0.03 to +0.62)** | -0.09 (-0.33 to +0.12) | +0.01 (-0.05 to +0.07) | Skip: the others cover it |
| Carry share | None proven | +0.06 (-0.01 to +0.13) | +0.31 (-0.04 to +0.63) | +0.10 (-0.44 to +0.67) | +0.05 (-0.01 to +0.10) | Skip |
| Betting line | Start, risk | **+0.30 (+0.19 to +0.42)** |  |  | **+0.22 (+0.08 to +0.36)** | **Use in the number** (it is) |
| Teammates out and coming back | Start, pick up, risk | **+0.27 (+0.18 to +0.35)** | **+0.81 (+0.58 to +1.04)** | -0.11 (-0.35 to +0.12) | **+0.15 (+0.05 to +0.26)** | **Use in the number** for start |
| Teammates out and back, as known Tuesday | Pick up | +0.02 (-0.02 to +0.07) | **+0.26 (+0.08 to +0.42)** | +0.06 (-0.21 to +0.35) | +0.04 (-0.04 to +0.13) | **Use in the number** for pick up |
| Age and draft pick | Pick up, start a little | **+0.14 (+0.05 to +0.22)** | **+0.39 (+0.13 to +0.66)** | +0.34 (-0.21 to +0.92) | +0.03 (-0.04 to +0.10) | **Use in the number** for pick up. Skip for start: +0.05% in 2026 |
| Points the opponent allows, adjusted | Start, mostly quarterbacks | **+0.12 (+0.06 to +0.19)** | +0.02 (-0.01 to +0.04) | -0.04 (-0.11 to +0.03) | +0.06 (-0.02 to +0.13) | **Use in the number** for start, if the repo's own test agrees |
| Opponent EPA | Start, risk | **+0.06 (+0.01 to +0.11)** |  |  | **+0.06 (+0.00 to +0.13)** | Skip: points allowed covers it |
| Expected less actual points | Trade: receivers | in already | -0.02 (-0.14 to +0.11) | in already | in already | Show as a fact (see question 3) |
| Touchdowns over expected | Trade, until 2026 | +0.01 (-0.01 to +0.03) | +0.12 (-0.02 to +0.26) | **+0.43 (+0.01 to +0.82)** | +0.07 (-0.01 to +0.14) | Skip: it went the wrong way in 2026 |
| His own EPA | Risk, a little | in already | +0.00 (-0.06 to +0.07) | +0.42 (-0.12 to +0.86) | +0.09 (-0.00 to +0.18) | Skip beyond where it already is |
| First downs a play | Risk | -0.02 (-0.04 to +0.01) | -0.02 (-0.09 to +0.04) | +0.15 (-0.35 to +0.61) | **+0.09 (+0.01 to +0.16)** | Skip: not seen in 2026 |
| Catchable target rate | Risk, maybe trade | -0.01 (-0.04 to +0.01) | -0.02 (-0.08 to +0.03) | +0.49 (-0.12 to +1.08) | **+0.10 (+0.04 to +0.16)** | Show as a fact: three seasons only |
| Interception-worthy throws | None proven | +0.13 (-0.02 to +0.28) |  | -1.30 (-2.98 to +0.17) | -0.17 (-0.43 to +0.16) | Skip |
| First-read share | None | +0.01 (-0.04 to +0.05) | -0.06 (-0.14 to +0.02) | +0.12 (-0.54 to +0.76) | -0.05 (-0.14 to +0.03) | Skip |
| Designed targets | None | +0.03 (-0.03 to +0.09) | -0.12 (-0.30 to +0.05) | -0.03 (-0.79 to +0.75) | -0.07 (-0.17 to +0.04) | Skip |
| Contested targets | None | +0.01 (-0.04 to +0.05) | +0.03 (-0.05 to +0.10) | +0.17 (-0.13 to +0.48) | -0.16 (-0.28 to -0.07) | Skip |
| Contested catch rate | None | -0.02 (-0.05 to +0.00) | -0.08 (-0.17 to +0.00) | -0.92 (-2.37 to +0.36) | -0.20 (-0.45 to +0.00) | Skip |
| Drop rate | None | -0.03 (-0.07 to +0.01) | -0.02 (-0.10 to +0.05) | -0.11 (-0.56 to +0.32) | +0.00 (-0.10 to +0.10) | Skip |
| Team motion rate | None | -0.02 (-0.12 to +0.09) | -0.07 (-0.20 to +0.04) | -0.62 (-1.17 to -0.05) | -0.20 (-0.36 to -0.07) | Skip |
| His targets on motion plays | None | +0.00 (-0.10 to +0.12) | -0.26 (-0.48 to -0.06) | +0.13 (-0.90 to +1.17) | -0.06 (-0.15 to +0.02) | Skip |
| Screen share | None | +0.01 (-0.06 to +0.08) | -0.08 (-0.25 to +0.09) | +0.23 (-0.58 to +1.02) | -0.06 (-0.16 to +0.04) | Skip |
| Play-action share | None | -0.01 (-0.05 to +0.04) | +0.07 (-0.13 to +0.25) | -0.56 (-1.08 to -0.06) | -0.22 (-0.37 to -0.08) | Skip |
| Light boxes | None | -0.31 (-0.56 to -0.08) | -0.00 (-0.12 to +0.09) | -1.99 (-3.50 to -0.59) | -0.06 (-0.23 to +0.12) | Skip |
| Man and zone split, on its own | None | -0.02 (-0.06 to +0.01) | +0.05 (-0.05 to +0.15) | -0.06 (-0.71 to +0.64) | -0.01 (-0.11 to +0.08) | Skip |
| Man and zone split x this opponent's man rate | None | -0.02 (-0.07 to +0.02) | -0.01 (-0.02 to +0.01) | -0.03 (-0.14 to +0.07) | -0.03 (-0.10 to +0.02) | Skip |
| Route share | Pick up, a little | -0.00 (-0.03 to +0.03) | **+0.11 (+0.04 to +0.18)** | -0.11 (-0.35 to +0.11) | -0.01 (-0.05 to +0.02) | Skip: out only after the season |
| Targets per route run | None | -0.01 (-0.02 to +0.01) | +0.00 (-0.02 to +0.03) | +0.16 (-0.18 to +0.49) | +0.01 (-0.02 to +0.04) | Skip |
| Yards per route run | Trade | **+0.04 (+0.00 to +0.07)** | -0.00 (-0.04 to +0.04) | **+0.66 (+0.05 to +1.24)** | **+0.08 (+0.00 to +0.15)** | Skip: out only after the season |
| Pass rush against blocking | None | -0.01 (-0.04 to +0.01) | -0.02 (-0.10 to +0.07) | -1.33 (-1.92 to -0.75) | -0.06 (-0.12 to +0.00) | Skip |
| Run blocking against the front | None | -0.02 (-0.04 to +0.00) |  |  | +0.04 (-0.01 to +0.09) | Skip |
| Yards before contact | None | -0.01 (-0.02 to +0.01) | +0.03 (-0.06 to +0.12) | -0.78 (-2.19 to +0.49) | +0.05 (-0.03 to +0.13) | Skip |
| Yards after contact, broken tackles | None | +0.01 (-0.07 to +0.08) | +0.22 (-0.25 to +0.67) | -0.30 (-0.96 to +0.30) | +0.05 (-0.11 to +0.20) | Skip |
| Rush yards over expected | None | -0.04 (-0.11 to +0.04) | -0.09 (-0.72 to +0.49) | -0.05 (-1.15 to +0.91) | -0.12 (-0.29 to +0.05) | Skip |
| Yards after catch over expected | None proven | +0.04 (-0.00 to +0.07) | -0.04 (-0.10 to +0.02) | +0.20 (-0.19 to +0.57) | -0.00 (-0.05 to +0.05) | Skip |
| Separation and cushion | None | -0.02 (-0.04 to +0.00) | -0.03 (-0.08 to +0.03) | -0.14 (-0.80 to +0.46) | -0.06 (-0.11 to +0.00) | Skip |
| End zone targets | None proven | +0.01 (-0.04 to +0.05) | +0.05 (-0.05 to +0.16) | -0.44 (-0.84 to -0.06) | +0.05 (-0.02 to +0.11) | Skip |
| Goal line carries | None proven | -0.03 (-0.08 to +0.02) | +0.09 (-0.13 to +0.33) | -0.40 (-0.92 to +0.11) | -0.09 (-0.21 to +0.01) | Skip |
| High-value touches | None | -0.01 (-0.04 to +0.02) | **+0.04 (+0.01 to +0.07)** | -0.24 (-0.56 to +0.07) | -0.03 (-0.07 to +0.02) | Skip |
| Third down and two-minute targets | None | +0.01 (-0.02 to +0.05) | +0.05 (-0.02 to +0.10) | -0.01 (-0.34 to +0.33) | -0.00 (-0.04 to +0.04) | Skip |
| Deep targets | None | -0.01 (-0.04 to +0.02) | -0.03 (-0.10 to +0.04) | -0.04 (-0.29 to +0.22) | -0.01 (-0.07 to +0.05) | Skip |
| Air yards that fell incomplete | None | +0.00 (-0.02 to +0.02) | -0.11 (-0.22 to +0.00) | +0.16 (-0.19 to +0.51) | +0.03 (-0.08 to +0.12) | Skip |
| Long touchdowns | None | -0.02 (-0.05 to +0.01) | +0.00 (-0.02 to +0.03) | -0.09 (-0.26 to +0.09) | -0.03 (-0.06 to +0.01) | Skip |
| Work in blowouts | None | -0.03 (-0.06 to -0.00) | -0.00 (-0.15 to +0.13) | -0.33 (-0.66 to -0.02) | -0.01 (-0.05 to +0.03) | Skip |
| Scrambles and designed runs | None | -0.04 (-0.11 to +0.02) |  | -0.35 (-1.05 to +0.34) | -0.07 (-0.27 to +0.12) | Skip |
| Team pass rate over expected | None | +0.01 (-0.01 to +0.04) | +0.03 (-0.05 to +0.10) | -0.27 (-0.54 to -0.02) | +0.02 (-0.02 to +0.07) | Skip |
| Team pace and plays | None | -0.00 (-0.03 to +0.02) | +0.05 (-0.01 to +0.11) | -0.49 (-0.82 to -0.16) | -0.02 (-0.08 to +0.03) | Skip |
| Opponent's pace and pass rate faced | None | -0.02 (-0.09 to +0.05) |  |  | -0.05 (-0.12 to +0.03) | Skip |
| Point spread | None | +0.00 (-0.01 to +0.02) |  |  | +0.02 (-0.04 to +0.08) | Skip: the line covers it |
| Home | None | +0.01 (-0.02 to +0.03) |  |  | -0.02 (-0.05 to +0.02) | Skip |
| Short week or extra rest | None | +0.00 (-0.03 to +0.03) |  |  | -0.01 (-0.06 to +0.03) | Skip |
| Ups and downs | None | -0.01 (-0.05 to +0.02) | -0.02 (-0.09 to +0.04) | -0.15 (-0.54 to +0.23) | +0.02 (-0.07 to +0.10) | Skip: role says it better |
| Schedule: next three games | None |  | +0.02 (-0.03 to +0.06) | -0.13 (-0.22 to -0.03) |  | Skip |
| Schedule: rest of season | None |  | +0.00 (-0.03 to +0.04) | -0.18 (-0.37 to +0.02) |  | Skip |
| Schedule: fantasy playoffs | None |  | -0.03 (-0.05 to +0.00) | -0.15 (-0.33 to +0.03) |  | Skip |

**Not made again, from the saved page:** his history against a team or against top defenses, and the opponent's best corner. All were zero.
Skip them.

## Where the new metrics come from

| Metric | Source | Free | License | Out before kickoff |
|---|---|---|---|---|
| Man and zone splits, route share, targets and yards per route | nflverse participation: tracking to 2022, FTN Data since 2023 | Yes | CC BY-SA 4.0 since 2023 | **No.** Since 2023 it comes [after the season](https://cran.csail.mit.edu/web/packages/nflreadr/news/news.html); 2025's file is from February 2026 |
| First-read share, motion, contested, catchable, drops, designed, screens, light boxes | [FTN charting](https://search.r-project.org/CRAN/refmans/nflreadr/html/load_ftn_charting.html), by nflverse, since 2022 | Yes | CC BY-SA 4.0, credit "FTN Data via nflverse" | Yes, within 48 hours of a game. That can be after Tuesday's waivers |
| Pass rush and blocking, yards before and after contact, broken tackles | Pro Football Reference, by nflverse, since 2018 | Yes | **Not for us.** Its [data page](https://www.sports-reference.com/data_use.html) says no tools built on its data without permission | Yes, by [Tuesday evening](https://www.pro-football-reference.com/about/advanced_stats.htm) |
| Separation, cushion, yards over expected | NFL Next Gen Stats, by nflverse, since 2016 | Yes | nflverse shares it under CC BY 4.0. The NFL's [own terms](https://www.nfl.com/help/terms) are for personal use | Yes |
| Teammates out and coming back | nflverse injuries, rosters, snaps and targets | Yes | CC BY 4.0 | Yes. The final report is Friday for Sunday games |
| Playoff schedule, opponent, pace, pass rate, end zone and goal line work | nflverse schedules and play by play | Yes | CC BY 4.0 | Yes |
| Expected points | [ffopportunity](https://github.com/ffverse/ffopportunity) | Yes | CC BY-SA 4.0 | Yes |
| Rostered by how many teams | Sleeper, since 2020 | Yes | Free, not for commercial use | [Yes, by our own check](#where-the-roster-numbers-come-from) |

**Not tested, because no free source with a history was found:**

- **Routes and coverage during the season.** The Fantasy Points Data Suite was listed at
  [$200 for 2026](https://newsletter.fantasypoints.com/p/early-bird-discount-2026). FTN's own feed was listed at
  [$5,000](https://ftnfantasy.com/data). Neither price is a license to publish.
- **ESPN's open, catch and yards-after-catch scores, and its pass block win rate.** ESPN
  [explains the receiver scores](https://global.espn.com/nfl/story/_/id/34649390/espn-receiver-tracking-metrics-how-new-nfl-stats-work-open-catch-yac-scores);
  we found no download and no license.
- **Who was the man in motion, and which corner followed whom.** FTN's free file says only that somebody moved.
- **Player prop lines.** They cost money.

## The marks, and 2026

| Mark | 2026 | |
|---|---|---|
| 1. Start: teammates, age, pick, opponent | 0.53% (0.30 to 0.78) | **Passed** |
| 2a. Pick up: role | 2.68% (0.77 to 4.43), top five +1.37 a week | **Passed** |
| 2b. Pick up: teammates, age, pick | 1.11% (0.37 to 1.79) | **Passed** |
| 3a. Trade: role | 2.30% (-0.33 to 4.84) | Missed |
| 3b. Trade: touchdowns over expected | -0.92% (-2.22 to 0.39) | Missed |
| 3c. Buy low, receivers | +2.54 a game (1.31 to 3.87) | **Passed** |
| 4a. Risk: role | 1.51% (-0.27 to 3.49) | Missed |
| 4b. Risk: teammates, first downs | 0.57% (-0.27 to 1.56) | Missed |

## How many things were tried

- **About 670 numbers were looked at before 2026:** 254 single metrics (about 50 for each of five questions, counting the playoffs apart), 32
  tests of role's parts, 31 of metrics together, about 50 to make the first tests again, and about 300 cutoffs, positions, seasons and ways to
  fit.
- **Luck passes the rule 2 to 6% of the time.** Every metric was also dealt to the wrong players 25 times. So one to three of the 50 pass by
  luck on each question, and a bare pass with a range near zero means little.
- **The two harder rivals came after that:** 44 comparisons, on seasons through 2025. Nothing was changed because of them.
- **2026: 8 marks, read once.** With that many, one 95% range can miss by luck too.

## What could still be wrong

- **2026 wasn't perfectly fresh for role and the line.** The week signals tests had read them, so role was in the baseline of mark 1.
- **A mistake was found and fixed before 2026.** The weekly roster file is saved after the games, so it knew who was about to be hurt. A man now
  counts as out only by the injury report, or if the file had him off the active roster the week before. 2015's file is wrong all
  season, so it is left blank.
- **These fits are not the site's.** They are simple straight-line fits in Python. Anything that ships has to be fitted again in the repo's
  own backtest.
- **Rostered on Sleeper is an average.** Your league may be deeper.
- **FTN's charting starts in 2022,** so those metrics are graded on 2023 to 2025 only. A small gain there could have been missed.
- **ffopportunity's model learned from 2006 to 2020.** Buy low is smaller on the seasons after: +0.71 for receivers (0.09 to 1.36).

## The three best things to build

1. **A pickup list that ranks free players by points and role, with age, draft pick and who is out.** Over a point a week better than chasing
   last week's points in 2026, and about half a point better than usual points before that. Don't claim it beats the most rostered free
   player until 2027 says so. All the data is free.
2. **Teammates out and coming back, for receivers and tight ends as well as backs, in the week number.** Show who, and how much work he left. Small
   on average, big in the weeks it happens. Test the opponent for quarterbacks beside it.
3. **A buy-low note for receivers on the trade page:** for example "his chances were worth 14 a game and he scored 11." A fact beside his name, from
   week 3 to week 10, not a change to his number.

Next in line: the odds of a bust, up to 12 usual points. They were honest in 2026, but the gain wasn't proven.
