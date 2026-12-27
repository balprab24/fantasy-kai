# ESPN league import, phase 1: review, 2026-12-27

Branch `feat/leagues-espn` from `95b43a1`. It builds S4a of
[the S4 plan](https://github.com/balprab24/fantasy-kai/blob/docs/leagues-handoffs-and-s4-plan/docs/research/2026-10-30-s4-espn-plan.md)
with the owner's changes of 2026-12-27: kickers and defenses are scored, a private league comes in as a file its
member saves, and S4b is dropped. There is no ESPN cookie or password in the code, the database, the logs or the site.

**Two real leagues have been through it since**, the owner's own, on the same day. Their files stay on the owner's
machine: nothing from them is in this repository but counts. Both are private, 12 and 10 teams, and both use ESPN's
default PPR scoring, so they prove what a default league needs and leave the rest where it was.

## What two real leagues showed

**Our points against ESPN's.** Each file has every rostered player's actual stats and the points ESPN gave him. The
same stats were scored with the rules we mapped from the same file. "Matches" is within 0.1, and every match was exact.

| | Offense | Kickers | Defenses |
|---|---|---|---|
| Weeks 15 and 16, one week a line | 434 of 434 | 34 of 34 | 48 of 48 |
| Season totals, 2025 and 2026 | 592 of 594 | 47 of 49 | 61 of 62 |

63 of the weekly lines are empty and 0 on both sides, and a player on a team in both leagues is counted in both. A
defense's season was scored with the number of games ESPN counted in each band. The five that differ are three things:

- **A running back's 2025, 6 points short, in both leagues.** He recovered a fumble for a touchdown (63). We have no
  stat for it, and the league's page says so.
- **A kicker's 2025, 0.6 short, in both leagues.** He ran for 6 yards. ESPN pays anybody for those, and we score a
  kicker's kicks only. The page doesn't say so.
- **A defense's 2026, 2 points short.** It ran back a 2-point try (206). We have no stat for it, and the page says so.

**The same numbers in nflverse**, where ours come from: all 32 different defense games and every kicker's and player's
week agree, points and yards allowed included. When a defense scores on the offense, ESPN leaves those points out of what
the other defense allowed, as we do (one game: 27 scored, 21 allowed). ESPN counts a blocked kick as a miss, as we do.
Over a season two things differ: one runner's 2025 yards (383 against 388), and one touchdown that ESPN calls a fumble return
and nflverse special teams, 6 points either way.

**Everybody matched.** 334 roster spots with a player (198 different players) and 31 with a defense, none left over. Three
players are spelled differently here and are the same people.

**Slots, records and schedule.** Every slot in use is one of ours. The 22 records match the files, and match what each
league's own results add up to. Every team plays once in each regular-season week. Both leagues are in their playoffs,
which we don't store for either platform, so the page has nothing left to play and says so.

**Names.** The browser cut 11.0 MB to 18 KB and 9.3 MB to 16 KB. No first or last name, username or account id was
left. One team name was replaced. The backend's log had no name, account or league number in it.

### What it broke

1. **ESPN's answer is larger than we allowed.** Both files are over our 8 MB, so a public league like either would have been
   refused as "too large". The limit is 40 MB now, in the browser too. The server has 1.5 GB and stops when it runs out, so
   the answer is no longer held whole: it is read as it arrives. 40 reads of these files, 20 at once, went through with
   64 MB of memory.
2. **62 is not any 2-point conversion.** The clients say it is. In 147 real lines with a conversion, ESPN never sent it, while
   it always sent the other totals (41, 73). It is reported now and not scored.

### What it could not show

- **A tight end premium is still unproven** (rule 1 below). Neither league has one. The files do confirm that ESPN's position
  numbers and slot numbers are different lists, but the only prices by position in them are for a defense, which is 16 in both.
- **A two-week matchup.** Neither league has one, in the season or the playoffs.
- Any scoring but the default, a keeper league, a league that hasn't drafted, one by categories, one with other slots.
- A shutout, 1 to 6 or 46 and more points allowed, under 100 or 550 and more yards allowed, and a passer's 400 yards or
  a runner's or receiver's 200, in a single week.
- ESPN's own answer to us. The files were handed to our client by a server on the same machine.

## What was assumed

**Checked against ESPN's public pages on 2026-12-27**, so not assumed: all 32 defense ids (−16000 less the team's
number, with 14 as our `LA` and 28 as our `WAS`), a 401 for a private league, a 404 for one that isn't there, ids
past 2147483647 refused, and the 46 scoring items ESPN gives a new league.

