# Development

Commands, tooling, known platform risks, and the traps that have already cost time. Setup from a
fresh clone is in the [README](../README.md#running-locally); how a change is reviewed is in
[`CONTRIBUTING.md`](../CONTRIBUTING.md).

## Check the state of a checkout first

```bash
./scripts/session-check.sh        # ~3s, read-only
```

It runs automatically at session start (the `SessionStart` hook in `.claude/settings.json`), and
by hand any time. It re-derives from the tree and the database what these docs only *claim*:
toolchain, container health, git and PR state, Flyway checksums against the applied migrations,
row counts, ingest freshness, jar staleness, the landing hero's capture week against the
schedule, and the file/test/endpoint counts written in prose.

**Where the check and a doc disagree, the check wins and the doc is what gets fixed** — before
the session moves on to anything else. A `drift` row is not noise; it is a doc that has started
lying, which in a project whose whole argument is *measure before asserting* is the most
expensive kind of bug there is.

**A check that cannot run prints `?`, never `ok`.** Docker down, `gh` unauthenticated, no
`python3` — each reports unknown with its reason. This is `CsvValues.shortValue` one layer up:
the moment "could not read it" and "read it, it was fine" print the same thing, the check is
worse than no check.

It does **not** run the test suite, build the frontend, or check a deployment. Those are the
definition of done at the other end of the session — see [`../CONTRIBUTING.md`](../CONTRIBUTING.md).

## Commands

```bash
# What is actually true right now -- toolchain, containers, git, Flyway checksums,
# row counts, ingest freshness, jar staleness, and the counts the docs claim.
# Runs itself at session start; exits 1 on any FAIL or drift.
./scripts/session-check.sh
./scripts/session-check.sh --no-network   # skip the two gh calls

docker compose up -d                      # Postgres on :5433 (not 5432), Redis on :6379

# Java 25 or nothing compiles; pom.xml's enforcer rule names the JDK when it is wrong.
# macOS: select it explicitly, and check the version java PRINTS, not the exit code.
export JAVA_HOME=$(/usr/libexec/java_home -v 25) && java -version

# The app needs JWT_SECRET or it refuses to start. `source .env` first, or:
JWT_SECRET=$(openssl rand -base64 48) ./mvnw spring-boot:run
cd backend && ./mvnw -B verify            # needs Docker — Testcontainers boots a real PG 16

# psql
docker compose exec postgres psql -U fantasykai -d fantasykai

# one-shot historical backfill
cd backend && ./mvnw spring-boot:run \
  -Dspring-boot.run.arguments=--fantasykai.ingest.backfill-on-startup=true

# one-shot current-season pull: production's 06:00 ET pull, plus Sleeper. It uses up the day's one
# Sleeper player call for that database, so a second run the same day leaves Sleeper alone.
./scripts/ingest-once.sh

# build the ingest jar AND record what it was built from. Use this, not a bare
# `./mvnw package`: without the .srcsha sidecar the staleness guard falls back to
# comparing mtimes, which a git checkout is enough to defeat.
./scripts/package.sh                      # add --with-tests to run the suite too

# optional, macOS: schedule the local pull with launchd (idempotent; needs a current jar).
# Production runs its own scheduler; this only keeps a local mirror fresh.
./scripts/install-ingest.sh
launchctl list | grep fantasykai        # loaded?
tail -f logs/ingest.log

# Phase 6 projection backtest (needs Docker Postgres only; ~6 s). validate makes every choice on
# 2024 and writes frozen-config.json; test refuses to run until that file is committed.
./scripts/backtest.sh validate | test | prospective

# Roadmap P5 injury odds, the same split. No database: it downloads nflverse's files into .cache/.
# validate writes resources/injuries/injury-odds-v1.json; test refuses to run until it is committed.
./scripts/backtest.sh injuries-validate | injuries-test

# Roadmap P7 week signals, the same split and the same .cache/. validate writes
# resources/signals/week-signals-v1.json. 2026 has been read once: another set of effects is a new id.
./scripts/backtest.sh signals-validate | signals-test
# The second version (docs/perf/week-signals-v2.md): choose writes week-signals-v2.json, and 2026 has been read once.
# worth and limits only look at 2018 to 2025 again.
./scripts/backtest.sh signals-v2-choose | signals-v2-test | signals-v2-worth | signals-v2-limits

# Roadmap P9 kickers and defenses. No database. 2026 missed the bar and they are built anyway, on a smaller
# claim: docs/perf/streamers.md. refit writes streamers-v2.json and grades nothing.
./scripts/backtest.sh streamers-choose | streamers-validate | streamers-test | streamers-refit
# Eleven factors on 2018-2025, and the model the app reads, streamers-v3.json. docs/perf/streamers-factors.md
./scripts/backtest.sh streamers-factors | streamers-refit-v3

# production: redeploy procedure in deploy/README.md §7, then the acceptance checks
VM=<server-ip> ./deploy/acceptance.sh   # 1, 2, 4a, 4c, 5, 6, 7, 9, 10 against the live site
                                        # (9 needs PROD_TOKEN + LOCAL_TOKEN: reads need an account)

# the nightly backups (deploy/README.md section 10). About a minute, all of it in containers and new temp
# folders: failed dumps, full disks, a stolen key. Run it after touching any backup script.
./scripts/backup-test.sh

# is the pipeline fresh?  /actuator/health shows the status only, to everyone
# (application.yml: show-details: never), so `jq .components.ingestFreshness` prints null.
# Read what the indicator reads instead: the latest run per source. It goes DOWN when a
# source's latest run FAILED, or -- in season -- when any source has not run for 36 hours.
docker compose exec postgres psql -U fantasykai -d fantasykai -c \
  "SELECT DISTINCT ON (source) source, status, started_at, error FROM ingest_runs ORDER BY source, started_at DESC"
# production: run that query inside the prod compose file's postgres, on the VM, from the checkout
#   docker compose --env-file deploy/.env -f deploy/compose.prod.yml exec -T postgres psql -U fantasykai -d fantasykai -c "<query>"
# and read a run's fetches (ok/failed, monotonic_ms and wall_ms) from the backend log
#   docker compose --env-file deploy/.env -f deploy/compose.prod.yml logs backend | grep 'nflverse fetch'

# web shell (Phase 5c). Node 24 -- .nvmrc pins it; Node 20 went EOL 2026-04-30.
cd frontend && nvm use && npm ci
npm run dev                               # :3000, expects the API on :8080
npm run lint && npm test && npm run build # what CI runs (npm test = node --test, no dependency)
                                          # tests/laptop.test.ts opens pages in Google Chrome; without it
                                          # those are skipped here and fail in CI. CHROME=<path> to name one

# the ESPN browser extension. How to load it in Chrome is in extension/README.md
cd extension && npm test && node build.mjs --local

# the deploy image, built and run against the compose Postgres
cd backend && docker build -t fantasykai-backend:local .
```

**Postgres is on 5433** because a Homebrew `postgresql@16` launchd service owns 5432 on the dev Mac and wins the connection. Symptom when this bites: `role "fantasykai" does not exist`.

## Capture the landing page: run this on launch day

The landing page's map, and the same map in the picture a shared link shows, are a copy of one real
week, because both are public and the data is for members. Nothing updates the copy. **Run this on launch day**, after the
backend is deployed and before the site goes live, or visitors see the week it was last run (Week 16,
December 24, 2026). It works with any account:

```bash
cd frontend
printf 'Password: '; read -rs FK_PASSWORD; echo
FK_API=https://api.fantasykai.com FK_EMAIL=you@example.com FK_PASSWORD="$FK_PASSWORD" \
  node scripts/capture-landing.mjs
unset FK_PASSWORD
node scripts/link-picture.mjs               # the shared link's picture, from that capture. Needs Google Chrome
npm run lint && npm test && npm run build
# then commit src/components/landing/heroData.ts, src/app/opengraph-image.jpg and opengraph-image.alt.txt
```

- Any day from Wednesday to Monday works, and Wednesday or Thursday is best: every game is still to be
  played. Before that the week's forecasts are not out.
- Look at the new `opengraph-image.jpg` before you commit it. A test fails while it and the map are from
  different captures. Apps keep the old picture for links already shared.
- It writes nothing if a game has no line, or if the season has no Week 1 results yet.
- After launch, run it again whenever `session-check.sh` warns `hero`: the week on the map is over.
- To capture from a local API instead, see "Re-capturing the landing hero" in [`map.md`](map.md) §4.

## Why the pull is daily

2026 season opens **Sept 10**. The 2026 schedule is loaded (272 games). **Week 1 arrived in two
pieces, and that is the daily pull's entire justification**: on 2026-09-12, with only the opener
played, the source carried 135 rows and 134 stored. By 2026-09-14 the full slate was published —
1,041 read, **1,040 stored**. Before week 1 published at all, those runs correctly recorded
`SKIPPED`. A weekly pull would have held a 13%-complete week 1 for days.

**There are four pulls** (`IngestScheduler`, all US Eastern, in season only):

| When | Reads |
|---|---|
| 6:00 AM daily | nflverse: stats, play-by-play, snaps, rosters, injuries, lines. ffopportunity: expected stats. Then the projections |
| 8:00 PM Monday to Saturday | nflverse injuries and lines, then Sleeper, then ffopportunity again |
| 11:45 AM Sunday | Sleeper, so the inactives for the 1:00 games are in |
| 6:00 AM, noon and 6:00 PM daily, and 10:00 AM Sunday | weather.gov: the coming week's forecasts |

After the injuries and the lines are read, that day's copy goes into `injury_day` and `line_day`;
Sleeper fills `player_day`. A lost day of these cannot be pulled again.

ffopportunity makes its files again after our morning pull (7:38 AM Eastern on 2026-12-25), so that pull has no expected
stats for last night's game and the evening one does. Until then its players' role is skipped (`GAMES_UNKNOWN`).

The first three pulls then make the week's injury calls (`player_week_call`), and every pull then works
out the week's signals (`player_week_signal`), whether or not the pull worked. Both run only where the
projection job does, because both are about a projected player.

Every pull, weather included, ends by projecting the kickers and defenses of the week being played and every
regular-season week after it, behind the same switch. The first pull after a kickoff locks that game's rows. The morning pull also reads any past season
that has games and no kicker or defense stats, so the first one after `V17` is its backfill (about 4 seconds).
`V18`'s play-by-play and defensive snaps do the same for the two seasons before this one (5.5 seconds for all three).

Each forecast weather.gov issues is a row in `game_forecast`, and the database refuses to change one.
The latest forecast for a game is the row with the newest `issued_at` **whose `kickoff_at` is still
the game's**: a game that moves keeps the rows made for its old time. Never go by `fetched_at`:
weather.gov's caches can answer with an older forecast after a newer one (seen 2026-12-24). Domes, games abroad and games more than six and a
half days out have none, which is normal. A stadium weather.gov fails on twice makes the run `FAILED` and turns
aggregate health DOWN until the next pull. It touches nothing else.

**Before the first kickoff of 2027: save the draft lists.** They can't be had afterwards. The command, and the test our
defense order has to pass that season, are in
[`perf/streamers.md`](perf/streamers.md#the-test-for-2027-written-december-25-2026).

**Check on or after December 30, 2026: when does nflverse really update injuries?** Its schedule
does not say, and a file that lands after Thursday's kickoff is no use for Thursday's games. Every
fetch now logs the file's own `last_modified`. On the VM, from the checkout:

```bash
docker compose --env-file deploy/.env -f deploy/compose.prod.yml logs backend \
  | grep 'injuries_2026.csv ok' | grep -o 'last_modified="[^"]*"' | sort | uniq -c
```

Recreating the backend container throws its logs away, so run this **before** any redeploy that
week and keep the output. One reading so far: Wednesday, December 23, 17:01 UTC (12:01 PM Eastern).

## Spring Boot 4.2, and when its free support ends

**The code has been on 4.2.1 since 2026-12-24. Free support for 4.2 ends 2027-12-31**
([Spring's dates](https://spring.io/projects/spring-boot#support); 4.1 ends 2027-07-31). Move before
that date, not after it. 3.5's free support ended 2026-06-30, and this file called 3.5.16 "current"
until 2026-09-21: it was the head of its line **because the line had ended**.

**A revert has two questions, and only one got asked.** On 2026-09-18 a Dependabot PR took the
backend to Boot 4.1.1 with its own CI red, and `main` could not parse its POM for three days. The
revert was right, because an unbuildable tree cannot be deployed. But it was argued only from *"does
it build"*, never from *"is what we are going back to still supported"*.

**What an API client sees differently since 4.2.** An error body has `title`, `status` and `detail`,
and no longer `type` (always `about:blank`) or `instance` (the request's own path); nothing in
`frontend/` read either. A request body with anything after its JSON is now a 400.

**No version is pinned ahead of the parent any more.** 3.5 needed five pins (Tomcat, Jackson, Netty,
the PostgreSQL driver, Log4j) because its parent had stopped moving. When an advisory needs one
again, check that it took rather than trusting that it was declared:

```bash
unzip -l backend/target/backend-0.0.1-SNAPSHOT.jar \
  | grep -E 'tomcat-embed-core|jackson-(core|databind)|netty-(handler|codec)|postgresql|log4j-api'
```

On 4.2.1 that is Tomcat 11.0.30, Jackson 3.1.9, Netty 4.2.22.Final, PostgreSQL driver 42.7.15 and
Log4j 2.26.1. Jackson 2.21.9 is there too, for `jjwt-jackson` alone.

**A green scan is not a current version.** `./scripts/cve-scan.sh` finds the next advisory, and CI
runs it as "Vulnerability scan". But on 2026-12-23 Apache listed 18 advisories fixed only in Tomcat
10.1.63, and a Trivy scan of a 10.1.62 jar flagged none of them. When Tomcat moves, read
[Apache's own list](https://tomcat.apache.org/security-11.html) too.

**Java 25 since 2026-09-10.** One property in `pom.xml` plus CI; no source file changed and the
suite passed on 25 unmodified. Spring Boot 4.2 documents Java **17 up to and including 27**. The
reason is dates, not features — 25 is the current LTS; handoff §4 carries the argument. The `pom.xml`
enforcer rule names the JDK when the wrong one is on the path. **`docs/perf/baseline.md` stays on
Temurin 21.0.11 and Boot 3.5**: it records what a measurement ran on, not what the stack is today,
and Phase 11 re-captures before it compares anything.

## Traps — each of these cost real time

- **8:00 PM Eastern is already tomorrow in UTC, and the server runs in UTC.** A day taken from
  `LocalDate.now(clock)` would file every evening pull under the next date, and on the last evening of
  February under the next season. Use `IngestProperties.today(clock)`. `DailyHistoryTests` runs on a
  UTC clock for this reason.
- **nflverse can put a game in the wrong country.** All seven 2025 games abroad, and 2026's PHI at
  JAX in London, carry the home team's own `stadium_id`, and in 2025 its name too. Only `location`
  = `Neutral` gives them away. `VenueSql` holds the rule that tells them from a Super Bowl or a
  game moved within the country; anything that reads `games.stadium_id` needs it.
- **A retractable roof is blank until the game is played.** `games.roof` was empty for all nine
  unplayed games at those five stadiums on 2026-12-24. Blank means not known yet, not open.
- **Two quarterbacks on one team both have a projection, and only one plays.** A projection comes from a
  player's own past games. `StartingQuarterbacks` picks the healthy one highest on Sleeper's chart, and
  "healthy" has to include Questionable: on 2026-12-24 that was Joe Burrow and Trevor Lawrence. The one
  it picks can have no projection (Will Howard, no games before that week), so show his name, not the
  backup's number.
- **Sleeper moves a player down its depth chart once he is ruled out, or off it.** On 2026-12-24 Drake Maye
  was New England's third quarterback, behind the one starting for him, and Puka Nacua was on no chart. So
  "the healthy player behind him" named the fourth-string quarterback. `InjuryCallJob.nextMan` puts a
  man who has been ruled out back in his place first. Found on the real chart; every made-up one had passed.
- **Sleeper numbers a team's receivers in one line,** LWR1, RWR2, SWR3, LWR4 (all six teams read on
  2026-12-24). `V12`'s comment says three charts with three receivers at order 1, and an applied migration
  is never edited. So "the next one down" from a receiver is another starter: count in threes.
- **Nobody has measured how late Sleeper moves a healthy starter back up its chart.** Until it does, the board ranks
  a team's regular quarterback beside the one listed first, if he has no game status (`RegularQuarterbacks`). On
  nflverse's charts for the week, 2015 to 2024, that man threw the most 50 times in 66. On its charts for the day,
  since 2025, never in 5.
  `player_day` began about 2026-12-23. Once it holds a few weeks, compare the man it had first before kickoff with
  the one who threw the most, and drop the rule if Sleeper is that prompt ([`perf/week-signals.md`](perf/week-signals.md)).
- **"Regular quarterback" means two things.** For the teammate signal he is the one who threw the most in most of the
  team's last eight games, all of them, because that is what the effect was fitted on. For the board, games missed
  hurt are left out. After three missed games the first one names his stand-in.
  The fact on `/streamers` leaves out the games that he or the man in his place missed. Leaving out only his own named Drew Lock,
  on injured reserve, as Seattle's regular while Sam Darnold was healthy (2026-12-25).
- **Sleeper's "Out" early in the week can still be last week's.** It carries no week. A call takes it only
  from a reading on the day of the game; before that, the official report decides. The board does the same for everybody,
  and only once this week's official report covers his team. `StartingQuarterbacks` lets the man
  Sleeper lists first keep his place until this week's report covers his team. For a man listed lower it takes the Out
  from any day: at worst, a regular quarterback who is healthy again is ranked a few days late.
- **A player missing from his team's injury report is not always healthy.** nflverse's file lands about noon
  Eastern with the practice before. On 2026-12-24 Sleeper had Jalen Coker (quad, rostered in 84.5% of leagues)
  that afternoon and the file did not. He was the only one in the league, and the injury list had dropped him.
- **ESPN prices a stat by position, and its position numbers are not its lineup slot numbers.** In a scoring item's
  `pointsOverrides`, 4 is a tight end; as a lineup slot, 4 is a receiver. Read as slots, a tight end premium goes to
  every receiver in the league and nothing fails. A defense is 16 in both, which hides it.
- **ESPN's 401 for a private league must never leave our API as a 401.** `lib/api.ts` takes any 401 for an expired
  session: it would spend a refresh and ask again. It is a 403 here.
- **A database error quotes the row it refused.** Postgres puts "Failing row contains (…)" in the message, so a made-up
  league file could have put its own words in our log. `EspnLeagueParser` checks every value first, and `importFile` drops
  the cause of anything that still gets through.
- **Sleeper calls the Rams `LAR` where our games have `LA`.** It names a defense by its team and nothing else, so an
  unmapped one is a defense nobody owns, and never an error. `LeagueRepository` maps it.
- **nflverse counts a touchdown on an offense's own fumble as a "fumble recovery touchdown".** Crediting it to the defense was wrong
  26 times from 2014 to 2025. `KickingDefenseIngestor` counts one only when he recovered the other side's fumble or does
  not play offense.
- **An average of fractions can land just under one half.** A man with exactly half of the snaps over eight games was no starter
  when his shares were added as .57 and .43, and is one when they are 57 and 43. Add whole percents.
- **A test on points allowed can pass with the wrong number.** Leagues pay by tier, so 9 and 13 both pay 4. A test that got a safety's
  sign wrong stayed green until the score moved next to an edge.
- **Sleeper's `practice_participation` is almost always blank.** 1 of 12,229 players had one on
  2026-12-23, a Wednesday with practices held. Practice history is `injury_day`, from nflverse.
- **131 stat rows have a blank `player_id`.** They cannot resolve to a player and are dropped. This is why read ≠ stored.
- **`def_sacks` is fractional.** A shared sack credits 0.5; 1,660 rows are non-integer. The column is `NUMERIC(4,1)`. `SMALLINT` would round 4.5 to 5 and silently corrupt the data.
- **Nullable FK columns inside a `UNIQUE` constraint do not constrain.** Postgres treats NULLs as distinct, so `uq_games_matchup` admitted exact duplicate games until `home_team_id`/`away_team_id` were made `NOT NULL`. Proven by inserting a duplicate, not by reasoning.
- **`snap_counts.offense_pct` is a fraction (0.94), not a percent.** The column is a percentage; multiply by 100.
- **The Rams abbreviate as `LA`, not `LAR`,** in some nflverse files.
- **Sleeper pads `gsis_id` with a leading space:** `" 00-0035057"`. Trim before matching.
- **nflverse `players.csv` has no Sleeper id at all** — only espn, pfr, nfl, esb. The crosswalk has to come from Sleeper's own API, matching on gsis.
- **Two pulls write `players.external_ids`, and each was right by itself.** The 6:00 AM nflverse pull replaced the
  whole object, so every Sleeper and Yahoo id was gone until the day's Sleeper pull, and a league connected or synced
  in between found almost none of our players. No test ran one pull after the other; `PlayerIdsKeptTests` does.
  The morning now replaces only the four ids nflverse sends. The wipe had also been undoing every wrong match, so the
  Sleeper pull has to: `SleeperCrosswalk` matches every record from the start, and a stored id never confirms itself.
  With 5,000 real players given each other's ids (2026-12-27), one run put all 5,000 right. The matcher that looked a
  stored id up first put right none. A league saved without its players needs one refresh.
- **pgjdbc maps `smallint` to `Integer`, not `Short`.** Test assertions must use ints.
- **`JdbcTemplate` reads a jsonb `?` operator as a bind placeholder.** `external_ids ? 'pfr'` will not work; use `external_ids ->> 'pfr' IS NOT NULL`.
- **nflverse's `fantasy_points` penalises only *offensive* fumbles.** We score `fumbles_lost_total`, which also counts a muffed punt or kickoff — 39 rows of 19,422 in 2025, each worth exactly 2 points. This is a deliberate disagreement (real leagues penalise any fumble the roster player loses), pinned exactly in `NflverseOracleTests` rather than hidden behind a tolerance. Do not "fix" it toward nflverse.
- **`players.full_name` is not unique.** 832 names are shared, 24 of them between players who both have stat lines — `Josh Allen` is a quarterback (id 344) and a center (id 343). Never key a lookup on a name; the API returns `id` everywhere and treats the name as display text.
- **Weeks run to 22, not 18 — and a playoff game is never `'POST'`.** `games.season_type` holds
  `REG` or the round: `WC`, `DIV`, `CON`, `SB` (measured 2026-09-28). This entry said `'POST'`
  until then, the API test fixture seeded a fictional `"POST"`, and the old player page tagged
  playoff weeks with `seasonType === "POST"` — so it never tagged one. Test for `REG`, never for
  a postseason value. Weeks also overlap: 2020's wild card is week 18. Rankings join `games` and
  filter to `REG`, because fantasy leagues do not score the playoffs and `last4` would otherwise
  mean "the postseason". The game log deliberately does *not* filter — it is a record of what a
  player did — and `/career` does, so the workspace's season numbers are the board's.
- **`@Validated` on a controller turns a 400 into a 500.** It proxies the class so Bean Validation throws `ConstraintViolationException`, which no Spring MVC handler knows about. Without it, Spring 6.1+ validates constrained parameters itself and raises `HandlerMethodValidationException`, which `ResponseEntityExceptionHandler` renders as `problem+json`. Found by sending `?size=5000`, not by reading the docs.
- **A blank `temp` does not mean "dome".** 297 *outdoor* games in 2020–2026 have no temperature
  either, and one `closed`-roof game does have one. Blank means not recorded. `wind = 0` is likewise a
  real reading (29 rows), which is why both columns take `CsvValues.shortOrNull` and not `shortValue`
  — the latter defaults a missing value to 0, correct for a box score and wrong for a fact.
- **`games.result` and `games.total` are not stored, and that is deliberate.** Across all 7,276 played
  games, with zero exceptions, `total` = `home_score + away_score` and `result` = `home_score −
  away_score`. They are the `implied_team_total` mistake one layer down. Derive on read.
- **A backfill leaves dead tuples, and they wreck a perf comparison.** Straight after one,
  `player_game_stats` reads 4,346 buffers instead of 2,774 — on a table nothing changed. `VACUUM
  (FULL, ANALYZE)` before comparing against `docs/perf/baseline.md`.
- **Editing an applied migration breaks your local database while CI stays green.** Flyway
  checksums every applied file; changing one — even only its comments — fails startup with
  `Validate failed: Migrations have failed validation`. CI never catches it, because
  Testcontainers always starts from an empty database. Hit for real on V4. The fix is
  `flyway repair`, or recompute the CRC32 (over each line, terminators excluded) and
  `UPDATE flyway_schema_history SET checksum = ? WHERE version = ?` — verify the algorithm
  against an untouched migration first.
- **nflverse release assets 404 until published.** `AssetNotPublishedException` → `ingest_runs.status = 'SKIPPED'`. A future season must not fail the run.
- **An absent CSV column and a zero are the same thing to `CsvValues`, and that is a
  silent-failure machine.** `shortValue` maps a missing column to 0 — correct for "did not record
  this" in a box score, catastrophic for "upstream renamed it": every row parses, the counts match,
  `IntegrityChecks` only compares season and week, and the run reports `SUCCESS` with a stat zeroed
  for a whole season. `NflverseClient` now verifies the header against the columns each ingestor
  reads, generated from the same `List<Field>` that builds the upsert. Safe as a hard failure
  because it was measured: `stats_player_week` (150 columns) and `snap_counts` (16) have identical
  headers across all six loaded seasons.
- **A health indicator that reports DOWN for something degraded will restart your machine.**
  `ingestFreshness` goes DOWN when the daily pull has stopped — correct, and a platform probe on
  `/actuator/health` would then kill a server that is serving six seasons perfectly. The `liveness`
  group in `application.yml` exists for that; point deploys at `/actuator/health/liveness`. Found by
  the Phase 0 acceptance test going 503, not by reasoning.
- **Hash what a ruleset *does*, never the JSON someone wrote.** `canonicalHash` serialized the
  authored maps while `compile` zero-fills a `double[13]`, so `{"rec_td":6}` and
  `{"rec_td":6,"rec":0}` scored identically and hashed differently — the one collision the cache
  key exists to prevent. It has three shapes (absent vs explicit zero; an override repeating the
  base rate; an empty override block), so enumerating them is the wrong fix. The hash now runs over
  the compiled arrays in `ResolvedRuleset`, where two rulesets hash the same exactly when they
  score the same. An override *to* zero stays correctly distinct — zero is not the base rate.
- **`:focus-visible` outside every cascade layer beats every `focus-visible:` utility.** Tailwind 4's
  utilities are in a layer, and unlayered CSS wins over any layer. Seven places asked for their ring to
  be drawn inside a box that scrolls and none of them got it, so the ring was cut off at the edge. The
  rule is in `@layer base` now.
- **A plain `transition-colors` can run on a page's first load**, from the browser's own link and
  button colours to ours. Seen on the landing page on 2026-12-24 on one cold load and not on the next.
  Colours fade with `hover:transition-colors`; `tests/look.test.ts` fails on a plain one.
- **Jackson 3 throws where Jackson 2 guessed.** `asInt()`, `asDouble()` and `asString()` throw on a
  value that does not convert, such as an object, `"soon"` or a number too big for the type. Jackson 2
  answered 0 or `""`, and wrapped 4294967396 to 100. On JSON we did not write (Sleeper, weather.gov, a
  member's ruleset) an unguarded call is a 500, or a pull that loses the day, so pass the default:
  `asInt(0)`, `asString("")`.
- **Jackson 3 sorts JSON fields by name, and a script can depend on the order.** `application.yml`
  turns that off for our own responses. The health endpoint has its own mapper, so it still sorts: its body
  now starts with `groups`. `session-check.sh` matched the body as text and would have read
  production's health as unknown, UP or DOWN, and acceptance check 2 would have failed a good deploy.
  Found by sending the same 712 requests to both versions, a one-off its PR describes. The suite was
  green.
- **`Math.round(x * 100) / 100.0` is not decimal rounding.** `0.145 * 100` is
  `14.499999999999998`, and `Math.round` breaks ties toward positive infinity, so `-0.125` and
  `+0.125` rounded different distances — and `pass_int`/`fum_lost` carry negative rates.
  `roundForDisplay` uses `BigDecimal` `HALF_UP`.
- **`Math.pow` can end in a different digit on another machine.** Java allows it. The weighted average of three
  23s was 23 on an ARM Mac and 23.000000000000004 on CI, so a test that compared it exactly passed here and
  failed there. Anything with a half-life in it is compared `within(1e-12)`.
- **`ResultSet.wasNull()` reports on the last column *read*, and Java evaluates arguments left to
  right.** `new Cached(compile(rs.getString("rules")), rs.wasNull() ? null : owner)` asks whether
  `rules` was null, not `user_id` — so every preset's NULL owner became user 0, and all four
  presets 404'd for everyone including anonymous callers. Read the flag into a local immediately
  after the column it describes.
- **`@Transactional` rolls back the thing you did *before* throwing.** `RefreshTokenService.rotate`
  revokes the token family and then throws on a replay; under a plain `@Transactional` the throw
  undid the revocation, so theft detection ran and left no trace. `noRollbackFor =
  InvalidTokenException.class` is load-bearing. Found by a test, not by reading the code.
- **`Keys.hmacShaKeyFor` picks the JWT algorithm from the key's length** — 32 bytes gives HS256,
  48 gives HS384, 64 HS512. So the algorithm in production depends on how long a string somebody
  pasted into an env var, and a doc saying "HS256" quietly stops being true. `JwtService` pins
  `Jwts.SIG.HS256`.
- **`Argon2PasswordEncoder` needs BouncyCastle and Spring Security does not pull it in.** It fails
  on the first register or login rather than at startup, so it presents as an auth bug. `pom.xml`
  declares `bcprov-jdk18on` explicitly.
- **A test with no Redis container silently uses the dev one.** `spring.data.redis.host` defaults to
  `localhost:6379`, which on this machine is the running compose container — so rate-limit buckets
  leaked between test classes and across runs, and unrelated tests failed on the sixth login.
  `src/test/resources/application.properties` points it at `redis.invalid`; a class that needs Redis
  declares a container and overrides it.
- **Maven's incremental compiler hides signature changes.** Widening `ScoringProfiles.byId` to two
  arguments left every caller uncompiled and `./mvnw compile` reported BUILD SUCCESS. Use
  `./mvnw clean compile` when a public signature moves, or the first honest error arrives in CI.
- **`./mvnw verify` takes either ~32s or ~58s, and the difference is a Surefire timeout — not
  Docker, and not the thing either previous explanation blamed.** This entry has now been wrong
  twice, so here is the arithmetic rather than a story.

  The structure everyone agreed on is real: the suite leaves **ten cached Spring contexts, seven
  with an embedded Tomcat**, closing *serially* at JVM exit under Spring Boot's `graceful`
  default. What was never measured is how long that actually takes. Measured directly on
  2026-09-14 by varying `surefire.exitTimeout` — Surefire's cap on how long it waits for the
  forked JVM to die after `System.exit(0)` before killing it:

  | `surefire.exitTimeout` | `clean verify` | Fork killed? |
  |---|---|---|
  | 5s | **32.2s** | yes, at 5s |
  | 30s (the default) | **57.9s** (57.866 · 57.963 · 57.437) | yes, at 30s |
  | 600s | **62s** | no — it exited on its own |

  One model fits all three: **work ≈ 27s, teardown ≈ 35s, total = work + min(teardown, timeout)**.
  32.2 − 5 = 27.2 · 57.9 − 30 = 27.9 · 62 − 27 = 35. Three independent runs, one equation, no
  spare terms.

  So **teardown is the largest single term in the build** — bigger than compilation and all 132
  tests combined — and it sits *just* over the 30-second default, which is why the same command
  on the same commit lands at 31s one day and 58s the next. Both numbers were always real; they
  are two sides of one threshold.

  Three runs at 57.866 / 57.963 / 57.437 — **a tenth of a second apart** — was the tell. Work
  does not reproduce that tightly. A constant does.

  What is still unexplained: on 2026-09-12 four `clean verify` runs came in at **30.7 / 31.1 /
  33.0 / 32.1s with no fork kill at all**, meaning teardown finished inside 30s that day, on
  identical code and the same 132 tests. Teardown time varies by enough to cross the threshold
  and nobody knows on what. Do not attribute it without measuring it — that is the mistake this
  entry has already made twice, once blaming serial teardown and once blaming a cold Docker
  daemon.

  **The shared Testcontainers base class `docs/map.md` §5 owes is back to urgent.** It was
  downgraded to "worth doing, not urgent" on the belief that teardown cost ~9s. It costs ~35s,
  and fewer contexts is the only lever that moves it.
- **A focused `<input type="number">` treats the mouse wheel as increment.** The ruleset builder is
  taller than a screen, so the ordinary gesture — set a rate, scroll down to Save — silently moved
  the rate that still had focus. No error, no highlight, and the ruleset saves wrong: a scoring
  bug introduced by scrolling. `RateInput` blurs on wheel rather than calling `preventDefault`,
  because the user is trying to scroll the page and should be allowed to. Found by scrolling the
  form in a browser, not by reading it.
- **`POST /api/v1/scoring-profiles` takes `rules` as a JSON *string*, not a nested object.** The
  column is `jsonb` and the server hands the raw text to `RulesetValidator`, which is what lets it
  reject an unknown key *by name* instead of silently dropping whatever Jackson could not bind.
  Sending an object is `400 Failed to read request`.
- **A user-scoped query that fires before the session is restored caches the logged-out answer.**
  `/api/v1/scoring-profiles` is filtered by the JWT subject, and on a fresh load there is no access
  token yet — it is still being traded for from the refresh cookie. The request went out
  unauthenticated, returned the four presets, and TanStack Query cached that for five minutes: a
  signed-in user could not see their own ruleset until a hard reload. `useProfiles` was gated on
  `status !== "restoring"`, and since every read needs a token (2026-09-29) on `status ===
  "signed-in"`; every other query renders only under `RequireAccount`.
- **A `@Bean` that takes `HttpSecurity` breaks every entrypoint that is not a web application.**
  `scripts/ingest-once.sh` runs the daily pull with `--spring.main.web-application-type=none`, and
  `HttpSecurity` exists only in a servlet context — so Phase 5a's `SecurityConfig.filterChain` made
  the one-shot ingest die at startup with *"Parameter 0 of method filterChain required a bean of
  type HttpSecurity"*. **All 130 tests stayed green**, because every one of them boots a web
  application; the suite could not see the one shape that mattered. It then hid for three days
  behind two louder failures — the stale-jar guard refused to run, and the rebuild that would have
  satisfied it could not run either — so the ingest was already broken *before* the JDK was.
  The fix is `@ConditionalOnWebApplication(type = SERVLET)` on the bean, not on the class:
  `@EnableMethodSecurity` needs no servlet and gating it would silently disable every
  `@PreAuthorize` in the headless run. `OneShotContextTests` boots with
  `webEnvironment = NONE` and asserts the context is *not* a `WebApplicationContext`, so it fails
  for the right reason.
- **`find -newer` compares mtime, and `git checkout` rewrites mtimes without changing a byte.**
  The stale-jar guard asked "is any file under `backend/src` newer than the jar", which is a
  question about clocks pretending to be a question about code. On 2026-09-12 a git operation
  restamped 42 files at 23:49:31 — content identical to `HEAD`, last *changed* at 23:12, jar
  packaged at 23:35 — and the daily ingest refused to run for two mornings on a jar that was
  correct. Two fixes, both narrowing what the question means: compare a **sha256 of the source**
  recorded beside the jar at package time, and watch only `backend/src/main` + `pom.xml`, since
  `backend/src/test` never enters the jar and a test file was half of what tripped it. The mtime
  rule survives only as a fallback for a jar with no recorded hash, and it **says so** when it
  fires. Proved by `touch`ing a source file: the old rule flips to STALE, the hash does not move.
- **A security header that is configured is not a security header that is sent.** Spring Security's
  `httpStrictTransportSecurity()` block has been in `SecurityConfig` since Phase 5a and emitted
  **nothing** in production, because its writer only fires when `request.isSecure()` — and behind a
  proxy that terminates TLS, Tomcat sees plain HTTP and says false unless
  the forwarded-header strategy is set (`server.request.header.forwarded.strategy`;
  `server.forward-headers-strategy` before Boot 4.2). It was not. handoff §8's "HTTPS only, HSTS on" row would
  have shipped unsatisfied with config that reads correctly. **What made it invisible is what was
  next to it:** `x-frame-options` and `x-content-type-options` were both present on the same
  response, because those two do not check `isSecure()`. Two out of three headers arriving is a far
  better disguise than none. Found by curling the running stack and grepping, not by reading the
  config. `framework`, not `native`: the Tomcat valve needs an `internal-proxies` regex matching
  whatever address the proxy has on the container network, which breaks quietly when the network
  changes. `framework` trusts the headers unconditionally, which is sound **only** because the
  backend has `expose` and no published port and Caddy replaces `X-Forwarded-*` — publish that port
  and a forged `X-Forwarded-Proto` is enough to fake a secure request.
- **`SameSite` is decided by registrable domain, and `localhost` hides it completely.** The refresh
  cookie is `SameSite=Strict`. `fantasykai.vercel.app` → `fantasykai.fly.dev` is **cross-site** (two
  registrable domains), so the browser sends no cookie to `/api/v1/auth/refresh` and every reload
  logs the user out. `localhost:3000` → `localhost:8080` is **same-site**, because SameSite ignores
  ports — so every local test passes and production is broken. `allowCredentials(true)` does not
  save it: that is the CORS layer, this is the cookie layer, and both have to permit it
  independently. `SecurityConfig` documented the CORS half and was silent on the other, which is
  exactly what kept it hidden. The fix is one registrable domain (apex on Vercel, `api.` on the VM),
  not a weaker cookie.
- **A config value with no way to change it is a value that will be wrong.**
  `fantasykai.auth.allowed-origins` was a hardcoded yml list carrying the comment "the Vercel origin
  is added at deploy" — and nothing added it, because no mechanism existed. It is now one
  comma-separated env var, and `CorsBindingTests` asserts the **split**, not the plumbing: a
  `List<String>` bound from one string either becomes the origins you meant or collapses into a
  single comma-joined blob that matches nothing, and both of those start the application.
- **The auth rate limiter is forgeable at the application layer, and only Caddy stops it.**
  `AuthRateLimitFilter` keys its 5/min bucket on `X-Forwarded-For`, falling back to
  `getRemoteAddr()`. `deploy/README.md` acceptance check 4a claimed six logins with a **varying
  forged** header still yield `429`, and that it had been "run locally on 2026-09-14" and passed.
  **It does not pass. A test that asserts it returns 401, not 429** — six forged addresses, six
  fresh buckets. The claim was false and had survived in the doc because nothing executed it.
  The mechanism is also not the one the code appears to use: `server.request.header.forwarded.strategy:
  framework` installs Spring's `ForwardedHeaderFilter` ahead of the security chain, and its wrapper
  extends `ForwardedHeaderRemovingRequest` — so by the time the filter runs, `getHeader(...)` is
  already `null` and `getRemoteAddr()` has been **rewritten from the forged value**. The filter's
  own `X-Forwarded-For` branch is dead code while that property is set, and deleting it would
  change nothing: the trust lives in the property, not the filter. What makes this safe today is
  entirely external and both halves are load-bearing — Caddy with `trusted_proxies` unset discards
  an incoming value and writes the real peer, and `compose.prod.yml` gives the backend `expose`
  with no published port. Publish that port, add a CDN, proxy through Cloudflare's orange cloud, or
  set `trusted_proxies`, and the limit becomes decoration. `AuthRateLimitTests` now pins the **true**
  behaviour rather than the desired one, so it fails the moment the trust model changes — which is
  exactly when the deploy docs need rereading.
  **And "only Caddy stops it" was true for one header out of seven.** On 2026-09-24 three bypasses
  went straight through Caddy as configured for production, each reproduced against a local copy of
  that stack (production itself was not probed): RFC 7239 `Forwarded` (Spring reads it *before* `X-Forwarded-For`; Caddy passed it
  untouched), `X-Forwarded-Prefix` (moved the URI outside the limiter's `startsWith` check), and a
  percent-encoded path `/api/v1/%61uth/login` (raw URI vs decoded routing — no proxy can fix that).
  Fixed in code in two layers, each proven alone — **both deployed 2026-09-29, and check 4c returns
  `429` for all three on production** (`deploy/acceptance.sh`). Caddy strips the four forwarded headers it does not
  write, and the application both ignores them (`ForwardedHeaderConfig`) and matches the path the
  way routing does (`PathPatternRequestMatcher`). **The lesson: a trust boundary is a list of
  everything that crosses it, not the one thing you thought about.** `X-Forwarded-For` alone
  remains Caddy's job.
- **A test that passes is not a test that can fail.** The first career-rank test compared the
  career's positional rank with the board's under every profile and passed — and it still passed
  with the career ranking by *per game* instead of by points, because in every fixture position
  the points leader was also the per-game leader. Found by mutating the comparator and watching
  20 of 20 stay green. The fix was data, not assertions: a one-game receiver who leads on per-game
  and trails on total. Mutate the line a test exists to protect before believing it.
- **Summing in arrival order makes a total depend on the scan.** A ranking added each player's
  weeks in whatever order the sequential scan returned them, and floating-point addition is not
  associative — `0.1 + 0.2 + 0.3 != 0.3 + 0.2 + 0.1`. Upserts and synchronized scans move that
  order, so two players level on screen could swap between requests, and a career rank could
  disagree with the board's. `PointsTally` sums in week order; `PointsTallyTests` pins it with the
  textbook triple. Java-only — the §9 SQL is unchanged.
- **An intercepting route catches the page it intercepts.** The player overlay is
  `@modal/(.)players/[id]`, so a soft navigation to `/players/[id]` *from the full player page
  itself* -- `router.replace` to change `?tab=` or `?profileId=` -- was intercepted too, and a
  second copy of the player opened as an overlay over the page. Every section link and ruleset
  change on a shared link or after a refresh did it; the overlay, which every review opened from
  the board, never showed it. On a page the query is now written with `history.replaceState`, and
  previous/next load a page. **The state argument must be `null`:** passing `history.state` (which
  carries Next's tree) makes Next skip syncing `useSearchParams`, so the URL changed and the view
  kept the old ruleset. Found by a scripted review counting `dialog[open]`, not by reading the code.
- **With a player open over a page, `useParams()` on that page answers with the player's id.** The overlay
  is a route of its own. The league page asked for league 344, which was Josh Allen, showed "No such
  league" behind him, and had no row left to give focus back to. A page something can open over reads
  its own `params` prop. `tests/leagues.test.ts` keeps `useParams()` to the two player pages.
- **`router.replace` with the URL you are already on is a refresh.** Pressing "Season" while on Season
  rebuilt the board under the overlay, so closing it left keyboard focus nowhere. `PlayerWorkspace`
  writes a URL only when it changes. Both found on 2026-12-24 by checking which element had focus after
  Escape; every outline on screen was fine.
- **A parallel slot needs a page for every address, or that address is a 404 on reload.** `@modal/teams/` has one
  empty file for each of My Teams' addresses. One optional catch-all in their place is refused at build: it has
  "the same specificity" as `/teams` (Next 16.5, 2026-12-27). A new page under `/teams` needs one more.
- **A difference of two rounded numbers is not the rounded difference.** Matchup said "ahead by 7.7" over totals
  7.8 apart. `lib/leaguePages.ts` takes the difference of the two figures as they are printed, and rounds as
  `formatPoints` does: `Math.round(x * 10) / 10` and `toFixed(1)` disagree on 77.85.
- **`useSearchParams` on a prerendered route needs a `<Suspense>` boundary, and `next dev` hides
  it.** Dev renders on demand, so a missing boundary works there and fails `npm run build`. `/`
  and `/rankings` wrap the board; its fallback copies the header, control-row and row heights so
  nothing moves when the board lands.
- **A `next dev` started before a route move makes `npm run build` fail on routes that no longer
  exist.** The dev server writes `.next/dev/types/validator.ts`, `tsconfig` includes it, and the
  build type-checks it: after moving `app/page.tsx` into `app/(site)/`, the build died on
  `Cannot find module '../../../src/app/page.js'` while the code was correct. CI never sees it,
  because CI never ran `next dev`. Stop the stale dev server and delete `.next/dev`.
- **A single-file bind mount pins an inode, not a path — so `git pull` does not reach a running
  container.** `compose.prod.yml` mounts `./Caddyfile:/etc/caddy/Caddyfile:ro`. `git pull` replaces
  the file with a new inode and the container keeps reading the old one: on 2026-09-29, after the
  pull, the host's Caddyfile was inode 552587 with four `header_up` lines and the container's was
  552551 with **none**. `caddy reload` would have reloaded the stale config, succeeded, and left
  the three 4c bypasses open behind a step that looked done. Recreate the container
  (`up -d --force-recreate caddy`) and verify by reading the file **inside** it —
  `deploy/README.md` §7. Predicted from reading `compose.prod.yml` while planning the deploy — and
  then measured before reloading, which is the part that counts: the prediction alone would have
  been one more claim nobody executed.
- **A nonce in `style-src` switches `'unsafe-inline'` off.** Next.js's own CSP example puts the
  nonce in both `script-src` and `style-src`. Copied as written, every React `style={}` attribute
  here (`Beam`'s length, `PerformanceChart`'s columns) would silently stop applying, because a
  browser that sees a nonce or hash in a directive ignores `'unsafe-inline'` in it — and style
  attributes cannot carry a nonce. `lib/csp.ts` keeps the nonce out of `style-src` and a test
  pins it. Relatedly, **a CSP header is only half of it in Next.js**: the policy must be set on
  the *request* too, because that is where Next finds the nonce to stamp on its scripts. On the
  response alone the browser enforces a nonce no script carries.
- **A one-use token meets a browser that runs in parallel.** Rotation with reuse detection treats
  a second presentation of a consumed token as theft and revokes the family. A browser presents one
  twice all the time: two tabs opened together share the cookie jar but not memory, and a reload
  that lands after the server rotated but before the new cookie was stored leaves the old one in
  the jar. Both signed the member out, and the concurrent case did it through the `consume()` race
  branch, which revoked without logging — so production would never have said why. The class's
  own javadoc called it "the rare race". Reproduced with two curls on one cookie before anything
  changed; `AuthTests` now pins the reload and the two-tab case, and a replay after the window or
  after the owner moved on still revokes.
- **A request that never finished is not an answer.** The first version of the member hint cleared
  itself whenever a session restore returned false — and `refreshOnce()` returned false for a 401
  *and* for a fetch the browser aborted because the member reloaded. Eight fast reloads left a
  healthy token family on the server and a signed-out member in the browser. Only the server's own
  401 retires the hint now (`refreshOutcome()` in `lib/memberHint.ts`); a 429, a 5xx or an abort
  says nothing about the session. Found by reloading in a browser, not by the tests, which had
  pinned the happy path. The same experiment exposed the rotation race in map.md §5.
