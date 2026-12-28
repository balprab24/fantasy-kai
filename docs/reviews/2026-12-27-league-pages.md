# League pages: review, 2026-12-27

Branch `feat/league-pages` from `feat/leagues-espn` at `5ffd750` (#147). My Teams opens on a league now, with a picker and four
views: League, Matchup, Roster, Waivers. The design is the owner's prototype. Its league is made up, and nothing of it is here.

**What was wrong.** A league's projections stopped the week before its playoffs, because nothing stored how long they last or
who is in them. So in week 15 or 16 every number on its page became a dash. A league now plays through its final: `V20` stores
its last week, which playoff games count for the title, and who has a week off. A league saved before `V20` works too. Its last
week is worked out from when its playoffs start and how many teams are in them, until it is synced or uploaded again.

## Where each old thing went

| It was on the league page | It is |
|---|---|
| Standings, and "You're 3rd of 12" | League: every team, with its record. The place is in the opened card, and in Settings |
| Every team's roster | League: press a team |
| Your roster, with expected points | Roster |
| Players we couldn't match | Roster and Waivers, under the list; the ones on every team, under League |
| Team needs | Roster, under "Do these next" |
| Still to play | Matchup, on the right |
| Scoring we don't have, "Not yours?", Remove | Settings |
| Sync, or Upload a new file | The top of every view |
| Connecting a league, and the list of leagues | "Add a league" (`/teams/add`). The picker is the list |

## What is not the prototype's

- **Trades are left out**, as the spec asks: no menu item, no "Offer", no trade in "Do these next".
- **"Expected" on Roster is left out.** The written spec names four columns and it isn't one, and we show it nowhere else.
- **"Expected" on Waivers says "this week"**, which is what the number is.
- **A team's letters are in the chip**, not a jersey number. We don't have numbers.
- **A quarterback's snaps are a dash.** The snaps come from the role signal, and that has no quarterbacks.
- **The line under the title** has its own row at 1280, because our header has three more buttons.
- **Team needs stays**, and the prototype has nothing like it.
- **K and D/ST are in the totals**, in one gray part of the bar. When one team's kicker can't be projected, kickers are left out
  of every team's total, and the page says so. Otherwise that team would rank low for something we don't know.

## What was checked

**The numbers.** One test asks all four pages and Rankings for the same players and compares: the same man has the same points
everywhere. Another adds up every lineup on every page, for eight kinds of league, against the total printed over it. Every
pickup shown is made for real, in the database, and the page asked again: the lineup rises by the number that was shown, in the week
that was named. Nobody on any team is ever suggested, including a player who might be the one we couldn't match on somebody's
roster. The search for the best pickup is compared with trying every free player, 600 times over.

**The seasons.** Regular season, playoffs, a week off, a two-week round, knocked out, finished, a superflex league, one without a
kicker, one of 32 teams, one saved by the version before, one whose playoffs we couldn't read, and one with no team chosen.
Also a week half played, one whose last game has begun, and a league where one team's kicker can't be projected.

**Tests that can fail.** 14 deliberate breaks in the backend and 32 in the site. All of the backend's were caught. Three of the
site's slipped past the first time; those tests were made stricter and catch them now. The owner's first four fixes had 15 and 22 more. Two
of the backend's got through at first: one test was missing, and one line turned out to do nothing and was taken out.

**In a browser.** A production build against the real backend, with invented leagues. Moves are tried, taken back, and still
there after a reload; a player opens over the page and Escape gives the focus back to his name; a league that isn't there, or a move that
can't be made any more, says so. The console was clean, and nothing was wider than the screen from 360 to 1710.

**Speed.** A league of 32 teams, the largest we take, with the server's memory and two processors: 0.1 to 0.2 seconds a page, and 0.7
for the first one after a restart. With one processor the slowest was 0.75, and 1.4 for the first after a restart.
**Measured on a Mac, whose processors are faster than the server's.** Look again after the deploy.

**The migration.** `V20` only adds. The version in production now (`95b43a1`) starts on a database that has it, and its league
pages answer, so going back needs no database work.

## What isn't known

- **Sleeper documents none of its playoff settings.** How long a round lasts (`playoff_round_type`), who has a week off, and a
  team's streak are read as other open projects read them. ESPN's name for a consolation game is the same. No real
  Sleeper league in its playoffs has been through this. Read wrongly, a league gets a week too many or too few, not a wrong point.
- **Standings within equal records** go by points scored, which is both platforms' usual rule. A league that chose another
  rule, or has divisions, can be placed differently on its own site.
- **How often we are right.** "+2.1 in week 17" is the difference between two projections. It says nothing of how sure either is.
- **When a league lets a claim through.** A pickup counts for this week until the player's own game begins. A league whose waivers
  clear on Wednesday won't hand him over by Monday night, and neither platform's file says so in a way we read.

## Findings

Found while reviewing, and fixed:

1. "Ahead by 7.7" stood over two totals 7.8 apart. The gap is taken from the figures as printed now.
2. A player whose game had started still had the injury list's chance of playing beside him.
3. After the last tried move was taken back, keyboard focus was nowhere. It goes to the panel's heading.
4. In a league of 32 on a phone, "WR 32nd" was cut off. A part that is too narrow says its position only.
5. A finished league still said "Projected finals". A knocked-out team was still told to pick somebody up.
6. Two teams with the same record were placed by name (left open in #147). They go by points scored.
7. **A spot left empty in the league, with somebody on the bench who could fill it, would have broken Roster.** The server sent
   "start him" with nobody to sit, and the page read the name of that nobody. Every test and picture had a full lineup. Found by
   reading the diff against what each field may leave out; a move always names who to start now, and both sides have a test.

## The owner's fixes, the same day

1. **Waivers showed 12 players over two weeks**, most with "1 of 2 weeks". It is one lineup now, a row to a spot, for the first
   week that can still be changed. That is this week while any counted spot is still open and a game is left to start. The total
   stays, and is that week's, so that it is still the sum of the rows under it. When a move being tried can't count until a later
   week, the lineup moves to that week and says why.
2. **"Adds a week" averaged in a week that was nearly over.** A pickup shows what he adds in the first week he can still play for the
   member, names it, and is ranked by it. "Do these next" uses the same one. Who to drop is still whoever costs least over all the
   weeks left, so nobody is told to drop a star who has a bye, and a pickup that costs more later than he adds is left out.
3. **A kicker who wasn't counted disappeared.** He is on Matchup, on both sides, on Roster and in Waivers' lineup, marked "not
   counted", with his points and in no total. So is one we have no number for, or couldn't match to anybody.
4. **The banner asked for a file beside a second Upload button.** The banner and the button at the top are decided in one place, so
   there is always exactly one.

And one more: **the longer list of free players still had this week's points for a man whose game had begun.** Each has the first
week he can still play for the member, and that week's points, by the same rule. That is also the week trying him shows. One
with nothing left to add, such as a backup quarterback whose one start is over, says "no points left" and comes last.

## What was not fixed, and why

- **A two-week round is shown a week at a time.** Matchup says that the other week counts too. The two aren't added up.
- **Adding a column by hand can be 0.1 off** the total over it, since every figure is rounded for itself. The total is the
  exact sum, rounded once.
- **Points come the morning after a game.** Between kickoff and then, a player shows his projection and "started". There
  are no live scores, and the page says when it was updated.
- **The backend's tests start one more Spring context**, which adds to the slow shutdown in `development.md`.

## The argument against this change

The league most members will open first is the one that is over. This ships around January 5, after most finals. So nearly
everybody sees the finished state, the one with least on it, and the pages built for the season wait until September. And "Do these
next" gives advice from a model that has never been graded as advice: its points are tested, its moves aren't.

What limits it: nothing it says is sent anywhere, every move can be tried first, and under 0.2 points it says nothing.
What would prove it wrong: a season of its first suggestions, each against doing nothing. That can be measured from September.

## Pictures

Everybody and every team is made up but for the NFL players. No picture was taken of a real league.

| | 1710 by 951 | 1280 by 720 | 390 by 844 |
|---|---|---|---|
| League | [dark](2026-12-27-league-pages/1-league-1710x951-dark.webp) · [light](2026-12-27-league-pages/1-league-1710x951-light.webp) | [dark](2026-12-27-league-pages/1-league-1280x720-dark.webp) · [light](2026-12-27-league-pages/1-league-1280x720-light.webp) | [dark](2026-12-27-league-pages/1-league-390x844-dark.webp) · [light](2026-12-27-league-pages/1-league-390x844-light.webp) |
| Matchup | [dark](2026-12-27-league-pages/2-matchup-1710x951-dark.webp) · [light](2026-12-27-league-pages/2-matchup-1710x951-light.webp) | [dark](2026-12-27-league-pages/2-matchup-1280x720-dark.webp) · [light](2026-12-27-league-pages/2-matchup-1280x720-light.webp) | [dark](2026-12-27-league-pages/2-matchup-390x844-dark.webp) · [light](2026-12-27-league-pages/2-matchup-390x844-light.webp) |
| Roster | [dark](2026-12-27-league-pages/3-roster-1710x951-dark.webp) · [light](2026-12-27-league-pages/3-roster-1710x951-light.webp) | [dark](2026-12-27-league-pages/3-roster-1280x720-dark.webp) · [light](2026-12-27-league-pages/3-roster-1280x720-light.webp) | [dark](2026-12-27-league-pages/3-roster-390x844-dark.webp) · [light](2026-12-27-league-pages/3-roster-390x844-light.webp) |
| Waivers | [dark](2026-12-27-league-pages/4-waivers-1710x951-dark.webp) · [light](2026-12-27-league-pages/4-waivers-1710x951-light.webp) | [dark](2026-12-27-league-pages/4-waivers-1280x720-dark.webp) · [light](2026-12-27-league-pages/4-waivers-1280x720-light.webp) | [dark](2026-12-27-league-pages/4-waivers-390x844-dark.webp) · [light](2026-12-27-league-pages/4-waivers-390x844-light.webp) |

Also: trying moves ([1280](2026-12-27-league-pages/5-trying-moves-1280x720-dark.webp), [phone](2026-12-27-league-pages/5-trying-moves-390x844-light.webp)) ·
[Settings](2026-12-27-league-pages/6-settings-1280x720-light.webp) · a finished league ([League](2026-12-27-league-pages/7-finished-league-1280x720-dark.webp),
[Matchup](2026-12-27-league-pages/7-finished-matchup-1280x720-dark.webp), [Roster](2026-12-27-league-pages/7-finished-roster-1280x720-dark.webp)) ·
[knocked out](2026-12-27-league-pages/8-knocked-out-matchup-1280x720-dark.webp) · [a week off](2026-12-27-league-pages/9-bye-matchup-1280x720-dark.webp) ·
[a two-week round](2026-12-27-league-pages/9-two-week-round-matchup-1280x720-dark.webp) ·
[superflex, without a kicker](2026-12-27-league-pages/9-superflex-roster-1280x720-dark.webp) · asked for a new file
([Roster](2026-12-27-league-pages/10-needs-a-new-file-roster-1280x720-dark.webp), [phone](2026-12-27-league-pages/10-needs-a-new-file-waivers-390x844-light.webp))

## Gates

```text
$ cd backend && ./mvnw -B clean test      (in four parts at once, 208 + 299 + 169 + 564)
Tests run: 1240, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS, three times

$ cd frontend && npx tsc --noEmit && npm run lint && npm test && npm run build
types exit 0
lint exit 0
tests 658 · pass 658 · fail 0
build exit 0

$ ./scripts/session-check.sh --no-network
FAIL  env         .env is missing
ok    tests 1004 · endpoints 37 · backend 227 · frontend 190 · migrations 20
1 FAIL · 0 drift · 3 warn · 6 unknown
```

The missing `.env` and the unknowns are this worktree's: it was made for this branch and has no database of its own. One full run
before the last failed in one test. That was a deliberate break of mine, still compiled in the copy it ran in; the run above is
from a clean build.