ESPN publishes no list of what its numbers mean. The meanings come from two community clients, cwendt94/espn-api and
ffverse/ffscrapr. The two real leagues then settled most of them, as marked.

### Lineup slots

Confirmed by the slots ESPN lists for each real player, all but those for defenders, punters and coaches.

| ESPN's number | Taken as |
|---|---|
| 0 · 2 · 4 · 6 | QB · RB · WR · TE |
| 3 · 5 · 23 · 7 | RB/WR · WR/TE · RB/WR/TE · any of the four with QB |
| 16 · 17 · 20 · 21 | D/ST · K · bench · injured reserve |
| 1 · 8 to 15 · 18 · 19 · 24 · 25 | team QB · defenders · punter · head coach · edge rusher · rookie: reported, not modelled |

### Scoring items

"Confirmed" means that the number was tested on real one-week lines, against the stat it is made of or against nflverse,
and always agreed. The rest rest on the clients alone.

| What | Confirmed | Not seen in a real week |
|---|---|---|
| Passing, rushing, receiving | 3, 4, 20, 24, 25, 26, 41, 42, 43, 53, 72, 73 | 19 and 44, which agree with nflverse over a season |
| "Every N yards" | 5 to 10, 27 to 32, 47 to 52, each as 5, 10, 20, 25, 50 and 100 | none |
| Bonus for a game's yards | 17 (300 to 399), 37 and 56 (100 to 199) | 18 (400+), 38 and 57 (200+) |
| Kicking | 74 to 78, 80 to 88, 198 to 200, 202, 203, 214, 217 to 222 | 79 and 201, which agree over a season |
| Points allowed | 91, 92, 120 to 124, 187, 190 to 195 | 89 and 188 (0), 90 and 189 (1 to 6), 125 and 196 (46+) |
| Yards allowed | 127, 129 to 135 | 128 (under 100), 136 (550+) |
| Other defense | 94 to 97, 99, 100, 103, 104, 106 | 98 (safeties), which agrees over a season |
| Return touchdowns | 93, 105 | 101 and 102, which agree over a season |

Three of ESPN's 46 defaults are reported and not scored: 63 (a fumble recovered for a touchdown), 206 (a 2-point return) and
209 (a 1-point safety). So are the numbers that only have a name in `EspnStats`. One it has no name for is reported by its number.

### Rules

The real leagues confirm 5 as far as its touchdowns were scored, 6 for one-week matchups, 7, 9 for a points league, 12, and the
first half of 13. Nothing in them tests the others.

1. **`pointsOverrides` goes by position number, not lineup slot number.** The plan said slots. Here 3 is a receiver and
   4 a tight end; as slots, 4 is a receiver. Read the plan's way, a tight end premium would go to every receiver.
   ESPN's settings and ffscrapr both point to positions. **Still unproven: it needs a real league
   with a TE premium.**
2. A defense with no price of its own for an item gets the item's plain price.
3. "Every 25 yards" is scored yard by yard, so 24 yards earn most of a point. The league page says so.
4. "100 to 199" and "200+" become two thresholds that add up to the same points.
5. Kickoff, punt and blocked-kick touchdowns share one stat of ours, so they are scored when the league pays them alike
   and reported when it doesn't. The same goes for a defense's interception and fumble touchdowns.
6. `scoringPeriodId` is the current NFL week. `matchupPeriods` lists each matchup's weeks, and a matchup of two weeks
   is the same opponent in both.
