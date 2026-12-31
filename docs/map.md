# The map

**Where everything is.** This file owns nothing. Every fact it
can't own, it links to — so when it disagrees with the doc that owns a fact, the doc wins
and this file gets fixed.

Counts are not written here. `./scripts/session-check.sh` re-derives them, plus the database's own
numbers, in about three seconds. **When it disagrees with this file, it wins.**

---

## 1. Status

Not kept here. Status written into a doc goes stale within days, so it lives where it can be
checked: what ships today is in the [README](../README.md#status), the roadmap and the reasoning
for its order are in [`north-star.md` §10](north-star.md), and live counts (tests, endpoints,
files, migrations, rows) come from `./scripts/session-check.sh`.

---

## 2. The map

### `backend/src/main/java/com/fantasykai/`

`FantasyKaiApplication` — entry point. Supplies the single `Clock`. Since Phase 5a it is no
longer the only `@Bean` source outside `ingest`: `SecurityConfig` owns the chain and the CORS
allowlist, `RateLimitConfig` owns the bucket store. **No cache config yet** — that is Phase 11.

#### `ingest/` — Phase 1

| Class | Does |
|---|---|
| `Ingestor` | One source, pulled for one season. Every one is under the freshness check |
| `IngestService` | Orchestrator. Says which sources each pull reads and in what order, and wraps each in an `ingest_runs` row. One failing stops no other |
| `DailyPull` | What each schedule and the one-shot run do: the ingest, then (mornings) the projections, then the injury calls, then the week's signals, then kickers and defenses. Weather makes no calls, and every pull ends with the signals and the kickers and defenses |
| `NflverseClient` | One HTTP GET of a GitHub release asset, nflverse's or ffopportunity's, + commons-csv parse, unzipped first when the name ends in `.gz`. The whole download, body included, is bounded by `fetch-timeout` on the monotonic clock, and every fetch logs `monotonic_ms` beside `wall_ms`, and the file's own `last_modified` |
| `TeamIngestor` | `teams_colors_logos.csv` → `teams`, including historical abbreviations, and since `V6` the ESPN logo URL (https only) |
| `PlayerIngestor` | `players.csv` → `players`; espn/pfr/nfl/esb ids as `jsonb`, and since `V6` `birth_date` — read but never required, and a malformed one is null: display-only data must not stop the pull |
| `GameIngestor` | `schedules/games.csv` → `games`. 20 of the source's 46 columns; upsert generated from one ordered `List<Field>` |
| `StatIngestor` | `stats_player_week_{season}.csv` → `player_game_stats`. 47 stat columns from one `FIELDS` list |
| `KickingDefenseIngestor` | `stats_player_week` and `stats_team_week` → `kicker_game_stats` and `defense_game_stats` (`V17`): only what `player_game_stats` lacks. Also reads any past season with games and nothing stored, which is the backfill |
| `DefenseFactorIngestor` · `PlayCounter` | `play_by_play_{season}.csv.gz` → `team_game_plays` and `team_game_fourth_downs`, and `snap_counts_{season}.csv` → `defense_game_snaps` (`V18`), this season's, and either of the two before it when nothing is stored for it. `PlayCounter` is shared with the backtest |
| `SnapCountIngestor` | `snap_counts_{season}.csv` → `player_game_stats.snap_pct`, joined on pfr id |
| `PlayerRoleIngestor` | The stat and snap files again → `player_game_role` (`V19`): snaps, plays and expected points added of everybody in either, at every position |
| `ExpectedStatsIngestor` | ffopportunity's `ep_weekly_{season}.csv` → `player_game_expected_stats` (`V19`): what an average player makes of the chances he had. CC BY-SA 4.0, so it is credited and kept apart. Read at 6:00 AM and again at 8:00 PM, because its files are made again in between |
| `PastSeasons` | Makes the first pull of a source added late its own backfill: the current season, then every earlier one with a played game that isn't stored. One season failing costs the others nothing, and the run is still `FAILED` |
| `InjuryReportIngestor` · `RosterWeekIngestor` | `injuries_{season}.csv` → `injury_report`, playoffs included; `roster_weekly_{season}.csv` → `roster_week`. Each rewrites its weeks |
| `InjuryDayIngestor` · `LineDayIngestor` | Copy what was just pulled into `injury_day` and `line_day` (`V12`): one row a day, never deleted |
| `SleeperIngestor` | Sleeper, once a day → `player_day` (`V12`), and hands the player file to the crosswalk. Enforces one player call a day |
| `SleeperClient` | One bounded GET of a Sleeper JSON document |
| `ForecastIngestor` | weather.gov → `game_forecast` (`V13`): one row per forecast issued, for the coming week's games in the US without a fixed roof. Keeps each stadium's forecast address in `venues` |
| `GameWindowForecast` | The lowest temperature, highest wind and highest rain chance over the three hours from kickoff. Null is unknown; a changed format throws |
| `WeatherClient` · `ForecastProperties` | One bounded GET of a weather.gov JSON document, with the site and a contact in the User-Agent |
| `SleeperCrosswalk` | Sleeper's player file → the `sleeper` and `yahoo` ids in `players.external_ids`, matched from the start every time by `PlayerMatcher`. Adds, changes and removes them; `PlayerIngestor` leaves them alone |
| `CsvValues` | Null-safe typed accessors over a `CSVRecord`. **`shortValue` defaults to 0, `shortOrNull` doesn't** — the distinction matters |
| `IntegrityChecks` | Post-ingest invariant: `player_game_stats.season/week` vs the joined game |
| `IngestRunRecorder` | `start` / `succeed` / `skip` / `fail` writes to `ingest_runs` |
| `IngestFreshnessHealthIndicator` | Reads `ingest_runs` back out as an actuator component. **DOWN means degraded, not dead** — which is why `application.yml` carries a `liveness` group for deploy probes |
| `IngestProperties` | `@ConfigurationProperties` + the season-boundary maths |
| `IngestScheduler` | The `@Scheduled` in-season pulls: 6:00 AM, 8:00 PM Monday to Saturday, 11:45 AM Sunday, and weather.gov at 6:00 AM, noon, 6:00 PM and 10:00 AM Sunday, all Eastern. Two threads, so weather.gov holds up nobody |
| `BackfillRunner` | One-shot historical load, `backfill-on-startup=true` |
| `IngestOnceRunner` | One-shot current-season pull with Sleeper and the forecasts, `once=true`; exits 0 or 1 |
| `IngestResult` · `IngestException` · `AssetNotPublishedException` | Result record and the two exception types. The 404 → `SKIPPED` path lives here |

#### `scoring/` — Phase 2 · 15 files

| Class | Does |
|---|---|
| `StatKey` | **The 13 scorable stats.** Simultaneously the validation allowlist, the `double[]` index and the DB column name |
| `Ruleset` | Record: version, base rates, position overrides, bonuses. Owns `canonicalHash()` |
| `RulesetJson` | Reads/writes the `scoring_profiles.rules` JSONB. Rejects unknown keys rather than ignoring them |
| `RulesetValidator` | Bounds: rates ±10, bonus points ±20, ≤20 bonuses, threshold ≤1000 |
| `ResolvedRuleset` | Compiled form — a `double[]` per position. Version-dispatched `compile()` |
| `ScoringEngine` | Static and pure: one dot product + threshold bonuses. **Never rounds** except in `roundForDisplay` |
| `ScoringProfiles` | Loads a profile, validates, compiles, caches by id |
| `StatLine` · `Bonus` | Records: one player-week, one threshold bonus. `Bonus.reachedBy` is the one definition of "the line reaches the threshold" (at it, not past it): the engine pays by it and `ExplainedScore` reports by it |
| `ExplainedScore` | A scored line with its parts: each stat as value × rate = points, and a `BonusLine` for each bonus that bears on the line (it has some of the stat, or the bonus was paid) with whether it was reached. Parts, then reached bonuses, summed in order, are the engine's total to the bit |
| `StreamerStat` · `StreamerRules` · `StreamerScore` | Kickers and defenses: the only place their stats are named; a rate for each and a table for points and yards allowed, with Sleeper's defaults; a scored line with its parts. A table is averaged over a spread, so it works for any tiers |
| `InvalidRulesetException` · `NoSuchProfileException` | Drive the 422-vs-404 split |

#### `query/` — Phase 3 · 20 files

| Class | Does |
|---|---|
| `PlayerQueryRepository` | Every read the API makes, as parameterized JDBC |
| `InjuryQueryRepository` · `InjuryCallRow` | A week's stored calls, each with both men's projected stat lines, and practice by the day we read it, up to the day of the game |
| `GameQueryRepository` · `GameRow` | A week's games with their stadium and newest forecast. A forecast counts only while its `kickoff_at` is still the game's, and newest is by `issued_at`. `GameRow` also says what the line expects of each side, what is overhead, and whether the forecast can reach the field: the Games page and the week's signals both ask it |
| `StreamerQueryRepository` | A week's stored kicker and defense lines with their reasons, and the lines a lineup needs. How often a kicker is rostered comes from `player_day` |
| `VenueSql` | The rule for a game played abroad but filed under the home team's stadium. Shared with `ForecastIngestor` |
| `StatColumns` | Generates the `SELECT` list from `StatKey`; reads a `ResultSet` into `double[]` by name |
| `PlayerSort` · `RankingScope` · `ScoringPosition` | **The three whitelists.** Each resolves a request string to an enum constant or throws |
| `ScoringProfileQueryRepository` | Preset metadata only — never the `rules` column. **Phase 5 grew it `OR user_id = ?`, bound in the query** — a member sees the presets and their own; since 2026-09-29 a logged-out caller never reaches it |
| `ScoringProfileWriteRepository` | Insert / update / delete a user's own profile. Phase 5 |
| `DuplicateProfileNameException` | Two profiles with one name, for one owner |
| `ScorableRow` · `PlayerRow` · `GamelogRow` · `PositionWeekRow` | Row records. `PositionWeekRow` is the career's lean position-wide scan: id, season, week, the 13 stats |
| `Usage` | Attempts, completions, carries, targets — volume, **deliberately not `StatKey`s**. The only place those four columns are named on the read path |
| `InvalidQueryParameterException` | A name that isn't on a whitelist |

#### `api/` — Phase 3 onward · 33 files

| Class | Does |
|---|---|
| `RankingsController` · `PlayerController` · `ScoringProfileController` | **Nine endpoints** — 6 public `GET` plus, since Phase 5, three profile mutations behind `@PreAuthorize` |
| `BoardController` | The member board: `/rankings`' rows plus what the board shows beside them — position ranks, recent form, the last four weeks, volume |
| `ProjectionController` | `GET /projections` and `GET /players/{id}/projection` (Phase 6, members only): routing and parameter validation, nothing else |
| `GameController` · `GameWeek` | `GET /api/v1/games?season=&week=`, the week being played by default: what the line expects of each team (`total / 2 ± spread / 2`, unrounded), its quarterback (`StartingQuarterbacks`, null when the depth chart does not say) and `returningQuarterback` (its regular one, healthy again with no game status but not back on top of the chart; nearly always null), the line, the stadium and the latest forecast. The forecast is sent only for a game known to be outdoors. The players who change most are still to come (P8) |
| `InjuryController` · `InjuryWeek` | `GET /api/v1/injuries?season=&week=&profileId=`, the week being played and Half PPR by default: each hurt player's odds, what they rest on and how many cases, the odds after each kind of practice, practice by day, his status, what he scores if he plays, the next man, his usual and (quarterbacks and backs only, and not behind a starter who is on reserve with no practice on the report) what it becomes if he sits, the percent of Sleeper's leagues that roster each of them, and the league's own report. The multipliers go on the stat line before it is scored, so bonuses move with it. No points in the playoffs, which have no projections. A `LOW_USUAL` player has his practice, status, usual points and report, no odds and no next man, and a `note` that says why |
| `StreamerController` · `StreamerWeek` | `GET /api/v1/streamers?season=&week=&leagueId=`, the week being played and Sleeper's default scoring by default: every kicker and defense, best first, with the parts of its points, and the average one's points and what the line, the opponent or the weather, and recent form added. With a league it is scored under that league's settings and says who has him; `league.unmatched` counts rostered players we could not match, any of whom can look free. 404 for a league that is not yours, 400 for a league of another season. **No field compares a pick with a drafted one, and none may** ([`perf/streamers.md`](perf/streamers.md)) |
| `CurrentWeek` | The week being played, for `/games`, `/injuries` and `/streamers` asked without one |
| `VersionController` | `GET /api/v1/version`, the one read open without an account: `commit` and `builtAt` from `build-info.properties`, which the build writes (`pom.xml`: git in the project directory, or the Docker build's `GIT_COMMIT`). A value the build did not record is `null`, never a placeholder |
| `ProjectionsService` | Takes the week from `CurrentTargetWeek` (the job's resolver, cached 60 s), reads that week's stored lines or else the newest earlier week of the season (`STALE`), puts the week's signals on each raw line (`ThisWeek`) and scores it on request under the caller's ruleset; availability, `StartingQuarterbacks` for a quarterback, and on the day of his game Sleeper alone, once the official report covers his team, decide who the board ranks, never the line; sorts on the unrounded total then player id (`BOARD_ORDER`), then pages. Builds the board's envelope (week, `dataThrough`, `generatedAt`, `availabilityAsOf` from `ingest_runs`) and `rowsWeek` (the week the served rows are for) and `excluded` (`unavailable` and `backups` from the served lines; `noHistory`, `bye` and `notProjected` from the roster, the target week's games and `JdbcProjectionInputs`' own history reader, known only for `READY`, `null` otherwise). `withRanks` places every ranked line once over the whole week, before any filter, search or page (`rank`, `positionRank`; `null` for an unranked line). A player's page also carries his line under Standard, Half PPR and Full PPR (`presets`). A corrupt history makes `noHistory` unknown and is logged, never a 500 |
| `ProjectionRow` · `ProjectionBoard` · `PlayerProjectionResponse` | The projection response records. `ProjectionRow` carries `parts` and `bonuses`, its place (`rank`, `positionRank`), its `usage` (volume, never scored), and what moved it: `usual`, `reasons` and `other` add up to `points`. `starter` is who starts instead of him, on a quarterback the depth chart keeps off the board. `outOnSleeper` marks one only Sleeper has out, on the day of his game, or on any day for a quarterback it lists first: he keeps his place until this week's official report covers his team. Its `rawPoints` (the unrounded sort key), `dataThrough`, `stats` (this week's line, which the preset strip scores) and `benched` (whether the chart, or Sleeper alone, keeps him off) are never serialized. `ProjectionBoard.Excluded`, `PlayerProjectionResponse.PresetPoints` |
| `ProjectionSource` | Which method made a projection: id (≤ 40 chars, versioned), label, `summary`, and a `TypicalError`: the metric (PPR MAE) and a list of `ErrorFigure`s, one per `FigureKind`: `IF_HE_PLAYS` (5.5, the research's population P) and `BEFORE_KICKOFF` (5.9, the same players with those who then sat counted as zeros, P0), each with its population and three measurements pinned to the committed reports. A headline is constructible only within 0.2 of every measurement of its own figure |
| `RankingsService` | Scores every player-week in Java, aggregates per player, sorts, pages; then looks up the page's ESPN ids by primary key |
| `PlayerService` | Player list, detail, the scored game log, and the **career** — regular-season totals plus season and weekly positional ranks from one position-wide scan |
| `PointsTally` | One player's points, **summed in week order**, and the one ranking comparator (points desc, id asc). Shared by rankings and career, so a career's positional rank equals the board's by construction |
| `Ages` | Age on 1 September of a season — the one rule |
| `ApiExceptionHandler` | RFC 7807 `problem+json` over `ResponseEntityExceptionHandler` |
| `PageResponse` | Generic page envelope. `DEFAULT_SIZE=50`, `MAX_SIZE=200` |
| `RankingRow` · `PlayerSummary` · `PlayerDetail` · `GamelogWeek` · `GamelogResponse` · `CareerResponse` · `CareerSeason` · `CareerWeek` · `ScoringProfileSummary` | Response records |
| `PlayerNotFoundException` | 404 |

#### `injuries/` — roadmap P5 · 7 files

How right the odds are, and the bar they had to pass, is [`perf/injury-odds.md`](perf/injury-odds.md).

| Class | Does |
|---|---|
| `InjuryOdds` | The odds he plays: a reserve list, then the team's game status, then his last practice. Pure, and what the backtest tested. Also both multipliers |
| `InjuryRates` · `InjuryConfig` | The frozen file, `resources/injuries/injury-odds-v1.json`, read at startup. Written by `backtest.sh injuries-validate`, never by hand; new rates are a new file and id |
| `BodyPart` · `Practice` | The report's words → the group or the kind of practice. An unknown practice is null, never "none" |
| `InjuryCallJob` | After each pull that can change one: a call for every hurt player with 7 usual points whose game has not started, in one transaction. One with fewer who is on half of Sleeper's teams or more is listed as `LOW_USUAL`, without odds. Picks the next man off Sleeper's chart. Recorded in `ingest_runs` as `fantasykai.injury-calls` |
| `InjuryCallRepository` | Writes `player_week_call` (`V14`, `V15`), and locks each row at its kickoff |

#### `signals/` — roadmap P7 · 10 files

What moves a player off his usual numbers this week. How much each is worth, and the bars they had to pass, are
[`perf/week-signals.md`](perf/week-signals.md) and, for what the site uses now,
[`perf/week-signals-v2.md`](perf/week-signals-v2.md). The bar for 2027, and a limit on his role that didn't help, are
[`perf/week-signals-limits.md`](perf/week-signals-limits.md).

| Class | Does |
|---|---|
| `WeekSignal` | **The six signals, in the order they are applied**, and why one can be skipped. The names are the table's and the API's |
| `WeekSignals` | What each one multiplies a stat line by. Pure, and what the backtest tested |
| `RecentRole` | His snaps, plays and chances in the games before this one, weighted as his usual points are. What ROLE and EPA are made from |
| `SignalRates` · `SignalConfig` | The frozen file, `resources/signals/week-signals-v2.json`, read at startup. Written by `backtest.sh signals-v2-choose`, never by hand; new effects are a new file and id. `week-signals-v1.json` stays, because the first version's backtest writes it |
| `ThisWeek` | A usual line with its signals on it, and what each is worth under one league's rules: the score after it less the score before it |
| `WeekSignalJob` | In every pull, before the kickers and defenses: the signals of everyone projected whose game has not started, in one transaction, from what is stored. What it can't work out it skips and says why. Recorded in `ingest_runs` as `fantasykai.week-signals` |
| `WeekSignalRepository` · `PlayerSignal` · `SignalInputs` | Reads and writes `player_week_signal` (`V16`, `V19`), and locks each row at its kickoff. `SignalInputs` is what each multiplier was made from |

#### `streamers/` — roadmap P9 · 6 files

What the model may claim, and the bar it missed, is [`perf/streamers.md`](perf/streamers.md).

| Class | Does |
|---|---|
| `StreamerModel` · `StreamerConfig` | The frozen file, `resources/streamers/streamers-v3.json`, read at startup; `streamers-v2.json` stays for games that kicked off under it: a stat line from the inputs, the line after each reason, and the spread of points allowed. Pure, and shared with the backtest. Written by `backtest.sh streamers-refit-v3`, never by hand; a new fit is a new file and id |
| `StreamerForm` | Recent form: the weighted average of a team's or kicker's last 34 games, and who a defense's starters are. Shared with the backtest |
| `StreamerInputs` | The same inputs from the database: form, the line, the forecast, the roof, how many of a defense's starters are out (null when it can't be known), the facts shown under `notCounted`, and who kicks (the healthy one highest on the chart, else the last to kick, else nobody) |
| `StreamerJob` | After every pull: every kicker and defense for the week being played and the rest of the regular season, in one transaction. Recorded in `ingest_runs` as `fantasykai.streamers` |
| `StreamerRepository` | Writes the two projection tables, and locks each row at its kickoff |

#### `auth/` — Phase 5a/5b, and deleting an account · 21 files

| Class | Does |
|---|---|
| `SecurityConfig` | **The filter chain, and it is default-deny.** `permitAll` on an explicit short list — since 2026-09-29 only `/api/v1/auth/**` and health, every read included in `authenticated()`; since 2026-12-02 also `GET /api/v1/version`, that exact path — so a new endpoint is private until someone lists it. Also the CORS allowlist and HSTS. The chain bean is `@ConditionalOnWebApplication(SERVLET)` — the headless ingest entrypoint has no `HttpSecurity` and died on it for three days; `@EnableMethodSecurity` stays unconditional on purpose |
| `AuthController` | Register · login · refresh · logout · delete-account. Access token in the body, refresh token in an `HttpOnly` cookie — the asymmetry is the design, not an inconsistency |
| `AuthDtos` | The codebase's **first request bodies**, which is why §8's `@Valid` row starts mattering here and not in Phase 3 |
| `JwtService` | Issues and verifies the 15-minute HS256 access token. **Pins `Jwts.SIG.HS256`** — `hmacShaKeyFor` otherwise picks the algorithm from the key's length, so the env var would decide it |
| `JwtAuthFilter` | `Authorization: Bearer` → security context. No token passes straight through unauthenticated; the chain decides what that may reach. A token whose account is gone is a 401 like any bad one, so a deleted member is out at once: one primary-key lookup a request |
| `RefreshTokenService` | Rotation with reuse detection. **`noRollbackFor = InvalidTokenException`** is load-bearing — a plain `@Transactional` undid the family revocation on the way out |
| `RefreshTokenRepository` | The `refresh_tokens` table from `V5`. Hashed at rest, never the token itself |
| `ExpiredTokenCleanup` | 4:30 AM Eastern, all year: deletes the rows that have expired. One that has not stays, used or revoked, because finding it is how a stolen one is caught |
| `AccountDeletion` | A member and everything of theirs, in one transaction. The sign-ins go first, or a refresh in another tab could deadlock with it |
| `UserRepository` | The `users` table `V1` created and nothing touched until now. `JdbcTemplate`, deliberately — north-star §5a |
| `AuthRateLimitFilter` | Two buckets per IP. **Strict, 5/min**: login, register and every other `/api/v1/auth/**` path, so guessing passwords and enumerating emails share a count — and an endpoint added later is limited on day one. **Loose, 30/min**: refresh and logout, named in an allowlist (since 2026-09-29; page loads spend refreshes). Matches paths the way routing does (`PathPatternRequestMatcher`) — a raw-URI `startsWith` let `/api/v1/%61uth/login` skip it |
| `ForwardedHeaderConfig` | Replaces Boot's `ForwardedHeaderFilter` registration with an **allowlist**: only `X-Forwarded-For/-Proto/-Host`, the three Caddy writes, are believed. `Forwarded` and `X-Forwarded-Prefix` bypassed the limiter through Caddy until 2026-09-24 |
| `RateLimitConfig` | Bucket4j's Redis store, on Lettuce directly — `RedisTemplate` lacks the compare-and-swap Bucket4j needs. Resolved lazily, so a Redis outage costs logins and not the site |
| `AuthProperties` | `@ConfigurationProperties`. **Refuses to start** without a ≥32-byte `JWT_SECRET`; no committed default |
| `Problems` · `ProblemAuthenticationEntryPoint` · `ProblemAccessDeniedHandler` | RFC 7807 for the filter-chain paths, which run before `DispatcherServlet` and so never reach `ApiExceptionHandler` |
| `InvalidTokenException` · `EmailAlreadyRegisteredException` · `WrongPasswordException` | Absent, expired, forged or replayed token · a duplicate registration · the wrong password for deleting an account, a 403 so that the site doesn't take it for an expired session |

#### `leagues/` — League plan S1 and S4a, and the league pages · 53 files

| Class | Does |
|---|---|
| `LeagueProvider` · `LeagueSnapshot` · `LeagueScoring` | The platform seam. A provider is pure -- it returns a league already translated (scoring as a `Ruleset`, slots as `RosterSlot`s) and its remaining schedule, carrying **no points**. One whose members have accounts to look up is `WithAccounts`: Sleeper is, ESPN is not |
| `SleeperLeagueProvider` | Sleeper's public API: username → stable `user_id`, leagues, and a four-call fetch (league, users, rosters, state) plus one call per unpaired schedule week. Validates every user-supplied URL part before building it |
| `SleeperScoringMapper` · `Unmodeled` | Sleeper settings → `Ruleset`: exact keys, yardage bonuses, per-position reception premiums, return TDs (approximate, and says so). Every other non-zero setting is **reported, never dropped**, grouped for the member. Invalid scoring is refused, never clamped |
| `EspnLeagueProvider` · `EspnLeagueParser` | **S4a.** A public ESPN league by its link or number, in one unauthenticated call. A 401 is `LeaguePrivateException`. The parser is pure, serves links and files alike, checks every value before the database can, and never quotes one in a message. Defense ids are −16000 − ESPN's team |
| `EspnJson` · `EspnUpload` | **S4a.** ESPN's document read token by token down to the fields we use, so members' names, account ids and stats never become objects; with a most for every list. `EspnUpload` reads the request body itself, 1 MB and no more. A member can keep 50 leagues from files (`LeagueService`) |
| `EspnScoringMapper` · `EspnStats` | **S4a.** ESPN's scoring numbers → `Ruleset`, and kicking and defense → the settings `StreamerRules.fromEspn` reads. Prices for one position are keyed by position, not lineup slot. What is left is reported under `espn_<number>`, with our words for all 235 numbers |
| `RosterSlot` | Lineup slots and who may fill them, including three overlapping flexes. Separate from `ScoringPosition`, which stays a filter whitelist |
| `LeagueHttp` | The only outbound client: four allowlisted hosts in code, https only, **redirects refused**, a 2 MB cap (40 MB for ESPN, read as it arrives and never held whole), a 10 s timeout. Logs a host and a status, never a URL |
| `LeagueLimits` | Redis buckets: Sleeper's budget **shared by every member** (600/min; Sleeper limits by IP), ESPN's the same (120/min, the owner's number) and one sync per league per 5 minutes. Fails closed |
| `LeagueService` | Import, sync, read, delete. Network first, then **one transaction**; ownership checked before a sync spends its cooldown; a Sleeper league is checked against the account's own leagues. An ESPN league has no account, so the member says which team is theirs. A league from a file is refreshed by another file, and its sync is a 409 |
| `LeagueRepository` | Every league table, every statement filtered by `user_id`. Roster ids resolve override-first, then a stored id of the league's platform held by exactly one player |
| `LeagueController` · `LeagueDtos` · `LeagueExceptionHandler` | Eight routes under `/api/v1/leagues`; problem+json scoped to the two league controllers |
| `EspnLeagueController` | **S4a.** `POST /leagues/espn/preview` and `/leagues/espn` by link, `/leagues/espn/file/preview` and `/leagues/espn/file` from a file. The previews store nothing |
| `LeagueProperties` · ten exceptions | Configuration; 400 / 403 / 404 / 409 / 413 / 429 / 502 / 503. A private league is a 403 and never ESPN's own 401, which our site would take for an expired session |
| `RestOfSeason` | **S2.** Everybody's expected points for every week left, through the league's final, under the league's ruleset: the provider's line from his games before the first unplayed week, 0 on a bye, 0 in the first week when Out, 0 every week on a reserve list. This week is the number Rankings has, signals and all; every later week is his usual line. Reads by player id (the stats PK), never the job's scan; stores nothing. A kicker's and a defense's points come from their stored line for each week, and are 0 in a week with none |
| `LineupOptimizer` | **S2.** The best lineup for one week, exact (Hungarian). Matches exhaustive search on 500 random rosters; greedy loses on overlapping flexes. K and DST are slots like any other since P9; individual defenders are listed, unfilled, equal for every team |
| `TeamNeeds` | **S2.** `GET /leagues/{id}/needs`: every team's best lineup every remaining week, each starting slot averaged, the member's against the league median. 409 without a ruleset. K and D/ST are `modeled` once anyone at that position has a projection |
| `LeagueRosters` · `LeagueStreamerRules` · `TeamDefense` | **P9.** Who has whom, with the league's own kicking and defense rules, read with its platform's table for points allowed, or Sleeper's defaults for a side it does not pay. A defense is a negative candidate id, so it can never be mistaken for a player |
| `LeagueWeeks` · `PlayoffRounds` | Where a league is in its season, and which weeks are left. The last week is the platform's own when it said one (`V20`), else worked out from when its playoffs start and how many teams are in them |
| `LeagueLoader` → `LeagueNow` | A member's league for one request: rosters, slots, games, byes, everybody's points, and the only `lineup()` the four pages use. K and D/ST count when every team has one we can project, and are named in `notCounted` when not: `uncounted()` still says who starts there. `firstOpen()` is the first week a lineup can still be changed |
| `LeaguePages` · `LeaguePageController` · `LeaguePageDtos` | `GET /leagues/{id}/table`, `/matchup`, `/roster` and `/waivers?try=add:drop` (ten at most). A finished league's are what the season's numbers were. A league with no team chosen is a 409 on the last three |
| `Pickups` | What a free player adds in the first week he can still play for the team: that week's best lineup after, with the drop gone, less the best before. The drop is whoever costs least over all the weeks left; never somebody on injured reserve, never one it just added, and never one paid for with the weeks after. Worth suggesting from 0.2 points, one to a position, three at most |
| `NextMoves` · `RosterFacts` · `WeekPlayed` · `RankedPlayers` | Roster's "Do these next", in order and each with the ones before it done; a player's last three games and snaps; a week's games and what was scored in them; everybody's rest-of-season place at his position |
| `ProjectionUncertainty` | **S2.** σ = a + b·μ by position, fitted on production's own error 2021-2025 (`backtest.sh uncertainty`); the QB–pass-catcher correlation. Read by S3 |
| `WinProbability` | **S3 held.** Normal matchup model and stack covariance. No trade endpoint or evaluator: three calibration attempts failed; see `perf/trade-calibration.md` |

### Everything else

```
backend/src/main/resources/
  application.yml                  datasource, flyway, ingest config
  db/migration/                    V1 schema · V2 ingestion support · V3 presets · V4 Vegas
                                   columns · V5 auth · V6 birth date + team logo …
                                   V16 week signals · V17 kickers and defenses
                                   V18 what streamers-v3 knows about a defense
                                   V19 role and EPA signals
                                   V20 a league's playoffs, and its own points for and against
backend/
  Dockerfile                       multi-stage, Temurin 25, Alpine runtime. arm64 + amd64;
                                   3.82s from docker restart to a 200 on liveness
  .dockerignore
deploy/                            Phase 5d
  compose.prod.yml                 Postgres + Redis + backend + Caddy. restart: unless-stopped is
                                   load-bearing -- @Scheduled needs a live JVM
  Caddyfile                        TLS, and a warning against adding trusted_proxies
  README.md                        the runbook, the OCI firewall trap, the acceptance checks,
                                   §7 redeploying a running stack (and the bind-mount inode trap),
                                   §10 the nightly backups
  backup.sh + fantasykai-backup.*  one checked pg_dump a night, keeps 14; the systemd timer
  backup-serve.sh                  the only thing the Mac's backup key can run
  acceptance.sh                    the §6 checks as one command, run from the laptop; `?` for a
                                   check it cannot run, never PASS
frontend/                          Phase 5c. Next.js 16 App Router, TypeScript 6, Tailwind 4
  src/proxy.ts                     runs before every page: mints the CSP nonce and sets the policy
                                   on the request (Next stamps its scripts from it) and response
  src/lib/csp.ts                   the Content-Security-Policy as one pure, tested function --
                                   and why a nonce, and why none in style-src
  src/lib/theme.ts                 dark, light or Auto, kept in the browser. THEME_SCRIPT runs in
                                   <head> with the request's nonce, so a light page is never dark
                                   first; useTheme.ts is the choice inside the app. / is always dark
  src/lib/apiBase.ts               API_BASE, the one definition api.ts fetches from and the
                                   policy's connect-src allows
  src/lib/memberHint.ts            the fk_member hint: a non-secret "has signed in here" cookie
                                   on www. Skips /auth/refresh for visitors who never signed in,
                                   and lets proxy.ts route before render. A hint, never a gate
  src/lib/api.ts                   the only place the access token lives, and it is memory-only
  src/lib/auth.tsx                 trades the HttpOnly refresh cookie for a token on load
  src/lib/queries.ts               TanStack Query hooks; useProfiles waits for the session
  src/lib/ruleset.ts               the ruleset document + a mirror of RulesetValidator's bounds
  src/lib/board.ts                 what the board derives, never invents: positional rank,
                                   % of leader, tiers (natural breaks over the top 60), and a
                                   per-game quality band against 12-team starter lines; the
                                   two figures' names (figureLabels), one definition for the
                                   board and his page. Any list of points can be cut into tiers
  src/lib/bands.ts                 which box a figure is printed in: a game's points at 20, 14 and
                                   8 in PPR and moved with any other scoring, a box-score figure by
                                   heatBands' quarters, a kicker's or a defense's by quarters of the
                                   list. Judged as it is printed. usePointBands (queries.ts) works
                                   a member's own scoring out from last season
  src/lib/boardColumns.ts          Rankings' columns, each figure in them and what it is sorted by
  src/lib/usePreviousRanks.ts      where everybody stood under the last ruleset, for the moves
  src/lib/teamColors.ts            each team's colour (nflverse) and the ink that reads on it
  src/lib/stadiumPhotos.ts         the photo of each of the thirty stadiums, and whose it is
                                   (public/stadium, licences in its CREDITS.md)
  src/lib/compactRow.ts            a season's row said out loud: its accessible name, one line
                                   ("1, Bijan Robinson, RB1, Falcons, 312.4 points, 26.0 per game")
  src/lib/headlines.ts             every page's headline, read off what the API returned: the
                                   answer, never the page's name (DESIGN.md)
  src/lib/light.ts                 "points are light" as arithmetic: how far a beam reaches, how
                                   bright a week's lamp burns -- held to the design's own drawings
  src/lib/positions.ts             a position's name, plural and colour; ordinals
  src/lib/teams.ts                 "Lions" for DET, "at Bills" for a matchup
  src/lib/useSettled.ts            keeps a headline on the rows still on screen while the next load
  src/lib/useMediaQuery.ts         a media query kept in step (useSyncExternalStore); a list's panel
                                   is beside it or a sheet by it, at `wide` (1180px)
  src/lib/useModalDialog.ts        a <dialog> that opens with its component, for the player view
                                   and a list's sheet
  src/lib/season.ts                currentSeason() -- mirrors IngestProperties.seasonFor, so
                                   no page pins a season literal again
  src/lib/profiles.ts              profileLabel(): presets Standard -> "0 PPR", Full PPR -> "PPR"
                                   (display only; stored names unchanged)
  src/lib/playerStats.ts           the position-aware box-score columns, one definition for
                                   the game log, the career table and the season line
  src/lib/player.ts                age, season to open on, playoff round names, his last name
  src/lib/boardParams.ts           the board's URL state: parse against whitelists, serialize
  src/lib/boardReturn.ts           sessionStorage note of where the board was left, for back
  src/lib/landing.ts               where signing in sends you, and safeNext() -- the sign-in
                                   redirect, resolved twice so `/..//evil` cannot come out as a host
  src/lib/useHydrated.ts           false until the page's script runs: the sign-in button waits for it
  src/app/opengraph-image.jpg      the picture a shared link shows, on every page; drawn with its
                                   words (.alt.txt) by scripts/link-picture.mjs from heroData
  src/lib/useNextParam.ts          ?next= read without useSearchParams (prerendered routes)
  src/lib/games.ts                 what a line and a forecast say: a stadium's light by the points
                                   expected in it, when weather is loud, the wording, the headline.
                                   Read by the Games page and the landing alike
  src/lib/gameLayers.ts            what can light the Games map (points, weather, hurt, stars, the
                                   member's own team), who each counts, and its words
  src/lib/leaguePages.ts           a league's four pages in words: the gap, why a man has no points,
                                   what to do next, and the moves being tried as an address
  src/lib/lastLeague.ts            the league My Teams opens on: the last one open, else the first
  src/lib/useMyLeague.ts           the member's league with its rosters, for whose player is whose
                                   on Games and Injuries. Both are whole without it
  src/lib/injuries.ts              the Injuries page's words and rules: its URL, a chance and its
                                   "as it stands", the next man with or without a number, the
                                   days, my matchup, the backups to add, the order they are in,
                                   and what to do about a player off his odds
  src/lib/bodyParts.ts             which part of the body a report's injury means, for BodyFigure
  src/lib/streamers.ts             the Kickers and defenses page's words and rules: its URL, who is
                                   listed, the headline, the reasons as a list that adds up, and
                                   what is good to know but not in the points. The page gives the
                                   test's result against drafted defenses, 2018 to 2025 and 2026
                                   together, never one alone (owner decision 2026-12-25). It makes
                                   no such claim for kickers (docs/perf/streamers.md)
  src/lib/injuryRates.ts           the landing's practice rates and case counts, copied from the
                                   frozen injury-odds-v1.json; tests/injury-rates.test.ts holds
                                   the two together
  src/lib/weekChanges.ts           what the week did to a player's points: every reason's name, its
                                   figure and its words, and the list that adds up. Rankings, his
                                   page and Injuries all read it, so they say the same
  src/lib/weekProfile.ts           the ruleset last chosen on any page: useSelectedProfile falls
                                   back to it, so a player's points match from page to page
  src/lib/statNames.ts             every scorable stat in words, for the ruleset builder
  src/lib/heatBands.ts             generated: the heat tables' box-score cut-offs, from 2023-25
                                   regular-season games by fantasy-relevant players
                                   (scripts/heat-bands.sql | heat-bands.mjs regenerates it)
  src/lib/movers.ts                the biggest moves between two boards' API ranks (top 60)
  src/lib/boardSequence.ts         the board's visible order when a player was opened, for the
                                   player view's previous / next (sessionStorage)
  src/lib/playerView.ts            the player view's derived facts: ?tab= (the section opened
                                   on), week slots and gaps, the last 17 games across seasons,
                                   starter weeks, the season as lamps, a figure's step on the
                                   four-step scale its box is coloured by
  src/lib/authErrors.ts            one wording for a failed sign-in or sign-up
  src/app/fonts/                   Mona Sans with both axes (Fontsource latin subset, OFL) and
                                   kai-zero, the one plain zero that goes first in the stack;
                                   self-hosted through next/font/local
  src/app/globals.css              the design tokens (DESIGN.md): the dark and the light palette and
                                   the pieces' own parts, type roles and lamps as @utility, the page's width,
                                   every size the signed-in site has on a laptop (`lap:`), in one list,
                                   and the four animations, all off under reduced motion.
                                   Tailwind's palette is removed, so a colour that is not a token
                                   draws nothing; tests/look.test.ts fails on one
  src/app/(app)/@modal/            the overlay slot: (.)players/[id] shows a player over the board
                                   (an intercepted route on his own URL); rankings/, profiles/,
                                   injuries/, streamers/ and more/ clear it when the bar's links are followed; default.tsx for loads
  src/components/                  RulesetBuilder, RateInput, Movement, Attribution, AuthForm
                                   (sign in and sign up) with its PasswordField, quality.ts (how
                                   bright a season is, and the words for it)
    shell/                         AppShell (a skip link to `main`, the nav, the page, the link to /sources, the
                                   tab bar), TopNav (brand, the pages, the theme from lg, AccountButton; from
                                   md to xl it has the tab bar's list), TabBar (four pages and More under
                                   the thumb, below md), Brand (five
                                   lamps and the name), nav.ts -- one nav definition for both, of
                                   what exists only. RequireAccount -- the website's sign-in gate
    map/                           StadiumMap: the dark country with a light laid over it for every
                                   game (public/map, placed by layers.json; both copied from
                                   docs/kai/assets/map). A drawing for a pointer; what it says is
                                   always written beside it
    games/                         GamesWorkspace (the days, the layers, the map, "Play the week"),
                                   GameStrip (every game to choose from: the map's keyboard and
                                   screen reader way in), GamePanel (the open game: where, the line,
                                   the weather, whose players are in it, each team's best five)
    injuries/                      InjuriesWorkspace (the filters, the days, already out),
                                   InjuryTable, InjuryPanel (the open player: beside the list from
                                   `wide`, a sheet over it below that)
    streamers/                     StreamersWorkspace (both lists; the opponent and the coin flip
                                   are behind its info button), PickRow (one defense or kicker, opening its reasons),
                                   PickReasons (the points as a list that adds up, then what is
                                   not counted)
    landing/                       the landing page: SiteHeader, HeroMap (a captured week on the
                                   map and a card that reads one game out), PracticeBulbs (three
                                   bulbs as bright as the rates), heroData (every capture, written
                                   by scripts/capture-landing.mjs)
    ui/                            the shared pieces. DESIGN.md's: Beam, PracticeLamp + PracticeWeek
                                   and OddsFork, Bulb (a chance as light), BodyFigure (where he is hurt), WeekLamps, Segmented (native radios),
                                   StatBox, TeamChip, StadiumPhoto, SidePanel (a list page's panel: beside
                                   the list, or a sheet over it below `wide`), PageBar (a list page's
                                   name and controls), ListTable (what every list's table is made of:
                                   the frame, the heads, the rows, the arrow keys), DetailPanel (the older
                                   pages' one panel), About (the info button in a page's bar and
                                   the dialog it opens: what the numbers are, never under the list),
                                   ThemeSwitch. Around them: PageHead, Section, Figure,
                                   PosLabel, PosTag, ScoringLink ("Change scoring": the browser's own menu
                                   of rulesets under a link in a line of text) and ScoringSelect, Select + SeasonSelect, Tabs + TabPanel,
                                   StatusMessage + Skeleton, FormError, Icon (inline SVG),
                                   buttons.ts (button, field and link looks)
    rankings/                      RankingsWorkspace (the /rankings page: this week's players, its
                                   kickers and defenses, or a season's under any address that names a
                                   season, a window or a view; its filters write the URL through
                                   router.replace -- a bare replaceState broke the overlay's
                                   interception, measured 2026-10-20), BoardControls, BoardTable (one
                                   table for every list: sticky sortable headers, tiers, a link or a
                                   button per row, up and down arrows), rows.tsx (each list's row in
                                   the table's terms), Panels + PanelParts (the chosen row: his number
                                   and what it is made of, his role, his last four weeks), Method (how
                                   the points are made and what the colours mean), MoversStrip, ShowMore
    player/                        PlayerWorkspace (the player view: a page, or the overlay over
                                   the list), PlayerOverlay (the <dialog>, closed through
                                   history), PlayerHead (his name, his game, the chance he plays
                                   and its bulb), WhyPoints (his number as a list that adds up),
                                   WillHePlay (practice, the odds fork, who plays if he sits, the
                                   report; and for a man ruled out, InHisPlace: the page leads
                                   with who is in for him and that man's own number),
                                   HisSeason (a lamp a week, byes told from missed games by
                                   each week's schedule), and a tab each for PlayerTables +
                                   StatTable (the game log and career, every figure in a box
                                   coloured by how good it was), PerformanceChart (last 17 games across
                                   seasons, or one season; dependency-free columns) and
                                   ScoringCompare (one season under every ruleset, as beams)
  src/app/                         (site): / -- the landing page and its header
                                   (auth): /login /register -- the form over the map picture
                                   (app): /rankings /games /injuries /streamers /players/[id] /teams; /week goes to /rankings
                                   /teams/[id] and its /matchup /roster /waivers, /teams/add, /profiles /more (the phone's
                                   fifth tab) -- the top nav, and behind RequireAccount
  tests/                           node --test (npm test): the pure libs; the shared pieces and
                                   both navs, rendered (support/components.ts teaches node JSX
                                   with the TypeScript already here); contrast read off the
                                   tokens (a11y); DESIGN.md held to the source (look); the
                                   laptop's list of sizes (sizes), and every signed-in page
                                   opened in Google Chrome to count rows and measure text and
                                   buttons (laptop, through support/browser.ts)
backend/src/test/
  java/com/fantasykai/             18 test classes + ApiFixture, Presets
  resources/application.properties test JWT secret, and Redis pointed at redis.invalid
                                   so a test that needs it has to declare a container
  resources/nflverse/              fixture files — real rows, never invented
docs/
  north-star.md                    scope, sequencing, product decisions
  fantasy-platform-handoff.md      engineering rationale (§1 and §11 superseded)
  perf/baseline.md                 the Phase 3.5 measurement
  map.md                           this file
perf/rankings.js                   k6 script — pins season=2025 on purpose
scripts/                           session-check.sh (the session-start truth check) ·
                                   package.sh + lib/jar-state.sh (one definition of "is the
                                   jar current", shared by three callers) · ingest-once.sh ·
                                   launchd plist · perf-explain.sh · db-restore.sh (full
                                   dump; refuses a non-empty target and compares row counts) ·
                                   backup-pull.sh + install-backup-pull.sh (the Mac's daily
                                   copy of the backup) · backup-test.sh (tries to break it)
.claude/                           Claude Code project config: SessionStart hook runs session-check · /review-pass
```

---

## 3. The two pipelines

**Ingest** — one pass, strictly sequential, deliberately not transactional. Each source
gets its own `ingest_runs` row, so "how many rows moved" is answerable per source.

```
teams ─→ players ─→ games ─→ ┌ stats(season) ─→ snaps(season) ┐ ─→ sleeper ─→ integrity check
                             └── once per season, 2020..now ──┘
```

The order is load-bearing: `snaps` needs `players.external_ids.pfr` *and*
`games.nflverse_game_id`; `stats` needs all three lookup tables. A 404 from an unpublished
asset records `SKIPPED` and carries on — a season that hasn't started is not an error.

**A request** — `GET /api/v1/rankings`:

```
controller          binds params, applies @Min/@Max
  ↓
whitelists          PlayerSort · RankingScope · ScoringPosition — resolve or throw
  ↓
ScoringProfiles     compiled ruleset, memoized per profile id
  ↓
repository          one seq scan; ~6,037 rows for a 2025 season
  ↓
ScoringEngine       per row, unrounded
  ↓
sum per player, sort, page   in Java — points do not exist in SQL
  ↓
roundForDisplay     once, here
```

`size` does not reduce the work: the sort is by computed points, so every row must be
scored before a page can be taken. That is the [§9 baseline](perf/baseline.md), not a defect.

---

## 4. Where do I look for X

| I want to… | Go to |
|---|---|
| Add a scorable stat | `StatKey` — then the migration, the ingest `FIELDS` list, and nothing else |
| Change how points are computed | `ScoringEngine` · bounds live in `RulesetValidator` |
| Add or change a scoring preset | `V3__seed_scoring_presets.sql` **and** the test-side `Presets.java` — a canonical-hash assertion holds them together |
| Add an endpoint | a controller in `api/`, a whitelist in `query/` for any new string param, and a handler in `ApiExceptionHandler` |
| Add a request filter or sort | a **new whitelist enum** in `query/`. Never concatenate into SQL |
| Change the schema | a new `V{n}` migration. Never edit an applied one. `ddl-auto` stays `validate` |
| Add an ingest source | a new `Ingestor`, placed in the pulls that read it in `IngestService`. Reuse `NflverseClient` and `CsvValues`. Freshness covers it by itself |
| Understand a perf number | [`perf/baseline.md`](perf/baseline.md) · reproduce with `scripts/perf-explain.sh` and `perf/rankings.js` |
| Know why a type was chosen | the migration's own comment — every column carries its measured range |
| Know what is true right now | `./scripts/session-check.sh` — it runs itself at session start. A `drift` row means a doc is wrong, including this one |
| Refresh the landing hero's 2026 boards | "Re-capturing the landing hero", below. `session-check.sh`'s `hero` row warns once a week has finished that the capture does not hold |
| Understand any of this without the jargon | [`orientation.md`](orientation.md) — glossary, real-vs-planned, how a request actually works |
| Finish a piece of work | [`../CONTRIBUTING.md`](../CONTRIBUTING.md), "Review pass" · or type `/review-pass` |
| Run it | [`../README.md`](../README.md) for setup · [`development.md`](development.md) for the full command list |
| Deploy it | [`../deploy/README.md`](../deploy/README.md) — the runbook, the firewall trap, and the acceptance checks. `deploy/compose.prod.yml` + `Caddyfile`; move the data with `scripts/db-restore.sh`. north-star §5d |
| Add a screen | a route under `frontend/src/app/`, a hook in `src/lib/queries.ts`, a type in `src/lib/types.ts` |
| Change how a request is authenticated | `frontend/src/lib/api.ts` — one fetch wrapper, and the only thing that holds the access token |
| Understand why a build died on the JDK | `pom.xml`'s enforcer rule says it in the error. Background in [`development.md`](development.md) |

### Re-capturing the landing hero

**On launch day use the short version in [`development.md`](development.md)**, against production. This is
the long one, from a local database.

The hero is a real week -- every game's line and forecast -- **captured** into
`frontend/src/components/landing/heroData.ts`: the page is public and the data is for members
(north-star §2), so it cannot fetch it. The picture a shared link shows is drawn from the same capture.
Both say which week and which day they are from, so an old capture is never wrong, only old. Nothing refreshes it.
`session-check.sh` warns (`hero`) once the week on the map is over.

1. **A database with this week's lines and forecasts.** `./scripts/package.sh`, then
   `./scripts/ingest-once.sh`, and a backend on :8080. Forecasts reach six and a half days out, so
   capture from about Wednesday.
2. **A throwaway local account**: `POST /api/v1/auth/register` with
   `landing-capture-<hex>@example.test` and a random 24-byte password. Prefer a throwaway copy of the
   database (`CREATE DATABASE`, then `pg_dump | psql`) over the dev one, so no account is ever
   registered there; if you do use the dev database, step 5 is not optional.
3. **Run the script** from `frontend/`:
   `FK_API=http://localhost:8080 FK_EMAIL=... FK_PASSWORD=... node scripts/capture-landing.mjs`.
   It makes two reads, `GET /api/v1/games` and the top 60 of the Half PPR board, and rewrites
   `heroData.ts`. It writes nothing if any game has no line. Nothing is edited by hand. No page has
   shown that board since 2026-12-26; the tests and `session-check.sh` still read it.
   Then `node scripts/link-picture.mjs` draws the shared link's picture (it needs Google Chrome).
   `HERO_THROUGH_WEEK` is the API's own `dataThrough`. It used to be the most games anyone had played,
   which falls one short once every team has had its bye (2026-12-24: 14 games, through Week 15).
4. **Gates:** `npm run lint && npm test && npm run build`, then `./scripts/session-check.sh` and its
   `hero` row. The tests check structure and name no player or team, so a new capture needs no edits.
5. **Delete the account** with psql on stdin (`-c` does not interpolate `:'email'`):
   `DELETE FROM users WHERE email = :'email';` -- tokens and profiles cascade.

---

## 5. Known gaps and open risks

Audited 2026-09-08. Each verified against the source, and tagged with the phase that
closes it. Nothing here is a surprise to the docs unless marked **new**.

### Closes with Phase 5c/5d

| Risk | Detail |
|---|---|
| **Nothing is deployed** | The end of Phase 5 is "a site you can log into", and HTTPS/HSTS cannot be satisfied locally. **Host changed 2026-09-14: Oracle Cloud Always Free VM + Caddy + Vercel**, because the Fly/Neon/Upstash free tiers this was written against stopped existing — north-star §5d carries the survey and its sources. `deploy/compose.prod.yml`, `deploy/Caddyfile` and `deploy/README.md` now exist and the **whole stack was run and probed on the dev Mac**: all four containers healthy, 3.82s from restart to a 200 on liveness, and 6 of the 10 acceptance checks green. Verifying it found two real defects — HSTS configured but never emitted, and a CORS allowlist with no mechanism to reach production. Waiting on a domain and the accounts |
| ~~**The attribution footer is still owed**~~ | **Closed.** `frontend/src/components/Attribution.tsx`, on every page: in the root layout until 2026-09-28, in both route-group layouts since — nflverse (CC BY 4.0), Sleeper and FFC. Since 2026-12-31 the signed-in pages end with one link to `/sources`, which names them all and opens signed out. Owed since Phase 0 |
| **Copies of a deleted account outlive it** | The nightly backups for about a month, the `pre-*` ones until somebody deletes them by hand, and a restored one brings back every account deleted since it was made: [`deploy/README.md`](../deploy/README.md) §11. Postgres also writes a save that breaks a constraint to its own log, with what was being saved, and nothing clears that (sign-up no longer breaks one). `/privacy` says all of it. `frontend/tests/privacy.test.ts` fails when what is kept and what the page says part ways |
| **Nothing watches the pipeline** | `ingestFreshness` was DOWN and correct for three days in September 2026 with no process alive to be asked. The indicator is not the gap; **a host for it is**. Closed by the Fly deploy, whose `auto_stop_machines = false` is load-bearing for the same reason. **Partially mitigated 2026-09-14**: `session-check.sh` reads `ingest_runs` and `launchctl` directly, so a stopped pipeline is visible without a running JVM — and the launchd exit code surfaces it ~36h before the freshness threshold does |

### Closed since the 2026-09-08 audit

| Was | Closed by |
|---|---|
| `canonicalHash()` broke its own invariant | `5d5b8b4` — the hash moved to `ResolvedRuleset`, over the compiled arrays. Two rulesets now hash the same exactly when they score the same. Three shapes collapsed, not the one that was found |
| `roundForDisplay` used binary float rounding | `5d5b8b4` — `BigDecimal` `HALF_UP`. `0.145 → 0.15`, and negatives round the same distance as positives |
| The daily ingest ran nowhere | `f478233` — `scripts/install-ingest.sh`, verified by running it under launchd |
| `ingest_runs` was written and never read | `f478233` — `IngestFreshnessHealthIndicator`, with a `liveness` group so a stale pipeline cannot restart a machine |
| A renamed upstream column zeroed a stat and reported SUCCESS | `f478233` — header verified against the columns each ingestor reads, generated from the same `List<Field>` as the upsert |
| `NflverseClient` leaked the response body on the 404 path | `f478233` |
| `NflverseClient` had no bound on the body: its 3-minute timeout covered only the wait for headers, and a mid-body reset escaped as `UncheckedIOException` | `fix/ingest-fetch-deadline` — one monotonic deadline over the whole fetch, cancel on timeout, `NflverseClientHttpTests` against a local server. **Not the root cause** of the 2026-09-22..24 daily failures (the Mac re-sleeping inside the Power Nap wake launchd starts the job in); retries and the schedule are still open |
| No auth at all; five endpoints world-readable | Phase 5a/5b — default-deny chain, `show-details: never` |
| `ScoringProfiles.byId` had no ownership check | Phase 5a/5b — filtered in the query, and the compile cache carries its owner so a warm entry is not a bypass |
| `ScoringProfiles.evict(long)` had zero callers | Phase 5a/5b — every profile write calls it |
| §8's dependency row: "Dependabot on, `dependency-check` in CI" | `4f30bb6` — `.github/dependabot.yml`, weekly and grouped because a PR queue nobody reads is the same as no Dependabot. The scan is its own job in `ci.yml`, `continue-on-error`, and `da28c9b` made it **skip loudly** rather than fail every run when `NVD_API_KEY` is unset. The key never existed, so it scanned nothing. **Replaced 2026-12-02** by Trivy over the built jar (`scripts/cve-scan.sh`, the image pinned by digest): it fails the job on a CRITICAL or HIGH advisory with a fix available, less the reviewed exceptions in `backend/.trivyignore.yaml` (each with a statement and an expiry), and the job is no longer `continue-on-error`. Required on `main` since 2026-12-02 |

### Operational, and unscheduled

| Risk | Detail |
|---|---|
| `StatIngestor` holds a whole season in memory | Identity mapper into a `List<CSVRecord>`, then a second full-size batch, under a JVM with no `-Xmx` |
| ~~The ingest depends on a laptop being awake~~ | **Closed 2026-09-29.** Production's `IngestScheduler` has run at 06:00 ET since 2026-09-23 and the laptop's launchd job was uninstalled — it had failed on 6 of its last 8 mornings, the three examined with `pmset` inside a Power Nap DarkWake (inferred, not proven). The local database is a mirror refreshed by hand; `session-check.sh` treats it as one |
| No shared Testcontainers base class | Ten cached Spring contexts, seven with an embedded Tomcat. **Teardown measured at ~35s on 2026-09-14 — the largest single term in the build, more than compilation and all 132 tests together.** It sits just over Surefire's 30s fork-exit timeout, which is why the same commit builds in 31s some days and 58s others. **Back to urgent**: it was downgraded on a ~9s estimate that direct measurement contradicts. See [`development.md`](development.md) |
| Hikari is at Spring Boot's default 10 connections | 10 × ~39 ms occupancy ≈ the 256 req/s ceiling. Phase 11 must not mistake raising it for a fix |

### Follow-ups from the rankings workspace pass — **new** 2026-09-28

Found while shipping the shell, the current-season fix, position hues and per-game quality
colour. Recorded, deliberately not fixed in that milestone.

| Follow-up | Detail |
|---|---|
| ~~Local 2026 data is stale~~ | **Refilled 2026-09-28 14:12** by a one-shot ingest from the `feat/player-workspace` jar (which also applied `V6`): weeks 1–3 now hold 16 / 16 / 15 games, 1,117 / 1,106 / 1,048 rows — week 3's Monday game had not been played. The launchd job itself still last exited 1 |
| Short absences go unjudged | `QUALIFYING_SHARE = 0.5` in `lib/board.ts` leaves Joe Burrow's 2025 (8 of 17 games, 16.8/game) uncoloured. Half the board's games is a judgement, not a measurement |
| Starter lines assume a 12-team 1/2/3/1 league | `STARTERS` in `lib/board.ts`. Phase 7 league import supplies real roster slots; until then lit means "a 12-team starter" and nothing more |
| No quality light on a phone's board | A phone's row prints both figures plain. The table lights Per game by where it stands at the position |
| ~~`/` and `/rankings` prerender the build-time season~~ | **Closed 2026-09-28** by the player-workspace branch: the board reads its filters from the URL inside `<Suspense>`, so it renders in the browser and no build-time season is ever prerendered |
| ~~Two hue pairs sit close~~ | **Closed 2026-12-24** with the palette that had them. The new one has a closer pair of its own, below |

### Follow-ups from the player workspace — **new** 2026-09-28

| Follow-up | Detail |
|---|---|
| ~~Hotlinked ESPN images~~ | **Closed 2026-12-24 by owner decision: no photos and no logos** (north-star §10, P4). The policy names no image host. As it stood: headshots and team logos loaded from `a.espncdn.com`, never copied or stored, and the footer said so. **Kept by owner decision (2026-10-20) with the risk known:** ESPN's terms allow personal, noncommercial use, and there is no licence for public display. Free, properly licensed photos (Wikimedia Commons) cover 290 of 512 active players and are mismatched (college, action, interview shots); a licensed feed (SportsDataIO, Sportradar) is quote-only. The CSP admitted ESPN's two paths, not the host |
| No historical team or position | `players.team_id` and `players.position` are current only. The board's Team column is today's team on every season's board (its header says so), and a past season is ranked under today's position — on the board and in `/career` alike, so the two agree, and are equally wrong for a player who moved |
| Byes and missed games look the same | Only played games have rows, so the chart's gap and the log's missing week cannot say which. The schedule (`games`) could, per team, for a player who was not traded |
| "Home" is the designated home side | nflverse's `location` (neutral site) is not stored |
| A player page costs a position-wide scan | One per (player, ruleset); measured at 23.6–26.0 ms for WR on 2026-09-28 (`perf/baseline.md`). Phase 11's cache covers it with the ranking |
| ~~Deploy order~~ | **Closed 2026-09-29, the wrong way round.** The frontend reached production first, twice (PR #33 at 01:58 UTC, PR #34 at 15:38 UTC), and player pages showed the career error state for 19h17m until the backend redeployed at 21:15 UTC. `deploy/README.md` §7 is the procedure now; the order problem itself — nothing stops a frontend merge from outrunning its backend — is not solved |
| ~~Production data needs one ingest~~ | **Closed 2026-09-29** by a one-shot ingest right after the redeploy: `birth_date` on 24,802 players, `logo_url` on 36 of 36 teams |

### Follow-ups from the landing page and the account gate — **new** 2026-09-28

| Follow-up | Detail |
|---|---|
| ~~The API is still public~~ | **Closed 2026-09-29** (`feat/members-only-api`, owner decision): every read needs a token, proven by `ReadApiTests.everyReadNeedsAnAccount` across all 6 GETs; the signed-in app reads 200 everywhere (measured in a browser). Production is public until the backend redeploys |
| ~~The hero wants a real player, and has none~~ | **Closed 2026-12-24 by owner decision:** no player photos anywhere, licensed or not; his name and numbers are enough. As it stood: no photo is used until one clears copyright (an agency's editorial licence does not cover promotion) **and** the player's consent, and one that does carries alt text and its credit wherever the licence requires. (`components/landing/heroImage.ts`, the empty placeholder that recorded what such a photo must carry, was deleted as dead code on 2026-11-30; this row is the record now.) Since 2026-09-30 the hero shows no one at all; since 2026-12-24 it is the map of the week's games, and the rule mixer and the player showcase it replaced are gone |
| ~~Every anonymous page load spends an auth token~~ | **Closed 2026-09-29, twice over.** A visitor with no `fk_member` hint makes no `/auth/refresh` call at all (measured: 0 on the landing page), and a member's refreshes spend their own 30/min bucket, not login's 5/min (measured: 8 refreshes, then a login still judged on its password) |
| ~~A member can glimpse the landing page~~ | **Closed 2026-09-29.** `proxy.ts` reads the hint and answers `/` with a 307 to `/rankings` before anything renders (measured: the landing form never mounted). A never-signed-in visitor's deep link likewise goes straight to sign-in. One-time cost: a member who signed in before this shipped has no hint, and signs in once more |
| ~~Two tabs refreshing at once sign the member out~~ | **Closed 2026-09-29** (`fix/refresh-rotation-races`). Pre-existing, found testing the hint: two refreshes presenting one cookie revoked the whole family — the race path silently — and so did a reload that aborted a rotation. Now: the browser serializes refreshes across tabs (Web Locks) and sends them `keepalive`; the server exchanges a token consumed ≤10 s ago once more if its family has not moved on, and logs every revocation. Measured in a browser: 8 rapid reloads → one clean chain, 0 grace reuses needed; two uncoordinated concurrent refreshes → both 200, 1 grace reuse logged; the same pair under the lock → serialized, none. **The trade:** a thief replaying within 10 s, before the owner refreshes again, is let through |
| ~~Daylight on a browser without `color-mix`~~ | **Gone with Daylight, 2026-10-19.** One set of tokens now, so an opacity modifier's literal fallback is the same colour the variable holds |
| The landing goes stale weekly | The week on its map is a capture (`heroData.ts`), and so is the picture a shared link shows. `frontend/scripts/capture-landing.mjs` and then `link-picture.mjs` rewrite them, and `session-check.sh` warns once a newer week has finished. The page says the week and the day it was read |
| Sign-up on a Vercel preview fails | The landing page renders there, because its data is static, but the API's CORS allowlist is the real domain only, the same as every other call |
| Magic-link sign-in | Not built. It needs an email provider, SPF/DKIM at Porkbun, and a one-time token table. `/register` asks for an email and a password and nothing else, which keeps north-star §2's "an email and a password" true |

### Follow-ups from the new look — **new** 2026-12-24

| Follow-up | Detail |
|---|---|
| A quarterback's colour is almost `lit` | `DESIGN.md` gives QB `#ffe0a3` and light `#ffe2b4`. A quarterback's beam and a lit figure look the same colour. The letters say which is which, so nothing is lost without the hue, but the two meanings are not separated by it |
| Practice days can be a day off | The Injuries page names the day we read a practice, not the day it was held, because `injury_day` stores the first and nflverse's file can carry the day before. The page says so |
| Injuries: no number for some backups | `/injuries` names the next man and gives only his usual points at receiver and tight end, where the frozen odds did not beat them, and behind a starter who is on reserve with no practice on the report, which was never tested. `injury-odds-v2` owes that test ([`injury-odds.md`](perf/injury-odds.md)) |
| Kickers and defenses: what is not known | How often a defense is rostered is not stored, so its row says Free or Taken and no percent. The API says that the opponent’s regular quarterback is out or doubtful and not who he is, so the page doesn’t name him. A kicker’s accuracy at a distance is makes and tries until he has 20 there. `/streamers` needs `V18` in production before the page can go live |
| A lamp for a missed week says "No game" | `/career` sends only played games, so a bye and an injury look the same (above). `WeekLamps` draws all three and will say which when the data does |
| Real pages, made-up league | My Teams was checked against a league written into a scratch database, not one imported from Sleeper |
| Sleeper's playoff fields are undocumented | How long a round lasts (`playoff_round_type`), the streak and who has a first-round bye are read as other open projects read them, and no real Sleeper league in its playoffs has been through it. ESPN's `playoffTierType` is the same. A league read wrongly here gets a week too many or too few, never a wrong point |
| A two-week round is shown a week at a time | Matchup gives one week's points and says that the other week counts too. The two are not added up |
| ESPN import is proven on default scoring only | Two real leagues, 2026-12-27: our points were ESPN's own on every weekly line. **A tight end premium, a two-week matchup and custom rules have met no real league**; what still rests on trust is in [`reviews/2026-12-27-leagues-espn.md`](reviews/2026-12-27-leagues-espn.md) |

### Follow-ups from the security headers — **new** 2026-09-29

| Follow-up | Detail |
|---|---|
| Every page renders per request | The nonce has to be minted per request, so no page is static HTML any more and none is cached at Vercel's edge. Measured locally (`next start`, 30 requests): p50 **0.7–1.1 ms static → 2.3–3.8 ms** per request. Production's baseline before the change: p50 **338–401 ms**, cache HITs, handshakes included. Production after the change is measured once it deploys |
| Injected CSS still applies | `style-src` keeps `'unsafe-inline'`, because React's `style=` attributes (`Beam`, `PerformanceChart`) cannot carry a nonce — and a nonce there would switch `'unsafe-inline'` off. Script is the threat the policy is for |
| A script that runs can still navigate away | CSP limits where `fetch`, images and forms may go; it has no say over `location = …` with a token in the URL. The nonce is what stops a script from running in the first place |
| The Vercel toolbar is gone from previews | It injects a script without the nonce. Accepted |
| SRI is not a static alternative | Tried once, 2026-09-29: `experimental.sri` with `script-src 'self'` keeps pages static, but App Router pages carry inline RSC payload scripts (`self.__next_f.push`) that no integrity hash covers. On a page with no redirect the app did not hydrate. One page (`/`) still ran its client redirect with no violation reported — not explained |
| F11 still owed | `lib/apiBase.ts` keeps an empty `NEXT_PUBLIC_API_URL` as same-origin, and the policy mirrors it rather than hiding it; the build should refuse it |

### Housekeeping

- **`ddl-auto: validate` validates nothing** — there are zero `@Entity` classes, and
  Phase 5 decided deliberately to keep it that way (north-star §5a). The setting's real
  guarantee is that it can never become `update`; architecture.md now says that rather than
  claiming a drift check. JPA remains on the classpath as a carrier for `JdbcTemplate`.
- **Redis is claimed at last** — Bucket4j's bucket store, resolved lazily so an outage
  costs logins and not the site. Phase 11's ruleset cache is the second consumer.
- **Phase numbering was dual-tracked and is now decoded, not rewritten.** handoff §11
  carries an old→new table; `baseline.md`, the code comments and `perf/rankings.js` were
  corrected to Phase 11. `V1` and `V2` still say "Phase 6" in a comment and **stay that
  way** — Flyway checksums an applied migration, so editing one breaks local startup while
  CI stays green. `V4`'s "Phase 6" is correct; it means Projections.
- Owed and missing: `perf/results.md` (Phase 11) and the site attribution footer, owed since
  Phase 0. `perf/projection-accuracy.md` exists since 2026-10-09 (Phase 6 Slice 1) — north-star
  calls the projection model *"a hypothesis until that file exists"*, and its test-season
  section is what decides it.

No `TODO` or `FIXME` exists anywhere in the repo.

---

## 6. Who owns what

Four documents, and they do not overlap. **When this file disagrees with any of them, they
win and this file gets fixed.**

| Doc | Owns |
|---|---|
| [`north-star.md`](north-star.md) | **Scope, sequencing, product decisions.** What we're building, for whom, in what order, and what we're deliberately not building |
| [`fantasy-platform-handoff.md`](fantasy-platform-handoff.md) | **Engineering rationale** — §5 schema, §6 scoring, §8 security, §9 performance. **§1 and §11 are superseded** by the north star |
| [`architecture.md`](architecture.md) · [`development.md`](development.md) · [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Invariants and measured numbers · commands and the traps · the review pass |
| [`orientation.md`](orientation.md) | **Explanation.** What this is in plain English, real-vs-planned, and a glossary of every term the other four assume. No facts of its own either |
| **this file** | **Navigation.** Where things are, what state they're in, where to look next. No facts of its own |

The working agreement, which governs all five: **measure before asserting, and prove a
constraint by trying to violate it.** `./scripts/session-check.sh` is that agreement made
executable — it re-derives the claims rather than trusting them, and reports `?` rather than
`ok` for anything it could not actually check.

## League-build prerequisite integration — 2026-10-29

The league branch preserves the frontend from main at `ac2aa8c` and integrates the
backend changes through `7665721` from `feat/projections-availability`. The old branch's
frontend and monolithic CLAUDE.md are not imported.

- `projections/`: weighted-average provider, raw projection persistence, kickoff locks,
  schedule reconciliation, availability and target-week resolution. Generation stays disabled.
- Flyway V7–V9: projections and appearances, delisted games, weekly roster and injury data.
- `api/`: board/performance and projection read endpoints, scored under member-owned profiles.
- `auth/`: per-member Redis limits; `scoring/`: bounded compiled-profile cache.
- `ingest/`: appearances, weekly roster/injury feeds and shared daily pull.
- Research harness and `scripts/backtest.sh`: v2, parity and availability modes.

These APIs are available to the upcoming league work; the current redesigned frontend
does not yet expose the old projection board. See
[the approved league plan](research/2026-10-28-leagues-trades-plan.md) and
[projection architecture](projections-v1-architecture.md).

### S0 player identity matching

`ingest/PlayerMatcher` resolves provider identities; `SleeperCrosswalk` persists
Sleeper and Yahoo IDs. V10 adds `player_id_overrides` and the ESPN player index.
Projection board ordering now uses raw totals. Evidence and limitations:
[2026-10-29 S0 review](reviews/2026-10-29-leagues-s0.md).

### S1 league import — 2026-10-30

V11 adds `league_connections`, `leagues`, `league_teams`, `league_rosters` and
`league_matchups`, one copy per member, each child keyed to its league by `(id, user_id)`.
A Sleeper connection cannot hold a credential (a CHECK). `/teams` and `/teams/[id]` are the
frontend (redrawn 2026-12-27, below); My Teams moved from Coming to the primary nav. Evidence and what is still open:
[2026-10-30 S1 review](reviews/2026-10-30-leagues-s1.md).

### S2 rest of season and team needs — 2026-10-30

`scoring/ExplainedScore` is the explained number the invariant table names, now real and used by
the projection read and the league outlook alike. `JdbcProjectionInputs` gained a player-filtered
read. Nothing new is stored. Evidence: [2026-10-30 S2 review](reviews/2026-10-30-leagues-s2.md).

### The league pages — 2026-12-27

My Teams opens on a league, and a league is four views: League, Matchup, Roster, Waivers. `V20` adds what a league's
playoffs need, so nothing goes blank the week they start. What each old part of the page became, what was measured and
what is not known: [2026-12-27 review](reviews/2026-12-27-league-pages.md).

### The ESPN extension — 2026-12-27

`extension/` reads a private ESPN league in the member's own browser, on one press, and hands it to the import a saved file
uses. No server code changed. It is off: `NEXT_PUBLIC_ESPN_EXTENSION_ID` is empty until the owner has published it.

| Where | What |
|---|---|
| `extension/src/background.ts` | Answers two questions, `find` and `read`, one at a time |
| `extension/src/questions.ts` | Who may ask (our site, in the tab that is showing) and what a question may hold |
| `extension/src/teamPage.ts` · `read.ts` | Opens ESPN's team page behind the member's tab for the links to their leagues, and reads a league. Trimmed by the site's own `lib/espn.ts` |
| `extension/build.mjs` | Puts it together: `build/store`, or `build/local` with `--local` |
| `extension/store/` | What to paste into the Chrome Web Store, and four pictures with made-up leagues. Not submitted. `tests/store.test.ts` holds it to the manifest |
| `frontend/src/lib/espnMessages.ts` | The questions and answers, as types, for both sides |
| `frontend/src/lib/espnExtension.ts` | The page's side: the setting, asking, and trimming once more |
| `frontend/src/components/leagues/EspnExtension.tsx` | Connect ESPN, and picking the leagues. `LeagueShell` has Update |

What was checked and what is not known: [2026-12-27 review](reviews/2026-12-27-espn-extension.md).
