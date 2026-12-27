# ESPN league import, phase 1: review, 2026-12-27

Branch `feat/leagues-espn` from `95b43a1`. It builds S4a of
[the S4 plan](https://github.com/balprab24/fantasy-kai/blob/docs/leagues-handoffs-and-s4-plan/docs/research/2026-10-30-s4-espn-plan.md)
with the owner's changes of 2026-12-27: kickers and defenses are scored, a private league comes in as a file its
member saves, and S4b is dropped. There is no ESPN cookie or password in the code, the database, the logs or the site.

**No real league has been through this.** It is built on ESPN's own public defaults and on made-up files. The next
section is everything that was taken on trust. Two real files from the owner settle it, and they never go in this
repository.

## What was assumed

**Checked against ESPN's public pages on 2026-12-27**, so not assumed: all 32 defense ids (−16000 less the team's
number, with 14 as our `LA` and 28 as our `WAS`), a 401 for a private league, a 404 for one that isn't there, ids
past 2147483647 refused, and the 46 scoring items ESPN gives a new league.

ESPN publishes no list of what its numbers mean. The meanings come from two community clients, cwendt94/espn-api and
ffverse/ffscrapr.

### Lineup slots

| ESPN's number | Taken as |
|---|---|
| 0 · 2 · 4 · 6 | QB · RB · WR · TE |
| 3 · 5 · 23 · 7 | RB/WR · WR/TE · RB/WR/TE · any of the four with QB |
| 16 · 17 · 20 · 21 | D/ST · K · bench · injured reserve |
| 1 · 8 to 15 · 18 · 19 · 24 · 25 | team QB · defenders · punter · head coach · edge rusher · rookie: reported, not modelled |

### Scoring items

"In ESPN's defaults" means that a new league is paid for that number and the amount fits the meaning. The others rest
on the two clients alone.

| What | In ESPN's defaults | On the clients' word alone |
|---|---|---|
| Passing, rushing, receiving | 3, 4, 19, 20, 24, 25, 26, 42, 43, 44, 53, 72 | 41 (receptions, the same as 53), 62 (any 2-point conversion), 73 (interceptions and fumbles lost) |
| "Every N yards" | none | 5 to 10, 27 to 32, 47 to 52, each as 5, 10, 20, 25, 50 and 100 |
| Bonus for a game's yards | none | 17 and 18 (300 to 399, 400+), 37 and 38, 56 and 57 (100 to 199, 200+) |
| Kicking | 77, 80, 85, 86, 198, 201 | 74 to 76, 78, 79, 81 to 84, 87, 88, 199, 200, 202, 203, 214, 217 to 222 |
| Points allowed | 89 to 92, 123 to 125 | 120 (each point), 121 (18 to 21), 122 (22 to 27), 187 to 196 (the same ten again) |
| Yards allowed | 128 to 130, 132 to 136 | 127 (each yard), 131 (300 to 349) |
| Other defense | 95 to 99 | 94 (any defensive touchdown), 100 (half a sack), 106 (forced fumbles) |
| Return touchdowns | 93, 101 to 104 | 105 (all of them) |

Three of ESPN's 46 defaults are reported and not scored: 63 (a fumble recovered for a touchdown), 206 (a 2-point return) and
209 (a 1-point safety). So are the numbers that only have a name in `EspnStats`. One it has no name for is reported by its number.

### Rules

1. **`pointsOverrides` goes by position number, not lineup slot number.** The plan said slots. Here 3 is a receiver and
   4 a tight end; as slots, 4 is a receiver. Read the plan's way, a tight end premium would go to every receiver.
   ESPN's settings and ffscrapr both point to positions. **Check this first on a real file with a TE premium.**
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
12. ESPN's answer for a league fits in 8 MB. Its size has not been measured.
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
database's message reaching the log, a moved game not rewritten, and a preview that stores.

## The invariants

No points are stored, no index or migration is added, and no applied migration changed. `StatKey` and `StreamerStat`
still name every stat. Nothing new rounds a score. SQL is written out whole, with values bound. Every league statement
is filtered by the member. Nothing a ranking needs now depends on ESPN.

## In a browser

A production build of the site against a local backend, at 1440 and 390 wide: a bad link, a private league, the wrong
file, a file saved while signed out, the team choice, the import, the league page, another league's file refused, a
refresh, and a league that has gone private since. Nothing was wider than the screen, the phone's targets were at least
44px, the console was clean and the backend's log never named the league. ESPN was never asked: its answers for the link
and for "private" were made up in the browser, and the link's own path is covered by the API and client tests.

| | Desktop | Phone, 390px |
|---|---|---|
| A private league | [picture](2026-12-27-leagues-espn/desktop-3-private.jpg) | [picture](2026-12-27-leagues-espn/phone-3-private.jpg) |
| Which team is yours | [picture](2026-12-27-leagues-espn/desktop-5-pick.jpg) | [picture](2026-12-27-leagues-espn/phone-5-pick.jpg) |
| The league | [picture](2026-12-27-leagues-espn/desktop-6-league.jpg) | [picture](2026-12-27-leagues-espn/phone-6-league.jpg) |
| A new file | [picture](2026-12-27-leagues-espn/desktop-7-refresh.jpg) | [picture](2026-12-27-leagues-espn/phone-7-refresh.jpg) |

## Gates

```text
$ cd backend && ./mvnw -B verify
[INFO] Tests run: 1163, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS

$ cd frontend && npm run lint && npm test && npm run build
lint exit 0
tests 475 · pass 475 · fail 0
build exit 0

$ ./scripts/session-check.sh
FAIL  migrations  19 file(s) on disk but 11 applied -- the database is behind or ahead
ok    tests 941 · endpoints 33 · backend 212 · frontend 149 · migrations 19
1 FAIL · 0 drift · 4 warn · 0 unknown
```

The FAIL is the dev Mac's own database, which was behind before this branch.

The backend passed on its third full run. The first failed on finding 2. The second had five errors, all in
`SchemaMigrationTests`: its new Postgres container refused the connection ("An error occurred while setting up the SSL
connection"). The site's build was running at the same time. The class passed in the first run and in the third, which
ran alone. The cause is not proven.

## What was not fixed, and why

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

## The argument against this change

It is a lot of code resting on numbers ESPN has never explained, and it has not met one real league. A wrong meaning
doesn't fail: it scores quietly wrong, on the page where a member decides whether to trust us. The tests can't catch
that, because the fixtures share the code's assumptions. And ESPN can change or close the address without notice.

What limits it: anything unmapped is reported on the league's page, and the numbers every new league uses were checked against
ESPN's own defaults. What would prove it wrong: one real league whose scores on ESPN differ from ours for the same stat line.
**So it should not ship until the two real files have been compared.**