7. A game with no `away` side is a bye.
8. `keeperCount` above 0 is a keeper league. ESPN has no dynasty setting that we know of.
9. Only `H2H_POINTS` and `TOTAL_SEASON_POINTS` are points leagues. Any other type imports without a ruleset, and says why.
10. A league that hasn't drafted still has a `roster` object for its teams. If not, it is refused as "It has no rosters."
11. A player on two rosters means a broken file, and it is refused.
12. ESPN's answer for a league fits in 40 MB. Measured: 11.0 MB with 12 teams, 9.3 MB with 10.
13. A member signed in to ESPN sees their private league at the address we link to, and an iPhone can save it from Share.

## Where it differs from the plan or the request

- **ESPN has its own routes**, `/api/v1/leagues/espn`, `/espn/preview`, `/espn/file` and `/espn/file/preview`. The
  existing `POST /api/v1/leagues` still takes Sleeper only.
- **A private league is a 403 from us**, with "This league is private". ESPN sends 401, but our site takes any 401 for an
  expired session.
- **A member can keep 50 leagues from files.** Nobody asked for this. A file can be made up, so without a limit one
  account could fill the database. Refreshing one they have is always allowed.
- **A league that came by link becomes a file league once its member uploads a file for it**, and stops syncing.

## Findings

The first two are fixed.

1. **One member could store any number of made-up leagues.** Now 50 (above), with a test.
2. **A test compared two JSON trees by Java type and failed on the first full run.** The same number was an int on one
   side and a long on the other. It compares the text now. The code under test was right.
3. **A league paid in bonuses and nothing else has no ruleset.** Ours needs at least one rate. Found while writing the
   tests and left as it is: such a league imports, and its page says why it isn't scored.

Eleven deliberate breaks, made in throwaway copies, were all caught by a test: a points-allowed edge moved by one, the
200-yard bonus paid twice, the last two-week matchup dropped, the Rams under ESPN's name, a 401 not told apart, a sync
allowed on a file league, the size cap missed for a body of unknown length, an override losing to the stored id, the
database's message reaching the log, a moved game not rewritten, and a preview that stores. So were three more after the real
leagues: 62 paid again, ESPN's answer held whole, and an answer cut off half way called "not JSON".

## The invariants

No points are stored, no index or migration is added, and no applied migration changed. `StatKey` and `StreamerStat`
still name every stat. Nothing new rounds a score. SQL is written out whole, with values bound. Every league statement
is filtered by the member. Nothing a ranking needs now depends on ESPN.

## With #148, #149 and #150 merged in

`feat/kai-games-injuries` (which holds #148) and `fix/keep-sleeper-ids` are merged into this branch. Git found one conflict, the
counts in `session-check.sh`. It missed one more, and the build caught it: the open game on Games named its players with
`spotName`, which needs to know the league's platform now. It had the position in the list there instead. The member's players carry
their league's platform since, and a test fails if it is ever a fixed word. On the page itself nothing changed: a player
we couldn't match has no team, so he was never in a game.

These pages were drawn before the new design, and it had already given them its colors. What was still old:

1. **The roster.** Each player had a bar and a gray label. He has his team's chip, his position in its color and a stat box,
   as on Rankings. The box goes by the league's own scoring, and the page says what the colors mean. A kicker or a defense
   gets a plain box, because those points have no bands. The whole row opens him. It is its own file now, with tests.
2. **A league under the pointer** on My Teams was lit in a color that can't be seen on the light page.
3. **The two links in the file steps** were 22px tall on a phone. They are 44px.
4. **The example in the link field** was cut off in the middle of a word on a phone.
5. **The Connect panel stuck to the top of the window** even when its steps were taller than the window, which could hide its button.
6. **A long team name** was cut off in Standings and Still to play on narrow phones.

Thirteen deliberate breaks to the roster and to the open game were all caught by a test. Two of them slipped past at first, so the tests
got a tight end and a player with 0 points.

## In a browser

A production build of the merged site against the merged backend, with an invented league of ten teams. A private league was brought
in from its file through the real API: its real name taken out, the team asked for, and no name or account id in what was sent. A
press in the middle of a row opened the player, and Escape gave the focus back. A newer file went in and its steps closed.
Games, Injuries, Rankings and the kickers and defenses page all knew the league. With team needs down, the roster still showed.

In both themes every text is 4.5 to 1 or better against its ground. Nothing was wider than the screen, and the league page was
checked down to 320. Everything a phone taps on these pages was at least 44px, but for the credits, and the console was clean. ESPN was never asked: its answer for the link, "private", was made up in the
browser, and the link's own path is covered by the API and client tests.

The two real files went through these pages at 1440 and 390 before the merge: the right place in the league, nobody unmatched, no name or
account id in what was sent, a clean console. No picture was taken of them. Everybody and every team below is made up, but for the NFL players.

| | 1710 by 951 | 1280 by 720 | 390 by 844 |
|---|---|---|---|
| My Teams | [dark](2026-12-27-leagues-espn/1-my-teams-1710x951-dark.webp) · [light](2026-12-27-leagues-espn/1-my-teams-1710x951-light.webp) | [dark](2026-12-27-leagues-espn/1-my-teams-1280x720-dark.webp) · [light](2026-12-27-leagues-espn/1-my-teams-1280x720-light.webp) | [dark](2026-12-27-leagues-espn/1-my-teams-390x844-dark.webp) · [light](2026-12-27-leagues-espn/1-my-teams-390x844-light.webp) |
| Connecting ESPN | [dark](2026-12-27-leagues-espn/2-connect-espn-1710x951-dark.webp) · [light](2026-12-27-leagues-espn/2-connect-espn-1710x951-light.webp) | [dark](2026-12-27-leagues-espn/2-connect-espn-1280x720-dark.webp) · [light](2026-12-27-leagues-espn/2-connect-espn-1280x720-light.webp) | [dark](2026-12-27-leagues-espn/2-connect-espn-390x844-dark.webp) · [light](2026-12-27-leagues-espn/2-connect-espn-390x844-light.webp) |
| A private league: the file steps | [dark](2026-12-27-leagues-espn/3-file-steps-1710x951-dark.webp) · [light](2026-12-27-leagues-espn/3-file-steps-1710x951-light.webp) | [dark](2026-12-27-leagues-espn/3-file-steps-1280x720-dark.webp) · [light](2026-12-27-leagues-espn/3-file-steps-1280x720-light.webp) | [dark](2026-12-27-leagues-espn/3-file-steps-390x844-dark.webp) · [light](2026-12-27-leagues-espn/3-file-steps-390x844-light.webp) |
| Which team is yours | [dark](2026-12-27-leagues-espn/4-pick-your-team-1710x951-dark.webp) · [light](2026-12-27-leagues-espn/4-pick-your-team-1710x951-light.webp) | [dark](2026-12-27-leagues-espn/4-pick-your-team-1280x720-dark.webp) · [light](2026-12-27-leagues-espn/4-pick-your-team-1280x720-light.webp) | [dark](2026-12-27-leagues-espn/4-pick-your-team-390x844-dark.webp) · [light](2026-12-27-leagues-espn/4-pick-your-team-390x844-light.webp) |
| The league | [dark](2026-12-27-leagues-espn/5-league-1710x951-dark.webp) · [light](2026-12-27-leagues-espn/5-league-1710x951-light.webp) | [dark](2026-12-27-leagues-espn/5-league-1280x720-dark.webp) · [light](2026-12-27-leagues-espn/5-league-1280x720-light.webp) | [dark](2026-12-27-leagues-espn/5-league-390x844-dark.webp) · [light](2026-12-27-leagues-espn/5-league-390x844-light.webp) |
| The league, the whole page | [dark](2026-12-27-leagues-espn/5-league-whole-1710x951-dark.webp) · [light](2026-12-27-leagues-espn/5-league-whole-1710x951-light.webp) | [dark](2026-12-27-leagues-espn/5-league-whole-1280x720-dark.webp) · [light](2026-12-27-leagues-espn/5-league-whole-1280x720-light.webp) | [dark](2026-12-27-leagues-espn/5-league-whole-390x844-dark.webp) · [light](2026-12-27-leagues-espn/5-league-whole-390x844-light.webp) |
| A new file | [dark](2026-12-27-leagues-espn/6-new-file-1710x951-dark.webp) · [light](2026-12-27-leagues-espn/6-new-file-1710x951-light.webp) | [dark](2026-12-27-leagues-espn/6-new-file-1280x720-dark.webp) · [light](2026-12-27-leagues-espn/6-new-file-1280x720-light.webp) | [dark](2026-12-27-leagues-espn/6-new-file-390x844-dark.webp) · [light](2026-12-27-leagues-espn/6-new-file-390x844-light.webp) |

## Gates

```text
$ cd backend && ./mvnw -B clean verify
[INFO] Tests run: 1180, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS

$ cd frontend && npx tsc --noEmit && npm run lint && npm test && npm run build
types exit 0
lint exit 0
tests 583 · pass 583 · fail 0
build exit 0

$ ./scripts/session-check.sh
FAIL  migrations  19 file(s) on disk but 11 applied -- the database is behind or ahead
ok    tests 958 · endpoints 33 · backend 212 · frontend 168 · migrations 19
1 FAIL · 0 drift · 4 warn · 0 unknown
```

That is the run after the merges. On this branch alone, before the two real leagues, the backend passed on its third full run. The first failed on finding 2. The second had five errors, all in
`SchemaMigrationTests`: its new Postgres container refused the connection ("An error occurred while setting up the SSL
connection"). The site's build was running at the same time. The class passed in the first run and in the third, which
ran alone. The cause is not proven.

## What was not fixed, and why

- **Teams with the same record are listed by name**, on both platforms. ESPN breaks the tie on points scored, and did in both
  real leagues. So "You're 3rd" can be wrong for a member who is tied. Fixing it means storing each team's points, which is a
  migration and a change for Sleeper.
- **A kicker's rushing yards aren't scored**, and the page doesn't say so. It was 0.6 points, over one kicker's
  whole 2025.
- **A nickname can't be recognised.** The browser replaces a team name that has a member's first or last name in it. It
  can't know that "Big Mike's Team" is Michael's. It also replaces too much when a surname is an ordinary word.
- **A public league keeps its team names as ESPN shows them**, surnames included. Only files are cleaned, because a file is
  what the member's own browser sends.
- **The database doesn't refuse an ESPN credential.** `V11` left columns for one and forbids them for Sleeper only. Nothing
  writes them. Closing that needs a migration.
- **The trade deadline isn't stored** for ESPN, so the page shows none.
- **A database refusal while syncing a public league could still be logged with its row.** The parser checks every
  value first, so none is known. Only the file route also drops the cause.
- **The landing page still doesn't mention ESPN.** It wasn't in the request.
- **The backend tests start one more Spring context**, which adds to the slow shutdown in `development.md`.

- **My Teams is not the design's own "My team" page**: this week's lineup, what to do next, waivers and trades. That is step 4 of the
  build, after this is live. Only what is here already was brought up to date.
- **The league page asks for two more boards**, last season's under the league's scoring and under PPR, to know what a good week is.
  Rankings asks for the same two and they are kept, so a member who came from there pays nothing.
- **The rows on Kickers, defenses are still bars**, and light up under the pointer in the color that can't be seen on the light page
  (2 above). That page is #148's.

## The argument against this change

It is a lot of code resting on numbers ESPN has never explained. A wrong meaning doesn't fail: it scores quietly wrong, on the
page where a member decides whether to trust us. That has happened once already: 62 was wrong, and every test passed,
because the fixtures share the code's assumptions. Two leagues with the default scoring can't rule out another in a league with
its own rules. And ESPN can change or close the address without notice.

What limits it: anything unmapped is reported on the league's page, and for a league on ESPN's defaults our points are now
ESPN's own. What would prove it wrong: a league with custom scoring whose points on ESPN differ from ours for the same stats.
**A tight end premium is the one to find before trusting it for custom leagues.**
