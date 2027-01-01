# fantasy-kai — product north star

**Owner:** Prabhnoor Bal · **Written:** September 7, 2026 · **Status:** active

This file is the source of truth for **scope, sequencing and product decisions**.
[`fantasy-platform-handoff.md`](fantasy-platform-handoff.md) remains the source of truth for
**engineering rationale** — §5 schema, §6 scoring, §8 security, §9 performance. Where this file and
the handoff's §1 or §11 disagree, this file wins; those two sections are marked superseded.

It exists for one reason: to make going off the rails **detectable** rather than gradual. Read §4
before adding anything.

**2026-12-23: five owner decisions and a new order after Phase 7 changed the pitch (§1), two
invariants (§4), the trade calculator (§7), the K/DST gap (§8), what is not built (§9) and the
roadmap (§10).** Each change is dated where it lands, with the text it replaced kept. The plan, the
tests behind its numbers and the prompts that build it are in [`kai/`](kai/).

**2026-12-24: three owner decisions settled the new look (§10, P4):** no player photos or team
logos anywhere, the heat tables in [`DESIGN.md`](../DESIGN.md)'s palette instead of green to red, and
My Teams and Scoring stay in the nav. The first reverses 2026-10-20's. What each replaced is kept in
§10's open points.

**2026-12-27: the owner chose a second look for the signed-in site (§10, the same open point):** dark and
light, green, amber and red boxes for how good a figure is, and Rankings with This week folded into it.

---

## 1. What this is

**Changed 2026-12-23, by owner decision: every story has a number.** The product is what changed
this week, priced in points: an injury, a betting line, a forecast or a role change becomes points
for your team, and then a move to make. The scoring engine is how it works, not the pitch — it is
what turns a story into a number under any league's rules. The plan is
[`kai/plan.md`](kai/plan.md); the tests behind its numbers are [`kai/findings.md`](kai/findings.md).
The pitch below, as written on 2026-09-07, is kept as history. The decision does not touch the
three claims in it, so they still have to stay true.

A free fantasy football tool that tells you **why**, not just what — and computes it for *your*
league, not a generic 12-team PPR.

Flock Fantasy is the shape we're aiming at: league sync across Sleeper/ESPN/Yahoo, a trade
calculator that reads league size and starting slots, rankings, projections. It also has a free tier
and a paid tier, and its rankings are a **creator consensus** — paid analysts. We have no analysts
and we are not going to pretend otherwise.

**This directly overturns handoff §0 point 2, "You are not building Flock Fantasy," and the
disagreement is recorded rather than resolved quietly.** §0's reasoning — that cloning a funded
team's surface area yields a broad, shallow project — is not wrong; it is accepted as the live risk
of this document. The answer is sequencing, not optimism: §10 ships one narrow slice at a time, each
usable on its own, and §9 lists what we are refusing. §0's *other* warning, about not passing
someone else's expert rankings off as consensus, is not overturned — it is promoted to a hard
invariant in §4.

Three claims that have to stay true or the product has no reason to exist:

1. **Free with no tier.** Not freemium. No paywall, no ads, no upsell screen.
2. **Explained, not asserted.** Every ranked number can be expanded into the parts that produced it.
   "RB4 because 24.8 implied team total, 22% target share, plus schedule weeks 15–17" beats "RB4."
3. **Yours, not generic.** Rankings, waivers and trades are computed against your scoring, your
   roster slots, your roster, and your remaining schedule.

Claim 2 is the wedge. Every ranking site gives you a number; almost none of them will show you the
arithmetic. Claims 1 and 3 are table stakes that a solo project can actually deliver because the
scoring engine already computes on demand against an arbitrary ruleset.

---

## 2. Who sees what

| | Logged out | Account |
|---|---|---|
| The landing page — the real 2025 board a visitor can re-sort under three rulesets, what each part does, a slice of the board, sign-up | ✅ | sent on to the board |
| Everything else — the rankings board, player pages, saved scoring, and projections, waivers, trade calculator, league sync when they exist | ❌ | ✅ |

An account is an email and a password. Nothing else is collected.

**Registration reveals whether an email has an account, and that is accepted for now (owner
decision, 2026-09-29).** `POST /auth/register` answers `409 that email is already registered`, while
login deliberately answers the same for a wrong password and an unknown email and spends a dummy
Argon2 hash so its timing agrees. Register undoes that in one status code. What bounds it: register
shares login's strict bucket, 5 per minute per IP — at most ~7,200 probes a day from one address.
It closes when sign-up becomes verify-first (planned after email delivery): register will answer
"check your email" for every address, and the existing account's owner gets the email instead of
the prober getting the answer.

**Changed 2026-09-28, by owner decision.** This table used to give a logged-out visitor the top-100
consensus board. From this change on (`feat/landing`), the website is members-only: `/` is a landing page that explains each part of
the product and asks for an email, and every other route sits behind sign-in
(`frontend/src/app/(app)/layout.tsx`). A signed-out visitor to a deep link is sent to sign in and
returned to it afterwards.

**Since 2026-09-29 the gate is the data's as well as the website's (owner decision).** For one day
the website was members-only while `GET /api/v1/rankings`, `/api/v1/players/**` and
`/api/v1/scoring-profiles` stayed `permitAll`, so anyone with `curl` read what a member saw — and
each unthrottled `/rankings` call scores a full season on a free VM whose measured ceiling is
~256 req/s. Now every read needs a token (`SecurityConfig`) — true of `main` from 2026-09-29 and of
production only from the 2026-10-08 redeploy; in between, the merged change sat undeployed and the
site still answered anonymous reads. This reverses §5b's "the read endpoints
are public" and Phase 5 acceptance test 3, both kept below as history. The landing page lost
nothing: its preview is captured, not fetched. The data itself is still nflverse's, CC BY 4.0 —
"members-only" describes this service, not a claim that the numbers are secret.

Enforced in the Spring Security filter chain as `permitAll` on an explicit, short list and
`authenticated()` on everything else — a **default-deny** list, never a default-allow one. A new
endpoint is private until someone deliberately adds it to the list.

The consequence is a resequencing: **auth stops being late-phase polish and becomes load-bearing
infrastructure.** It moves to Phase 5, ahead of every personalized feature, because every
personalized feature depends on it.

---

## 3. The one idea, extended

The existing invariant is *store raw stat lines, never fantasy points; compute points on demand
against a ruleset*. Everything new is the same move, one level up. This is what makes the product
one system instead of a feature list.

### 3.1 Project the stat line, never the points

A projection row carries the **same 13 `StatKey` columns** as `player_game_stats`, and is scored by
the **existing, unmodified `ScoringEngine`**.

```java
double projected = ScoringEngine.score(projectedStatLine, yourResolvedRuleset);
```

A projected *point total* is correct for exactly one ruleset — the identical mistake as storing
`fantasy_points`, which is the thing this architecture exists to avoid. Projecting the stat line
means projections need **zero new scoring code**, are automatically correct for every custom league,
and reuse `StatColumns.SELECT_LIST` verbatim.

### 3.2 Store signal components, never a blended rank

ADP, implied team total, target share, rostered %, snap trend are stored **raw**. The blend is a
`RankingRecipe` — versioned, validated, canonically hashed, exactly like `Ruleset`. A stored rank
freezes the recipe and makes every weight change a backfill.

### 3.3 `SignalKey` mirrors `StatKey`

One enum that is simultaneously the recipe's **validation allowlist**, the **`double[]` index** for
the blend dot-product, and the **signals-table column name**. Same three-jobs trick as `StatKey`, one
layer up: a recipe cannot name a signal that does not exist, the blend is a dot product rather than a
hash lookup per signal, and the query is generated from the enum rather than maintained beside it.

### 3.4 A week signal is a multiplier on the stat line

What the betting line, the weather, a first game back, a missing teammate, his role or his own EPA does to a player
this week is one multiplier each on his usual stat line, stored in `player_week_signal` with what it was made from.
Applied one after another in a fixed order, each is worth the score after it less the score before it. So the
parts add up to the total under any league's rules, bonuses included, and nothing stored is a point.

These are `WeekSignal`'s, not `SignalKey`'s (settled in P7, 2026-12-24). A `SignalKey` is an input a recipe
weighs into a score that orders players. A week signal has no weight to choose: it was fitted, tested and frozen,
and every recipe and league gets the same one. One enum for both would let a recipe name a multiplier it can't
use, and would order the multipliers by whatever the blend needed.

---

## 4. Invariants — do not break these

New, on top of the ones in [`architecture.md`](architecture.md).

| Invariant | Why | Expires |
|---|---|---|
| **Project the stat line, never the points** | A projected point value is right for exactly one ruleset. Same error as storing `fantasy_points`, one layer up. §3.1 | never |
| **Store signal components, never a blended rank** | A rank is a function of (signals × recipe × league). Storing it freezes the recipe and turns a weight change into a backfill. §3.2 | never |
| **Every ranked number carries its parts** — `ExplainedScore`, not `double` | "Why is he ranked here" *is* the product. If explanation is a UI afterthought it will end up absent, or worse, wrong. | never |
| **Every external signal is optional; a ranking computes without it** | $0 budget, unlicensed sources, and ESPN *will* break mid-season. A missing signal must degrade the explanation, never 500 the endpoint. | never |
| **A trade is valued in expected wins — until the win model passes its bar, in the points a week it adds to each team's best lineup — and never as a per-player number** | A context-free player value is precisely the thing every basic calculator gets wrong. §7. **Amended 2026-12-23 by owner decision:** until then this row said expected wins with no exception. The bar is Brier ≤ 0.225 and a reliability slope in [0.8, 1.2] ([`perf/trade-calibration.md`](perf/trade-calibration.md)) | never |
| **Third-party league data is fetched as the user, with the user's own credentials, and never redistributed or aggregated** | This is the line that separates legitimate league import from scraping someone's product. It is what makes ESPN import defensible under handoff §2's warning. | never |
| **No expert rankings ingested, ever.** Consensus means **market** consensus | Handoff §0. Real drafts (FFC), real roster rates (Sleeper), real betting lines (nflverse). Legal, ethical, and it survives being asked how it works. | never |
| **A report is our one-line note plus a link. Nobody else's text is stored or shown** | Owner decision 2026-12-23. A reporter's post or article is their work; ours is the note and the pointer to it. `report_link` (V20 in [`kai/plan.md`](kai/plan.md)) holds the source, author, time, URL and our note — never their words. It is the line above drawn around news as well as rankings, and X's terms require deleted posts to come down, which a stored copy would not | never |
| **No paywall, no ads, no sportsbook links, no affiliate** | The product promise — and it keeps Apple guideline 5.3 (real-money gaming) out of scope entirely. | never |
| **`player_game_stats` stays unindexed past its primary key** | Existing invariant, now at much higher risk: every new phase adds compute on top of an uncaptured baseline. | Phase 11 |

---

## 5. Data sources

Probed live on 2026-09-07. Status is what the endpoint actually returned, not what the docs claim.

| Source | Status | Terms | Role |
|---|---|---|---|
| nflverse `schedules/games.csv` | ✅ 46 columns incl. `spread_line`, `total_line`, `away/home_moneyline`, `over/under_odds`, `home/away_score`, `roof`, `surface`, `temp`, `wind`. **112 of 272 2026 games have lines** — they land ~a week ahead. | CC BY 4.0 | **The Vegas layer.** Already downloaded on the daily cron. |
| nflverse `stats_player_week`, `players`, `snap_counts`, `teams` | ✅ in production since Phase 1 | CC BY 4.0 | Backbone — unchanged |
| Sleeper `GET /v1/league/{id}` | ✅ returns `scoring_settings`, `roster_positions`, `settings` | Free, **non-commercial only** | Second league provider |
| Sleeper `GET /players/nfl/research/regular/{season}/{week}` | ✅ `{"11533":{"owned":99.7,"started":98.8}, …}` | same | In-season market signal |
| Sleeper `GET /v1/players/nfl/trending/add` | ✅ live | same | Waiver momentum |
| Fantasy Football Calculator ADP API | ✅ `Gibbs 1.4 · Bijan 2.4 · Puka 2.8 · Chase 3.8` — 6,075 drafts, 12-team PPR, window 2026-08-31→09-07 | **Free incl. commercial**, attribution requested | Draft consensus (Aug 2027) |
| ESPN `lm-api-reads.fantasy.espn.com` | ✅ HTTP 200 unauthenticated for league defaults; a private league is a 401 | Undocumented, no license | **League import only — never a ranking input.** See §4. |
| Polymarket `gamma-api.polymarket.com` | ✅ public, no auth — but the top live NFL event is *"Tush Push banned for 2026?"* | Free | Team-level season priors. Low weight, optional, honest about depth. |
| Yahoo `fantasysports.yahooapis.com` | ❌ 401 — requires OAuth2 (free developer app) | Authorized | Third league provider, later |
| Underdog | ❌ 404 / 426 Upgrade Required | Gated | **Skip.** |
| The Odds API — NFL **player props** | ❌ Business tier, **$99/mo** | — | **Out.** Props get derived, not bought. §6 |
| FantasyPros ECR | not attempted | Paid / partner-gated | **Never.** Handoff §0. |

**The ESPN split is deliberate and it is the whole ethical argument.** A public league is one ESPN
shows everybody. A private one *you* open in *your* browser, save, and give us: that is you acting as
yourself, and the data never leaves your account. The browser extension saves you the file: it reads the same page,
in your browser, when you press a button. **We never ask for ESPN's cookies** (owner decision
2026-12-27, replacing "stored encrypted only on opt-in"), and the extension has no permission to see them. Ingesting ESPN's
`draftRanksByRankType` into a public ranking would be redistributing their editorial product. The
first is allowed. The second is forbidden by §4.

**Attribution is owed and still unpaid.** nflverse (CC BY 4.0) and FFC both require it, and the site
footer has been outstanding since Phase 0. It ships in Phase 5.

---

## 6. How a ranking is built

```
projected_stat[k] = team_volume(team, wk) × player_share(player, k) × efficiency(player, k) × availability
                    └──── Vegas ────┘       └── snap% / tgt share ──┘  └─ regressed y/tgt ─┘   └ status ┘

implied_team_total = total_line/2 ± spread_line/2     # derived on read. NEVER a stored column.
game_script        = spread drives the pass/run mix   # trailing teams throw
points             = ScoringEngine.score(projected StatLine, your ResolvedRuleset)   # unchanged code
```

Each factor and where it comes from:

| Factor | Source | Notes |
|---|---|---|
| `team_volume` | `games.total_line`, `games.spread_line` | Implied team total → implied plays and pass/run split. This is where Vegas **earns its place** rather than being decoration. |
| `player_share` | `snap_pct` (99.9% coverage), `targets`, `rush_att` | Exponentially weighted over recent weeks. Recent form > season average. |
| `efficiency` | `rec_yd/targets`, `rush_yd/rush_att` | **Regressed to the positional mean** — small samples lie. |
| `availability` | nflverse `players.status`, Sleeper status | Multiplier, not a filter. |

`implied_team_total` is derived on read for the same reason fantasy points are: it is
`total_line/2 ± spread_line/2` and storing it would be storing a computed value that a corrected
line invalidates.

### Credibility requirement

A **backtest harness** that projects week N using only weeks < N, across 2024–25, and publishes MAE
and bias by position to `docs/perf/projection-accuracy.md`. Same discipline as `NflverseOracleTests`:
pin the number, don't assert quality. A projection model with no published error bar is an opinion.

The model above is a hypothesis until that file exists. Every weight in it is a candidate for the
backtest to reject.

---

## 7. The trade calculator

**Changed 2026-12-23, by owner decision.** Until the win model passes its pre-registered bar —
Brier ≤ 0.225 and a reliability slope in [0.8, 1.2]; attempt 3 missed by 0.0007
([`perf/trade-calibration.md`](perf/trade-calibration.md)) — a trade is valued by **the points a
week it adds to each team's best lineup**: `LineupOptimizer` solves both teams before and after,
for every remaining week, and the change is reported per week and on average, for both sides. It
is still never a number attached to one player. For that interval this reverses two owner
decisions of 2026-10-29 ([`research/2026-10-28-leagues-trades-plan.md`](research/2026-10-28-leagues-trades-plan.md)):
that ΔEW is the headline (4), and that Trades ships only after the gate, with no fallback (5). The
expected-wins design below is kept, unchanged: it replaces points a week once the model passes.

> **A trade's value is not a number attached to a player. It is the change in your expected wins** —
> given your roster, your starting slots, your scoring, and your remaining schedule.

1. Project every player's stat line for each remaining week → score under **your** ruleset (§6)
2. `LineupOptimizer` solves the slot assignment against your league's `roster_positions`, flex and
   superflex included
3. Your projected weekly total vs. your **actual scheduled opponent's** projected total → win
   probability from a normal model, using per-position residual σ backed out of the six seasons of
   `player_game_stats` already loaded. Means alone are not enough — variance is why a boom/bust
   starter and a steady one are not interchangeable.
4. Σ win probabilities over remaining weeks = expected wins. Repeat with the post-trade rosters.
   **ΔEW, reported for both sides.**

Positional need, bye weeks, schedule strength and bench-vs-starter value all **fall out** of this
rather than being bolted on as fudge factors:

- A 4th good RB when you start 2 barely moves ΔEW. A first good WR moves it a lot.
- A bye-week collision is a week where the optimizer has to reach further down your bench.
- The output can honestly say *"+0.6 wins for you, +0.2 for them"* — a trade can be good for both,
  and a calculator that can't say so is lying by construction.

**Waivers are the same engine**: `ΔEW(add X, drop your worst bench player)`, ranked for your roster,
cross-referenced against Sleeper `owned%` for whether X is plausibly available in a league that size.

This endpoint is **CPU-bound by construction** — per-week lineup solves across a roster across
remaining weeks. That is a feature for Phase 11: it gives the ruleset-hash cache a second, harder
endpoint to generalize to.

---

## 8. Known gaps — written down, not discovered later

Per the working agreement: report design gaps you are *not* fixing.

- **K and DST break the lineup optimizer.** The target ESPN league almost certainly starts both, and
  handoff §6 defers them. Planned fix: model each as a positional constant with historical variance,
  flagged `unmodeled` in the explanation, rather than silently omitted from ΔEW. The usual defence —
  that K/DST week-to-week scoring is nearly uncorrelated — is *widely believed and not yet measured
  here*. Six seasons are already loaded; **measure it before relying on it.**
  **Superseded 2026-12-23 by owner decision (§9):** kickers and defenses get their own stats,
  projections and scoring, and a real slot in `LineupOptimizer` (roadmap P9), so the
  positional-constant workaround is not built. The measurement is still owed here:
  [`kai/findings.md`](kai/findings.md) puts a defense's season average at .10 for predicting next
  week's points and its model at .29, but outside this repo's backtest harness, and P9 refits it in
  the harness. **Measured 2026-12-25:** its recent points .12 and
  the model .28 on 2018–2025, .09 and .29 on 2026. P9 then missed its
  bar and was built anyway on a smaller claim ([`perf/streamers.md`](perf/streamers.md)).
- **`ScoringPosition` is a 4-constant whitelist** (QB/RB/WR/TE). League import introduces
  FLEX/SUPERFLEX/K/DST slot types that it cannot currently express.
- **ESPN player mapping is already solved and nobody noticed.** `PlayerIngestor` packs `espn` into
  `players.external_ids`, so ESPN rosters resolve via `external_ids->>'espn'`. Needs a second
  expression index alongside the existing `idx_players_sleeper_id`. `players` is not the frozen
  table — only `player_game_stats` is.
- **Apple Developer costs $99/yr**, which contradicts the "$0 forever" budget. It is the one
  unavoidable cost of the App Store requirement. Decide now, not at submission.
- **Sleeper is licensed non-commercial.** A free app with no ads and no IAP is fine. Monetizing ever
  — including ads — requires a license conversation first.
- **Nothing is on the classpath yet** for auth (no Spring Security, no JWT), caching (no Redis
  client, no `@EnableCaching`), or rate limiting (no Bucket4j) — despite Redis running in
  `docker-compose.yml` since Phase 0. These are greenfield additions, not extensions.
- **Adding a data source costs more than it should.** **Extracted in P1 (2026-12-23):** `Ingestor`,
  and freshness covers whatever implements it. What it was: there is no `Ingestor` interface; each source
  is a `@Component` hardcoded into `IngestService`'s constructor and its fixed call sequence, and
  `NflverseClient` can only reach nflverse release URLs. `StatIngestor`'s `List<Field>` +
  `buildUpsert()` pattern is the template worth copying. Extract the interface when the second new
  source lands, not the first.
- ~~The k6 baseline is still owed~~ — **captured 2026-09-07**, and it contradicted handoff §9's
  premise. See §10. The open item it leaves behind: `application.yml` sets no Hikari config, so the
  pool is Spring Boot's default of **10 connections**, which is itself the throughput ceiling at
  ~256 req/s. Phase 11 must not mistake raising it for a fix.
  See Phase 3.5.

---

## 9. Explicitly not building

| Not building | Why |
|---|---|
| DFS optimizer | Different product, different data, zero overlap with season-long league tools |
| Best ball | Same |
| Mock draft simulator | Needs the draft board (Phase 9) to exist first, and it's a next-August problem |
| Dynasty / keeper values | Requires multi-year projections. Revisit after §6 has a published error bar. |
| Creator or expert content | We have no analysts. §4 forbids ingesting anyone else's. |
| Anything real-money | Product promise, and it keeps Apple 5.3 out of scope |
| Android | After iOS ships and is used |
| Push notifications | Meaningless before the Expo app (Phase 10) |
| ~~K/DST **scoring rulesets**~~ | ~~Still deferred per handoff §6. §8 covers the lineup-optimizer workaround.~~ **Reversed 2026-12-23 by owner decision:** kickers and defenses get stats, projections and scoring (roadmap P9). **P9 missed its bar on 2026-12-25 and is built anyway on a smaller claim**, an owner decision made that day after seeing the result. |
| A college-stats model for rookies | Owner decision 2026-12-23. Once the draft pick is known, college stats added almost nothing in [`kai/findings.md`](kai/findings.md) ("Rookies"): share of points explained went 28.1% → 28.6% for receivers and 42.4% → 43.8% for backs. Tight ends moved more, 30.8% → 37.5%, on few players. Measured outside this repo's harness. Rookies get a report built on draft pick and open work instead (roadmap P10). |

---

## 10. Roadmap

Supersedes handoff §11 from Phase 4 onward. Phases 0–3 keep their numbers and their commits.

**From Phase 5 on, every phase ships its own slice of UI.** There is no monolithic frontend phase —
a product you can't open is not one you'll use, and this only gets built if it gets used.

**From 2026-12-23 the rows after Phase 7 follow the order in [`kai/plan.md`](kai/plan.md) (owner
decision).** P*n* is prompt *n* in [`kai/prompts.md`](kai/prompts.md), one PR unless the prompt
says more; prompt 0 put the plan in the repo, and prompt 3 is row 11.5. They are numbered P*n*, not
8, 9, 10, because code comments and docs still cite Phases 8–11 by their old meaning — those rows
are kept below the table. If time gets short, protect P0 to P2 and P5; the rest can slip, and a day
of injuries, lines and forecasts not saved cannot be got back.

| # | Phase | Ships | Status |
|---|---|---|---|
| 0–3 | Foundation · Ingestion · Scoring · Read API | see handoff §11 | ✅ |
| **3.5** | Close the baseline | Measured at 1/5/10/20 VUs, 2026-09-07. p95 **21.4 → 125.0 ms**, throughput saturates ~256 req/s, and **the bottleneck is Postgres at 88% of CPU, not the Java scorer** — which contradicts handoff §9. | ✅ |
| **4** | **Vegas in the schema** | `V4` widened `games` with the score, betting and weather columns; `GameIngestor` went from 8 of the source's 46 to 18. No new HTTP source. Measurement corrected the brief three times — moneylines never overflow `SMALLINT`, and `result`/`total` are derived, not stored. **Brief below.** | ✅ |
| **4.75** | **Toolchain recovery** | Unplanned. The Java 25 bump's JDK lived in `~/.jdk`, which `java_home` does not scan, so the build stopped working and took the daily ingest with it. Enforcer rule added; jjwt, bucket4j and bcprov brought current; **a headless-context bug 130 green tests could not see** fixed. Corrected two measured claims in the docs. | ✅ |
| **5** | **Auth + web shell** | **5a/5b shipped.** Handoff §8 in full, all twelve rows — Argon2id, JWT, rotating refresh, Bucket4j, `@PreAuthorize`, `@Valid`, HSTS, Dependabot. First write endpoints (`POST/PUT/DELETE /scoring-profiles`). Next.js 16 (see 5c): login, rankings table, player detail, profile switcher, public landing page. Attribution footer. **End of phase = a deployed site you can log into. Brief below.** | ✅ **5a–5d done — live at `www.fantasykai.com` 2026-09-23.** 10/11 acceptance checks since the 2026-09-29 redeploy closed 4c; 4b owed. See [`deployment.md`](deployment.md) |
| 6 | Projections | `player_week_projection`, `ProjectionEngine`, `ExplainedScore`, backtest + published MAE. The heart of "valid reasons for ranking." **V1 is next week only, with expected bonuses; `SignalKey` moved to Phase 9** — brief below | ⬅ **in progress** — owner decision 2026-10-08, ahead of 11.5. **Slice 1 (6a + 6b, the backtest) done 2026-10-09:** model v1 beats the best baseline by 2.7% on 2025 (CI below 0), short of the pre-registered 3%, so **v1 does not ship**. Next is an experiment, not infrastructure: [`perf/projection-accuracy.md`](perf/projection-accuracy.md) |
| 7 | League import | `LeagueProvider` interface. **Sleeper first** (a username, no secret; owner decision 2026-10-28, reversing "ESPN first"), then ESPN: public leagues by link, private ones from a file the member saves or by [our browser extension](../extension/README.md) (built, not published, off), never with their cookies (owner decision 2026-12-27), then Yahoo OAuth — the order and contracts are in [`research/2026-10-28-leagues-trades-plan.md`](research/2026-10-28-leagues-trades-plan.md) Part B. Sleeper `scoring_settings` → `Ruleset`, auto-creating your profile; ESPN `mSettings.scoringItems` the same (S4a). Manual ruleset builder as the fallback for when a platform breaks — because one will. | Sleeper built (S1). ESPN built on made-up leagues, waiting on two real ones (S4a) |
| **P1** | **Save it before it's gone** | `V12`: `injury_day`, `line_day` and `player_day`, plus `injury_report.practice_injury` — the body part, which `report_primary_injury` leaves blank until the final report. After each pull, that day's injuries and lines are copied: one row a day, never deleted. A Sleeper ingestor for `player_day` (depth chart order, injury status, practice participation, rostered %, adds) on one `/v1/players/nfl` call a day. The `Ingestor` interface §8 asks for. A pull at 8 PM ET Monday to Saturday for injuries, lines and Sleeper, and Sleeper at 11:45 AM Sunday. **Deploy the same day: nothing is saved until the API runs it.** Measured while building: Sleeper's practice participation is blank for all but 1 of 12,229 players, so practice history is nflverse's; rostered % and adds come from §4's two smaller endpoints; the playoffs (weeks 19–22) are saved too. | ✅ live 2026-12-24 |
| **P2** | Forecasts | `V13`: `venues`, seeded from [`kai/data/venues.csv`](kai/data/venues.csv), and `game_forecast` from weather.gov — outdoor US games in the next seven days, kickoff to three hours after. Each issued forecast is a new row, never changed. Pulled at 6 AM, noon and 6 PM ET, and 10 AM Sunday. No forecast is normal and blocks nothing. **Deploy the same day.** Measured while building: weather.gov's hourly forecast reaches 156 hours, so a game's first row lands about six and a half days out; nflverse files some games abroad under the home team's own stadium, so `games` now stores `stadium_id` and `location` to catch them; the five moving roofs are `retractable` in `venues` and are saved, per the decision below. | ✅ live 2026-12-24 |
| 11.5 | **Spring Boot 3.5 → 4** | On **4.2.1**, with free support to 2027-12-31; 3.5's ended 2026-06-30. The five version pins are gone, and so are the five Spring advisories the vulnerability scan had been told to accept. No features. Error bodies lose `type` and `instance`; what else changed is in [`development.md`](development.md#spring-boot-42-and-when-its-free-support-ends) and its traps | ⬅ **built 2026-12-24, not deployed** |
| **P4** | The new look | [`DESIGN.md`](../DESIGN.md)'s tokens in `globals.css`; Mona Sans and the zero font self-hosted, with `csp.ts` as strict as it is; the shared pieces (Beam, PracticeLamp, OddsFork, WeekLamps, Segmented, DetailPanel, the nav, the phone tab bar). Every current page restyled, keeping every feature, URL parameter and the player overlay. No new pages. Frontend only. No player photos, team logos, or green and red (owner decisions of 2026-12-24, in the open points below). **Until P4 merges, `DESIGN.md` describes the target and the live site still follows the one it replaced (`git show 738040a:DESIGN.md`)** | ⬅ **started 2026-12-24, base only, on `feat/kai-new-look`, not merged.** The tokens, fonts, shared pieces and nav are built. The owner turned that look down: the pages are the old layouts recolored. **Games and the landing have since been built to their pictures, and the owner is happy with both (2026-12-24)**; the other pages' layouts are still to do |
| **P5** | **Injury odds** | An `injuries` mode in `scripts/backtest.sh` — fit 2015–2024, choose on 2025, test once on 2026 — against a bar committed before the test: each practice group within 5 points of what happened, and a Brier score at least 40% below always guessing the average. Rates frozen as versioned JSON, by body part and last practice. Next man up as a multiplier on his stat line, never points. `V14`: `player_week_call`, locked at kickoff. `GET /api/v1/injuries`. **A miss is published to `docs/perf` and stops the phase; nothing is tuned until it passes** **Passed on 2026**, read once: Brier .094 against .201, 53% lower, and 66% lower once a game status is out; every group within 3.1 points ([`perf/injury-odds.md`](perf/injury-odds.md)). Odds are only for players with 7 or more usual points, which is who the rates were counted on. One under that who is on half of Sleeper's teams or more is listed without odds, and the response says why (`V15`, owner decision 2026-12-24). Behind a receiver or a tight end the next man is named without a number (owner decision 2026-12-24, after 2026 was read) | ⬅ **built 2026-12-24, not deployed** |
| **P6** | Injuries page | The first new page, on `GET /api/v1/injuries`: odds now and after each kind of practice, practice by day, the next man up, and our note with the official report's link. **Built early (2026-12-24)** on P4's look, with the landing's light bulb section, which came forward from P13 (owner request) | ⬅ **built, not deployed** |
| **P7** | Lines, weather and roles in every projection | `V16`: `player_week_signal` — one multiplier on the stat line per player, week and signal (line, weather, back, teammate, and with `V19` role and EPA), with the inputs behind it, never points. A signal's points are the score after it minus the score before it, in a fixed order, so the parts add up under every ruleset. Refit 2015–2024, choose on 2025, test once on 2026, against a bar committed first: no position worse, and players a signal touches at least 2% better. The depth chart keeps backup quarterbacks off the board. A team's regular one is ranked as soon as he is healthy with no game status, even while the chart still has somebody else first. A Doubtful one isn't ranked, even if the chart has him first (owner decision 2026-12-25): none of 36 like that played. One it has first who is Out only on Sleeper keeps his place, labelled, until this week's official report covers his team, because that Out can be last week's (same day). A missing line or forecast skips its signal and says so. **Passed on 2026**, read once: no position worse, and touched players 4.2% better, 3.4% without the next man, whose number had already been read ([`perf/week-signals.md`](perf/week-signals.md)). Being indoors turned out to be no signal. **The second version passed too**, read once on 2026 against a bar committed first: the average miss is 1.32% smaller than with the first, and no position is worse. By RMSE, which lower numbers can't flatter, it is 0.59%. A line's raise counts only for quarterbacks, and his role and his own EPA are in. What the opponent allows, first-read share, target share and air yards share failed on 2015 to 2025 and are out ([`perf/week-signals-v2.md`](perf/week-signals-v2.md)). A limit on how far his role can move a player was tried on the same seasons and didn't help. **On 2027 these numbers have to beat his usual points and the line alone, and themselves with his role and EPA off** (owner decision 2026-12-25), each by RMSE, by close pairs in the right order and by the average miss, read once after week 18 ([`perf/week-signals-limits.md`](perf/week-signals-limits.md)). On the day of his game, a player only Sleeper has out comes off the board once this week's official report covers his team (owner decision 2026-12-25). **The backend that carries this and what `/week` says have to change in one sitting:** its method note says it doesn't look at betting lines or weather, and both will be in the points it shows. The backend is on `launch-2-api` and the new text on `launch-2-web`, and [`deploy/README.md`](../deploy/README.md) §7 has the order | ⬅ **built 2026-12-24, not deployed** |
| **P8** | Games, Rankings and Player pages | `GET /api/v1/games` (each team's expected score, the line, the latest forecast, the players who change most) and the Games page with the stadium map; Rankings and Player in the new look, keeping every scoring profile, filter, URL parameter and the player overlay. Three PRs | ⬅ **built 2026-12-25, not deployed.** Games is on P4's branch, without the players who change most, and Rankings and Player on `launch-2-web` |
| **P9** | Kickers and defenses | `V17`: kicker and defense stats and projection tables, backfilled 2020–2026 from nflverse (the fit reads 2015–2025 from the files); `player_game_stats` untouched. Raw stats projected and scored on read under each league's Sleeper settings, or Sleeper's defaults; points allowed taken as a spread around the opponent's expected score, so any tier table works. A season-by-season backtest from 2018 against a bar committed first. A real slot in `LineupOptimizer`. `GET /api/v1/streamers` and its page. Reverses §9. **Missed its bar on 2026:** the best undrafted defense averaged 10.0 a week from 2018 to 2025 against a bar of 8.5, then trailed the drafted ones by 1.47 in 2026, where it had to lead by 1.0. **Built anyway on a smaller claim, by an owner decision made after seeing 2026 (2026-12-25).** The bar stays missed, and the site may give the defenses' 2018–2025 lead over drafted ones only next to the 2026 miss (owner, later that day). It may make no such claim for kickers. It may say our defense order predicted scores better than recent points in both 2018–2025 (.28 against .12) and 2026 (.29 against .09). Kickers are called close to a coin flip. What the site uses, `streamers-v3`, fixes data mistakes found in the graded one and adds four things for defenses (`V18`: pressure the opponent allows, pace, weather, its own starters out), which took 0.4% off the average miss on 2018–2025; six tried for kickers and the backup quarterback missed ([`perf/streamers-factors.md`](perf/streamers-factors.md)). It is fitted on 2015–2025 only and has not been graded on a season it had not seen. **In 2027 our defense order must predict scores better than the opponent's expected points alone, or we switch to the betting line** (owner, 2026-12-25; [`perf/streamers.md`](perf/streamers.md)) | ⬅ **built 2026-12-25, not deployed**. The backend is on `launch-2-api`, the page on `launch-2-web` |
| **P10** | Rookies | A migration for `player_draft` and `report_link`. Open work computed on read. Starter odds by draft slot and the week-by-week curve, frozen as versioned JSON. `GET /api/v1/rookies` and its page. Next year's class from CollegeFootballData, labelled a list, not a ranking. No college-stats model (§9) | before the draft, April 29, 2027 |
| **P11** | Moves, waivers and This week | For a member's league: the best lineup, then the free player, kicker or defense that adds the most, then the next with the first one added, until a move adds under a point — each with who he replaces, both numbers and the reasons. `GET /leagues/{id}/moves` and `/waivers`; the This week and Waivers pages. Three PRs. Kickers and defenses stay in it (owner, 2026-12-25). **Changed 2026-12-27 (owner):** it is part of My Teams and not two pages. A league opens on League, Matchup, Roster or Waivers; "Do these next" is on Roster; Waivers lets a member try a move before making it | ⬅ **built 2026-12-27, not deployed**, on `feat/league-pages` ([review](reviews/2026-12-27-league-pages.md)) |
| **P12** | Trades | `POST /api/v1/leagues/{id}/trades/evaluate`: both teams' best lineups solved before and after for every remaining week, the change per week and on average for both sides (§7, 2026-12-23), and up to four trades that help both, the search capped from a measurement on the server. The Trades page, with the trade in the URL. Never a value beside a single player | May–July 2027 |
| **P13** | Track record, then the landing page | `GET /api/v1/record` grades every locked call against what happened — what didn't work included, nothing typed in by hand. Then the landing, sign-up and link preview: a section only for a feature that is live, and every number traced to the record or [`kai/findings.md`](kai/findings.md). The landing's map and headline came early, with P8's Games page (owner request 2026-12-24); its other sections still wait for their features. Sign-up, sign-in and the link preview were built early too (owner request 2026-12-26). Two PRs | August 2027 |
| **P14** | Preseason dry run | Replay 2026 week 16 pull by pull from our own tables, and rank, with evidence, every number that changed, anything late, missing or wrong, response times while a pull runs, and what each source going down does. Fixes nothing | August 2027 |

**Rows 8–11 as they stood until 2026-12-23**, kept so that the code comments and docs that cite them
by number still point at something written down:

| # | Phase | Ships |
|---|---|---|
| 8 | Roster tools | `LineupOptimizer`, `SeasonSimulator`, `TradeEvaluator`, `WaiverBoard`. §7 made real. |
| 9 | Consensus board | FFC ADP ingest + `player_adp` + Sleeper `owned%`/trending → the market board (a members' board since 2026-09-28, §2; it was "the logged-out top 100"). In-season it's rest-of-season; **August 2027 it becomes the draft board** with no rework. |
| 10 | iOS (Expo) | ~Nov. Same REST API. Native navigation + push — a webview wrapper fails Apple guideline 4.2 (minimum functionality). |
| 11 | Perf pass | Cache → matview → indexes, measuring after each. **Order survives Phase 3.5's finding, expected magnitudes do not** — the matview and index attack the dominant cost (the scan), so they should beat §9's prediction rather than trail it. Sample Postgres CPU, not just the JVM's. Plus the trade simulator as a second endpoint for the ruleset-hash cache. |

**What the new order leaves open** — written down now rather than discovered later:

- **No prompt schedules the perf pass (old 11), iOS (old 10) or the market-consensus board (old 9).**
  `player_game_stats`' no-index invariant (§4, [`architecture.md`](architecture.md)) still expires at
  "Phase 11", which now has no date. [`kai/plan.md`](kai/plan.md) lists Fantasy Football Calculator
  as a source for August drafts, but no prompt ingests it.
- **Of old 8, `LineupOptimizer` and `RestOfSeason` exist (`leagues/`); `TradeEvaluator`,
  `WaiverBoard` and `SeasonSimulator` do not.** P11 and P12 cover moves, waivers and trades. No
  prompt names `SeasonSimulator`.
- **P7 is the first table of signals.** The Phase 6 brief moved `SignalKey` to Phase 9, and §3.3
  and [`architecture.md`](architecture.md) make it the only place a blendable signal is named.
  Whether P7's four multipliers are `SignalKey`'s was for P7 to settle against that invariant.
  **Settled 2026-12-24: they are not.** They are `WeekSignal`'s, and §3.4 says why.
- **P9 adds scorable stats that `StatKey` does not name** — kicks by distance, team sacks and
  takeaways, points allowed. **Settled 2026-12-25:** `StatKey` stays the only place a skill player's
  scorable stat is named, and `StreamerStat` is the only place a kicker's or a defense's is. They are
  separate because points allowed pay by a table, which `ScoringEngine`'s dot product cannot say.
- **§7 still ranks waivers by ΔEW.** P11 ranks moves by the points they add to the best lineup, and
  no owner decision covers waivers yet; the 2026-12-23 one covers trades.
- **The new `DESIGN.md` forbids things the live site ships, and P4 says keep every feature.** It
  says no player photos or team logos and no red or green. The site hotlinks ESPN headshots and
  logos (owner decision 2026-10-20, `HEADSHOTS_ENABLED`) and colours the player view's heat tables
  green to red (also an owner decision). Its nav has no My Teams or Scoring, and both pages exist.
  P4 needs an owner call on each before it starts. **Decided 2026-12-23 (owner): My Teams and
  Scoring stay in the nav**, so P4 adds them to `DESIGN.md`'s nav list. Photos, logos and heat
  colours were left undecided then, to ask before P4 started. **Decided 2026-12-24 (owner), which
  closes this point:**
  - **Player photos and team logos are dropped, everywhere.** This reverses 2026-10-20.
    `lib/headshot.ts` and its switch are deleted, and `csp.ts` now names no image host. The API still
    sends `espnId` and `teamLogo`; nothing draws them.
  - **The heat tables keep their four bands and their cut-offs, in `DESIGN.md`'s palette.** The best
    figures sit on the brightest tile and the worst on the darkest. Nothing on the site is green or
    red for good or bad any more.
  - **My Teams and Scoring stay in the nav**, confirming 2026-12-23's. They come after Rankings, and
    both are in the phone's tab bar.

  **Changed 2026-12-27 (owner), from a prototype that is not in the repo.** Player photos and team logos stay
  out. What is different:
  - **Green, amber and red are back**, in stat boxes only, for how good a figure is. This reverses the second of
    the three above. The tables keep their four bands and cut-offs, except that a quarterback's snaps are not
    judged. A gain is still lit and a loss still soft.
  - **There is a light theme**, and Auto. Dark is what a new visitor gets. The landing page, the shared link's
    picture and the map are always dark.
  - **This week is part of Rankings.** `/week` sends you there. Kickers and defenses are two more positions on it,
    and their own page stays, with what your league has free.
  - **The nav starts with My Teams**, then Rankings, Games and Injuries. Those four are the phone's tabs, with More.
  - **My Teams is one league at a time**, on four views with addresses of their own: every team ranked by its best
    lineup, the week's matchup, the roster with what to do next, and who is free. No win chance and no title odds:
    a matchup is a gap in points. Trades stay out until P12.
  - **Games is a map you choose the light of**: points, weather, who is hurt, stars or your own team. **Injuries
    is a table** with a panel about one player. Both keep every fact and address they had.
  - **Stadium photos and team colours are allowed.** All thirty stadiums have a photo with a free licence.
- **P9's `V17` overlaps what `player_game_stats` already stores.** V1 has field goals by distance
  and PATs, and individual defensive stats that add up to a team line for everything but points
  and yards allowed. That is why "ingest every position" exists ([`architecture.md`](architecture.md)).
  A second copy of 2020–2026 kicks can disagree with the first after a stat correction. P9 should
  say why it needs new tables (the 2015–2019 backfill may be the reason) or read the existing
  columns. **Decided 2026-12-23 (owner): reuse the kicking and defense stats already stored, and
  add only what is missing.** What is missing is listed in
  [`perf/streamers.md`](perf/streamers.md), measured 2026-12-25, and `V17` adds that and no more. It
  goes back to 2020, where `games` starts, and not 2015: the model is fitted from nflverse's files.
- **"The reasons always add up" and "one decimal" ([`DESIGN.md`](../DESIGN.md)) conflict on screen.**
  Rounded one at a time, the parts can miss the rounded total. In
  [`kai/design/source/Injuries.html`](kai/design/source/Injuries.html) 3 of 19 rows miss by 0.1 to
  0.2; Barkley shows 9.8 − 1.0 − 0.6 = 8.3. P6 and P7 need a display rule before they show parts.
  **Decided 2026-12-23 (owner): the parts shown must add up to the total shown, and any leftover
  goes in a small "other" part.** `/projections` sends that part as `other`, to two decimals. A page that
  shows one decimal has its own, bigger leftover to work out.
- **[`kai/data/venues.csv`](kai/data/venues.csv), P2's seed, fixes the roof per stadium.** nflverse
  records `roof` per game, and five of these stadiums can open: ARI is `open`, and ATL, DAL, HOU and
  IND are `closed`. P2 has to decide what a retractable roof means for "outdoor games only". The
  HOU row also still says Reliant Stadium, which has been NRG Stadium since 2014. **Decided
  2026-12-23 (owner): for those five stadiums, save the forecast, but count no weather unless the
  roof is known to be open.**

### To test in summer 2027

- **Switching off his role's raises for top players:** `ROLE` adds nothing for a player with 15 or more usual points. The owner
  put it here on 2026-12-25, and it isn't to be started before then. On 2018 to 2025, in the 192 games where his role adds
  more than 1.5 points to one of them, the numbers came out 2.27 too high, against 0.24 without it, and a limit didn't cure
  that ([`perf/week-signals-limits.md`](perf/week-signals-limits.md#what-happened)). Commit the rule before measuring
  anything. Those seasons are where it was seen, so they can't prove it, and 2026 has been read once already, so it isn't
  unseen either. To be graded on 2027, the new file has to be frozen before that season's first kickoff.

### What Phase 3.5 found — and why it was worth doing first

The baseline was captured before any new phase added compute, which is the only reason it means
anything. It also **disproved the hypothesis the whole performance story was built on.**

Handoff §9 asserts the bottleneck is Java recomputation. Measured at 20 VUs: **Postgres 5.3 cores
against the JVM's 0.73 — 88/12, 20.7 ms versus 2.9 ms per request.** §9 is right that this isn't
disk (4,044 buffer hits, zero reads) and wrong about which CPU is busy. Three sequential scans at
256 req/s cost about seven times the dot-product over the 6,037 rows that survive them.

Two things follow. Phase 11's *order* is unchanged — a cache hit skips the scan and the scoring
both, so it stays first. But its *expected magnitudes* invert: the matview and the indexes are
no longer supporting evidence for a story about recomputation, they are the fix for the actual
dominant cost. And handoff §12 Q4's stock answer is now wrong as written; the corrected version is
in the doc, and it is a better answer than the original because it describes a hypothesis that got
tested and failed rather than one that got confirmed.

### Phase 4 — shipped

**The first action was a measurement, not a migration** — and the measurement corrected this brief in
three places. Probed the live `games.csv` on 2026-09-08: 7,548 rows, seasons 1999–2026. What the
column types are actually justified by:

| Column | What the data does | Therefore |
|---|---|---|
| `spread_line`, `total_line` | **3,321 of 7,388 spreads and 3,681 total lines carry a half point**, and nothing carries more than one decimal place. Ranges −19…27 and 28.5…63.5 | `NUMERIC(4,1)`. **`SMALLINT` would round 3.5 → 4 and silently corrupt every line** — the `def_sacks` lesson exactly |
| `temp`, `wind` | `temp` runs −6…109, `wind` 0…71, both blank on 2,342 rows. **`wind` is legitimately 0 in 29 rows since 2020**, and blank ≠ dome — 297 *outdoor* games have no temperature either | nullable `SMALLINT`, and blank must land as `NULL`, not `0`. `CsvValues.shortValue` defaults to 0 and is the wrong helper; `shortOrNull` was added beside it |
| `away_moneyline`, `home_moneyline` | ~~exceed ±32,767 on heavy favourites~~ — **they do not.** The most extreme value in 27 seasons is −5,000, which `SMALLINT` holds with 6.5× to spare | `INT` anyway, but for headroom against a feed we don't control, not because `SMALLINT` overflows. The original reason here was wrong |
| `roof`, `surface` | four roofs, longest `outdoors` at 8 chars; eight surfaces, longest `matrixturf` at 10. Both sometimes blank — 43 of the 272 2026 rows have no roof yet | `VARCHAR(12)` / `VARCHAR(16)`. Headroom on purpose: `CsvValues.text` truncates rather than failing, so an undersized column stores a wrong value quietly |
| `home_score`, `away_score` | absent for the 272 unplayed games; **0 is a real score** (32 shutouts since 2020) | nullable `SMALLINT` |
| ~~`result`, `total`~~ | **not stored.** Verified across all 7,276 played games with zero exceptions: `total` = home + away, `result` = home − away | derived on read, for the same reason `implied_team_total` is. A stored one goes stale the moment a score is corrected |
| ~~`over/under_odds`, `*_spread_odds`~~ | **not stored**, though §5 lists them under the Vegas layer. They are the *vig* — the price of taking a side, not the line | `implied_team_total` reads the line and never the price. Add them the day something consumes them |

`V4__games_betting_and_results.sql` widened `games`; `GameIngestor` went from reading 8 of the
source's 46 columns to 18, with no new HTTP source and no new client. Its `UPSERT` now generates the
`INSERT` list, the `DO UPDATE SET` list and the argument array from one ordered `List<Field>`, the
way `StatIngestor` already did — at seventeen bind positions a spread landing in `total_line` still
type-checks. `implied_team_total` remains **derived on read** (`total_line/2 ± spread_line/2`), never
a column — §4.

The fixture already held both cases the brief named — `2024_02_TB_DET` is a dome game with a blank
`temp` *and* a fractional 7.5 spread — so those needed assertions rather than new rows. Three real
rows were appended for the shapes it lacked: an away favourite (`2024_05_BAL_CIN`, −2.5), a 2026 game
with a line but no score, and a 2026 game with neither. `IngestionTests` went 9 → 17 tests, including
one that nulls a spread and re-runs the ingest to prove `DO UPDATE SET` refreshes it — the failure
mode that would otherwise be invisible, since a line lands a week after the schedule row does.

**Acceptance: met.** `SELECT count(*) FROM games WHERE season = 2026 AND spread_line IS NOT NULL`
returns **112** of 272, re-probed 2026-09-08 and matching the source exactly. Lines land roughly a
week ahead of kickoff, so this number grows all season and a re-run must not regress it. Cost to the
rankings plan, measured: **+11 buffers of ~2,640**, 0.4% — see `docs/perf/baseline.md`.

### Phase 5 — brief

The biggest single chunk left, and fully specifiable now: handoff §8 already settles every security
decision, and §2 above settles the access model. Nothing here waits on Phase 4.

**Why it comes before projections.** The whole product model is "logged out sees the top 100, an
account sees everything" — the model as it stood then; §2 made the website members-only on
2026-09-28. That makes the filter chain load-bearing infrastructure rather than
late-phase polish — every personalized feature after this one assumes it exists.

**What is already in place and unused:** the `users` table (V1, email + Argon2id `password_hash`) has
**zero code touching it**; `scoring_profiles.user_id` FK is in place; `ScoringProfiles.evict(long)`
exists and nothing calls it. What is *not* in place: no Spring Security, no JWT library, no Redis
client, no Bucket4j on the classpath, and **no write endpoint anywhere in the codebase** to model a
`POST` on.

#### 5a — Auth (backend)

Handoff §8 has twelve rows. **This table is all twelve**, because the first draft of
this brief listed five, said "no deviations", and silently dropped four — caught by
diffing it against §8 row by row rather than by reading it.

| §8 row | Decision |
|---|---|
| Password | Argon2id via Spring Security's `Argon2PasswordEncoder`. Not BCrypt. **Needs BouncyCastle on the classpath** — it fails at first use rather than at startup, so a missing dependency looks like a login bug |
| Access token | JWT, HS256, **15-minute** expiry, secret from env — never `application.yml` |
| Refresh token | opaque 256-bit, **hashed** at rest, `HttpOnly; Secure; SameSite=Strict` cookie, **rotated on every use**; reuse of a consumed token revokes the whole family |
| Tenant isolation | `user_id` filter **in the repository query**, not a service-layer check. And the compile cache must carry the owner — see 5b |
| Authorization | **`@PreAuthorize` on every mutation.** Never trust a client-supplied `userId` in a body or path. *Was missing from this table* |
| Input validation | **`@Valid` on every request DTO.** Phase 5 ships the codebase's first request bodies, so today's `@Min`/`@Max` on query params covers none of it — this is the row that bites hardest. Ruleset JSON keeps going through `RulesetValidator`'s `StatKey` allowlist. *Was missing* |
| Rate limit | Bucket4j + Redis — tight on `/auth/*` (5/min/IP), loose on reads |
| CORS | explicit allowlist of the Vercel origin. Not `*` |
| Transport | **HTTPS only, HSTS on.** Terminated at Fly and Vercel; HSTS through Spring Security's headers DSL. *Was missing* |
| Dependencies | **Dependabot on, `mvn dependency-check` in CI.** `.github/` holds nothing but `workflows/ci.yml` today. *Was missing* |
| SQL injection | already satisfied — `PlayerSort`/`RankingScope`/`ScoringPosition` whitelists, proved by `QuerySafetyTests` attempting the attack |
| Secrets | already satisfied in shape — but `.env` is byte-identical to `.env.example` and neither carries `JWT_SECRET` yet |

`V5__auth.sql` adds `refresh_tokens (id, user_id, token_hash, family_id, issued_at, expires_at,
consumed_at, revoked_at)` with its own indexes — `players` and `refresh_tokens` are not the frozen
table, only `player_game_stats` is.

**Decided: stay on `JdbcTemplate`.** Handoff §11 says "entities land in Phase 5 where the writes
are", and §4's ORM row assumed Spring Data JPA for CRUD; both are now marked superseded there. Two
persistence idioms for two small tables is worse than one, and every read path in the codebase is
already `JdbcTemplate`.

But note the cost, because it is not zero: **`ddl-auto: validate` is currently a no-op.** There are
zero `@Entity` classes, so it validates nothing, and the architecture doc's invariant — *"`validate` fails fast
the moment a JPA entity drifts from a migration"* — is vacuous today. Choosing `JdbcTemplate` keeps
it vacuous. If that guard is wanted for real, this is the phase to introduce entities and say so.

#### 5b — The filter chain

**Default-deny, and this is the part to get right.** `permitAll` on an explicit short list and
`authenticated()` on everything else, so a new endpoint is private until someone deliberately opens
it. Never the inverse.

**The list, settled — because the first draft of this brief contradicted itself.** §2 says *your
rankings* need an account; the `permitAll` list named only `/api/v1/public/**`, `/api/v1/auth/**`
and `/actuator/health`; and acceptance test 3 below says `GET /api/v1/rankings` is public. All three
cannot hold.

The resolution is that **the filter chain gates endpoints and the query gates rows.** The read
endpoints were public *(until 2026-09-29 — see §2; they now need a token, and the row filter below
still decides which profiles a member may use)*; *which profile* you may score against is decided by
the ownership-filtered query, not by the chain. A logged-out caller carries `userId = null`, so
`WHERE id = ? AND (user_id IS NULL OR user_id = ?)` resolves presets and nothing else — public data
under public rules, and no way to name a profile you do not own. Default-deny is intact: a *new*
endpoint is still private until it is listed.

```
permitAll:     GET /api/v1/players/**, GET /api/v1/rankings, GET /api/v1/scoring-profiles,
               /api/v1/auth/**, /api/v1/public/**, /actuator/health
authenticated: everything else, every mutation included

since 2026-09-29 (§2):
permitAll:     /api/v1/auth/**, /actuator/health
authenticated: everything else -- every read and every mutation

since 2026-12-02 (owner decision):
permitAll:     /api/v1/auth/**, /actuator/health, GET /api/v1/version
authenticated: everything else
```

`ScoringProfileQueryRepository.PRESETS` grows `OR user_id = ?` bound to the JWT subject **in the
query**. Profile writes must call the existing `ScoringProfiles.evict(long)` or a user will keep
scoring against their pre-edit ruleset.

**The compile cache is an authorization bypass unless it is fixed in the same change.**
`ScoringProfiles.compiled` is a `ConcurrentHashMap<Long, ResolvedRuleset>` filled by
`computeIfAbsent(profileId, …)`. Once user B has warmed profile 5, `byId(5)` hands it to anyone —
the filtered query is never reached. Cache the `(ResolvedRuleset, ownerId)` pair and re-check the
owner on a hit; the filtered query stays authoritative on a miss, and a non-owner gets **404, not
403**, so existence does not leak. **The test has to warm the cache as B before reading as A**, or
it passes without touching the bug.

Also tighten `actuator` from `show-details: always` to `never` — first written here as
`when-authorized`; `application.yml` ships `never`, though its comment still says "details only for
an authenticated caller".

#### 5c — Web shell

**Next.js 16 App Router**, TypeScript, Tailwind, TanStack Query + TanStack Table. **Mobile-first**,
since Phase 10 is the same product on a phone.

This brief said "Next.js 15" when 15 was current. Checked against the registry on 2026-09-12 and
amended rather than left to drift — the intent was always *the current App Router*, not the number:

| | Version | Note |
|---|---|---|
| Node | **24.21.0** | Krypton LTS. **Node 20 went EOL 2026-04-30** and was what this machine had |
| Next.js | **16.3.5** | engines `node >= 20.9.0` |
| React / React DOM | 19.3.0 | |
| TypeScript | **6.0.3, not 7.0.2** | see below |
| Tailwind | 4.3.3 | CSS-first config; there is no `tailwind.config.js` by default any more |
| TanStack Query / Table / Virtual | 5.102.8 / 9.2.4 / 3.14.12 | |

**TypeScript 7 and ESLint 10 are both held back, and it is the same blocker.**
`eslint-config-next` bundles its *own* `typescript-eslint` and `eslint-plugin-react`, and neither
supports the next major of the thing it wraps. Measured against Dependabot's PR #17, not assumed:

| Proposed | `npm run build` | `npm run lint` |
|---|---|---|
| typescript 6.0.3 → **7.0.2** | passes (typechecks in **173 ms** against 1,212 ms — the native rewrite is real) | `typescript-eslint does not support TS 7.0` — their issue #10940 tracks TS ≥ 7.1 |
| eslint 9 → **10.10.0** | passes | `eslint-plugin-react` calls `context.getFilename()`, removed in ESLint 10. `TypeError`, exit 2 |
| @types/node ^20 → **^22** | passes | passes — taken |

Both failures land on lint and not on build, which is exactly why the frontend CI job runs lint
first and is not `continue-on-error`: it caught PR #17 in 20 seconds. The React 19 hook rules are
not decoration either — they found three real `setState`-in-effect bugs while this shell was being
written. `dependabot.yml` ignores those two majors with the reason written down; drop the ignores
when `eslint-config-next` ships support. **"Latest" and "current" are not the same word.**

Screens: public landing (top 100; shipped 2026-09-28 as a landing page with no live board, §2) · register/login · rankings table (virtualized, ~610 rows) ·
player detail with game log · profile switcher · custom ruleset builder.

Access token in **memory only, never `localStorage`** — the refresh cookie is the persistence
mechanism and it is `HttpOnly` for exactly this reason. CORS is an explicit allowlist of the Vercel
origin, not `*`.

**The attribution footer ships here.** nflverse (CC BY 4.0) and FFC both require it and it has been
owed since Phase 0.

#### 5d — Deployment

**One Oracle Cloud Always Free VM (backend + Postgres + Redis, behind Caddy) + Vercel (frontend),
joined by one purchased domain.**

This is not what this section said until 2026-09-14. It said *Fly.io + Neon + Vercel*, on the premise
that "all three have free tiers that do not spin down mid-session." **That premise expired.** Checked
against each vendor's own pricing page rather than against a blog, on 2026-09-14:

| Host | Free and always-on? | What the vendor's page says |
|---|---|---|
| Fly.io | ✗ no free tier | shared-cpu-1x / 1 GB = **$5.70/mo** |
| Koyeb | ✗ free tier removed | Pro from $29/mo; only a "Free 5h" serverless Postgres |
| Render | ✗ sleeps | spins down after **15 min** idle, ~1 min wake, 750 instance-hours/mo |
| Google Cloud | ✓ 1× `e2-micro` | always-free in three US regions, 30 GB disk, but **1 GB egress/month** |
| **Oracle Cloud** | ✓ 2 OCPU / 12 GB Ampere A1 | 1,500 OCPU-hours + 9,000 GB-hours/mo, **10 TB/mo egress**, 200 GB block storage, 1 free load balancer |

A search result ranked Koyeb first for "always-on, no credit card required". Its own pricing page says
the free tier is gone. That is the difference between a search result and a primary source, and it is
why this table records who said each number.

**The constraint that eliminates the sleeping tiers is the scheduler, not cost.** `IngestScheduler` is
`@Scheduled(cron = "0 0 6 * * *", zone = "America/New_York")` and only fires inside a live JVM. 06:00
ET is not an HTTP request, so any host that stops an idle process silently recreates the three-day
outage this deploy exists to end. That rules out Render and Cloud Run, and it is the same argument
that made `auto_stop_machines = false` load-bearing on Fly. With no free always-on PaaS left, the
honest answer is an always-free IaaS VM — and Oracle's is the only credible one, Google's 1 GB of
monthly egress being too tight for a public site.

Going to a VM **removes two dependencies rather than adding them**: Postgres and Redis have been in
`docker-compose.yml` since Phase 0, so they simply run there. Neon and Upstash both disappear. That
also retired a latent bug nobody had hit yet — `RateLimitConfig` builds its Lettuce client from a
hardcoded `redis://host:port` with no password and no TLS, and could never have connected to Upstash
at all.

**The domain is a design constraint, not packaging.** The refresh token is a `SameSite=Strict`
cookie (§5a, handoff §8), and Strict is decided by *registrable domain*, not by origin. A
`*.vercel.app` frontend calling a `*.fly.dev` API is cross-site, so the browser would never have sent
that cookie to `POST /api/v1/auth/refresh` — every page reload silently logging the user out.
`allowCredentials(true)` does not help; that is the CORS layer and this is the cookie layer, and both
must permit it. **Local development hides this entirely**, because `localhost:3000` and
`localhost:8080` are same-site — SameSite ignores ports. One domain, apex on Vercel and `api.` on the
VM, keeps `SameSite=Strict` exactly as specified instead of weakening it to `None` to suit the
hosting. ~$12/yr, and the only money in the plan.

**Consequence, written down rather than discovered:** Vercel preview deploys are served from
`*.vercel.app` and are therefore cross-site from `api.<domain>`. **Auth does not work on previews** —
reads do, sign-in does not.

Three things verified rather than assumed, because a free tier is a claim until it is measured, and
so is a header:

1. **The data move — settled, and the method survived the host change.** `scripts/db-restore.sh`
   (was `neon-restore.sh`) does a **full** `pg_dump`, not `--data-only`: a data-only restore checks
   foreign keys as it loads, so it depends on table ordering and wants `--disable-triggers`, which
   needs a superuser a managed database does not grant. A full dump creates constraints after the
   data and carries `flyway_schema_history`, so the app boots, validates, finds v5 and does nothing.
   Proved against a throwaway Postgres 16: row counts compared before and after, and the app logged
   *"Schema is up to date. No migration necessary."* It refuses a non-empty target. The database was
   **37 MB** on 2026-09-14, re-measured — the 33 MB previously recorded here predates 2026 week 1
   completing. It now travels over an **ssh tunnel**, because `compose.prod.yml` binds Postgres to
   `127.0.0.1` and nothing should change that.
2. **HSTS was configured and was not being sent.** `SecurityConfig` has had an
   `httpStrictTransportSecurity()` block since 5a, and Spring Security only emits that header when
   `request.isSecure()` — which is false behind a proxy that terminates TLS, unless forwarded headers
   are honoured. `application.yml` set no `server.forward-headers-strategy`, so handoff §8's
   "HTTPS only, HSTS on" row would have shipped **unsatisfied, with correct-looking config**. Found
   by curling the running stack and grepping the response headers: `x-frame-options` and
   `x-content-type-options` were both present, and it is their presence that made the missing third
   one look like it was there. Fixed with `forward-headers-strategy: framework`, and re-verified —
   `strict-transport-security: max-age=31536000 ; includeSubDomains`.
3. **The rate limiter's trusted-header assumption is a claim about the host.**
   `AuthRateLimitFilter.clientIp()` reads the **first** entry of `X-Forwarded-For`, justified by a
   comment saying the proxy overwrites it. Fly *appends* to a client-supplied header, so that comment
   would have been false there and the 5/min limit bypassable by varying a forged IP. Caddy, with
   `trusted_proxies` unset, discards an incoming value and writes the real peer — so the code is
   correct here. **Proved in both directions, because one direction was not enough:** six logins
   each carrying a *different forged* `X-Forwarded-For` still produced `401 401 401 401 401 429`, so
   a forged header buys nothing. That alone would also have been the result if the limiter had
   collapsed to a single global bucket — which, with `forward-headers-strategy` newly added, was a
   live possibility and a far worse bug than the one being tested for. So: with the host's bucket
   exhausted at `429`, a request from a *different source IP* at the same instant returned `401`.
   Buckets are per client, and a forged header does not create one. The Caddyfile carries a warning
   against adding `trusted_proxies` without re-running both halves.

**Cold start is no longer a design input.** It mattered on Fly because auto-stop was on the table;
with `restart: unless-stopped` on a machine that never idles down, the number that matters is that
the process stays alive. Measured anyway on the real image, which builds and runs on `linux/arm64`
as the Ampere A1 requires: **3.82s** from `docker restart` to a `200` on
`/actuator/health/liveness`, polled at 100 ms. The first draft of this line said 3.4s, which was
Spring's own "Started FantasyKaiApplication in 3.422 seconds" — an application-startup log line, not
a served request. They are different measurements and the review caught the substitution.

**The health check points at `/actuator/health/liveness`, not `/actuator/health`.** `ingestFreshness`
reports DOWN when the daily pull has stopped, which is degraded rather than dead, and a probe on the
aggregate would restart a machine serving six seasons perfectly. Demonstrated live during the local
verification: with an empty database the aggregate was `503 DOWN` while liveness was `200 UP`.

Secrets — `JWT_SECRET`, `POSTGRES_PASSWORD`, `ALLOWED_ORIGINS`, `API_DOMAIN`, `ACME_EMAIL` — live in
`deploy/.env` on the VM, which is gitignored. Every one is marked required in `compose.prod.yml`, so
a missing one fails at `docker compose up` naming the variable rather than starting a container that
dies later.

The runbook, the firewall trap, and the nine acceptance checks are in
[`../deploy/README.md`](../deploy/README.md).


#### 5a/5b — shipped

`com.fantasykai.auth`, 16 classes, `V5__auth.sql`, 28 new tests (130 in the suite). Three things
the brief did not anticipate, each found by a test rather than by review:

| Found | Why it mattered |
|---|---|
| **`@Transactional` rolled back the family revocation.** `rotate` revokes the family and *then*
throws on a replay; the throw undid the revoke, so theft detection ran and left no trace | The
replay test failed on the *second* assertion — the replayed token was refused, and its siblings
stayed live. `noRollbackFor = InvalidTokenException.class` |
| **`ResultSet.wasNull()` reports on the last column read**, and Java evaluates arguments left to
right — so a preset's NULL owner was read as user 0 | Every preset 404'd for everybody. Caught by
the whole existing suite going red, which is what a good suite is for |
| **A test with no Redis container uses the developer's.** `spring.data.redis.host` defaults to
`localhost:6379` | Rate-limit buckets leaked across test classes; unrelated tests failed on the
sixth login. Test config now points at `redis.invalid` so the dependency has to be declared |

The rate limit is per IP rather than per account, so register and login share one bucket — an
attacker guessing passwords varies the password and one enumerating accounts varies the email, and
neither resets the count. **Since 2026-09-29 refresh and logout have a bucket of their own** (30/min):
every page load spends a refresh, and sharing 5/min with login let a member's own page loads spend
the attempts signing in needs. Everything else under `/auth` stays in the strict bucket by default.

#### Acceptance — each of these is a test, not a checklist item

The Phase 3 precedent is `QuerySafetyTests`, which proves the SQL-injection defence by *attempting
the attack* and then checking the table survived. Auth gets the same treatment:

1. **User A cannot read user B's scoring profiles** — the single most important test in the phase.
2. **Replaying a consumed refresh token revokes the family**, and the old access token stops working.
3. **`GET /api/v1/rankings` is public** *(reversed 2026-09-29: every read is now 401 without a token —
   `ReadApiTests.everyReadNeedsAnAccount`)*; **`POST /api/v1/scoring-profiles` is 401 without a token** and
   403 with a valid token for another user's row.
4. **The 6th `/auth/login` in a minute from one IP is 429**, and the 6th read is not.
5. **A JWT signed with the wrong secret is rejected**, and an expired one returns 401 not 500.
6. **A cache hit is not an authorization bypass** — B reads their own profile, warming the compile
   cache; A then asks for the same id and gets 404. Without the ordering this test passes for the
   wrong reason, which is why it is written down as an ordering rather than an assertion.

Prove the constraint by trying to violate it. That is the working agreement, and it is what makes
these numbers defensible out loud.

### Phase 6 — brief (V1)

Written 2026-10-08 from a read-only inventory of the code, the database and the candidate sources,
and four owner decisions taken the same day. **No code exists yet; 6a starts when the owner
approves this section.** Every weight below is a hypothesis for 6a and 6b to measure, per §6's
credibility requirement.

**The shape is §3.1, unchanged:**

```
our model -> projected raw stat line (13 StatKey columns + usage)    stored, never points
          -> ScoringEngine, unmodified                               the code every board uses
          -> the member's ResolvedRuleset                            their league, their rates
          -> expected points for that league -> the projected board and the player page
```

**What already exists to build on** (measured 2026-10-08):

- `player_game_stats` already stores the model's inputs: `pass_att`, `rush_att`, `targets` and
  `snap_pct` sit beside the 13 `StatKey` columns. **The frozen table needs no change.**
- `StatLine(position, double[13])` takes fractional values, so a projected line scores through
  `ScoringEngine.score` as it is. `ScoringProfiles.byId` (ownership + cache), the `ScoringPosition`
  whitelist and `PointsTally` (for ROS later) are reusable; `StatColumns` needs its hard-coded
  `s.` alias made a parameter.
- Vegas: every 2020–2025 regular-season game has a spread and a total (0 of 1,615 missing), so
  the backtest has lines everywhere. 2026 has them for weeks 1–5 only (79 games): they land about
  a week ahead. `spread_line` correlates +0.45 with the home margin over 2020–25 — positive means
  the home side is favoured, measured rather than read from a data dictionary.
- No preset uses a threshold bonus (V3, on purpose).
- No projection code, table, branch or TODO exists anywhere — only these docs.

**The source is an internal model, because nothing else qualifies.**

| Candidate | Raw components? | Verdict |
|---|---|---|
| Sleeper `GET /projections/nfl/{season}/{week}` | yes — pass/rush/rec yards and TDs, `fum_lost`, 2-pt | **No.** All 3,117 rows for 2026 week 5 say `"company": "rotowire"` (probed 2026-10-08): a licensed provider's expert projections behind an undocumented endpoint. §4 (no expert content, ever) and §9 forbid it |
| FantasyPros, ESPN projections, ffanalytics-style scrapes | varies | **No.** Same reason; ESPN is league import only (§4, §5) |
| nflverse `injuries/injuries_{season}.csv` | — | **Yes, as the availability input.** CC BY 4.0, keyed by `gsis_id`; 2024 and 2025 exist for the backtest, 2026 is current through week 5 (probed 2026-10-08) |
| nflverse ffopportunity (expected fantasy points) | — | Not for V1: it explains a game already played, it does not forecast one. A candidate efficiency input later |

**Owner decisions, 2026-10-08.**

1. **Bonuses are expected, not stepped.** A threshold bonus is non-linear, so scoring the *mean*
   line would give a back projected for 95 rushing yards nothing and one projected for 101 the whole
   bonus. Expected points = `ScoringEngine.score(meanLine, rules without bonuses)` + Σ bonus ×
   P(stat ≥ threshold), with P from per-position residual distributions measured on 2020–25 — the
   same σ §7 needs for win probability. `ScoringEngine` is not modified, and for a ruleset with no
   bonuses (every preset) the result is bit-identical to `ScoringEngine.score(meanLine, rules)`.
2. **V1 is the next unplayed week only.** Rest-of-season needs lines for weeks that have none yet,
   so it would run on a fallback nothing has validated. ROS is weekly projections scored per week
   and summed — the score-then-sum invariant — so it is V1.1, and it must exist before Phase 8.
3. **Phase 6 goes ahead of 11.5.** The end-of-life risk kept accruing until 11.5 was built, 2026-12-24.
4. **The backend was redeployed first** (2026-10-08; see [`deployment.md`](deployment.md)), so the projection
   endpoints land on a members-only API that production actually enforces.

**V1 scope.** QB/RB/WR/TE (the `ScoringPosition` whitelist); the next unplayed regular-season week;
overall and by position, which the existing filter gives for free; a "Week N projection" section on
the player page under its existing ruleset switch; a "Projected · Week N" scope on the board.
Labelled as fantasy-kai's model, with its backtest error beside it.

**The model** — §6's formula, each factor a candidate for the backtest to reject:

| Factor | V1 hypothesis |
|---|---|
| `team_volume` | the team's trailing plays and pass/rush split, moved by the implied team total (`total/2 ± spread/2`, derived on read) and by the spread as game script |
| `player_share` | exponentially weighted target share, carry share and snap share |
| `efficiency` | yards per target, catch rate, yards per carry, TD and INT rates — each regressed to the positional mean |
| `availability` | the week's injury report status as a multiplier (Out = 0); no report = 1, said in the explanation |
| rare stats | 2-pt, `fum_lost`, `ret_td`: a positional rate per touch |

Each of the 13 stats has an explicit rule. **Nothing is silently zero-filled** — the
`CsvValues.shortValue` trap one layer up.

**Storage — `V7`.**

- `player_week_projection`, keyed `(player_id, season, week, model_version)`, with `game_id`,
  `team_id`, `generated_at` and the last week of data it used. The 13 `StatKey` columns as `REAL`,
  generated from `StatKey`; projected usage (`pass_att`, `rush_att`, `targets`); the inputs it used —
  the `spread_line`/`total_line` snapshot, the shares and efficiencies — which are the explanation's
  parts; and the injury status. **No points column**, held by a schema test. An index on
  `(season, week)` is allowed: only `player_game_stats` is frozen.
- `injury_report`: the nflverse rows, raw (§3.2).
- Rows are upserted daily and **frozen at kickoff**, so the record of what was projected stays
  honest and the accuracy file can be re-checked against it.

**Ingest and the job.** An `InjuryIngestor` on `StatIngestor`'s `List<Field>` pattern, header
verified; optional, so a 404 is `SKIPPED`. A `ProjectionJob` after the 06:00 ET ingest, recorded in
`ingest_runs` as `fantasykai.projections` so `ingestFreshness` covers it — and runnable headless
(`OneShotContextTests`; the servlet-bean trap).

**API, members-only by the default-deny chain.**

- `GET /api/v1/projections?profileId&season&week&position&page&size` — the projected board.
- `GET /api/v1/players/{id}/projection?profileId&week` — the `ExplainedScore`: per stat, value ×
  rate = points; each bonus's probability and expected points; the factors.
- A separate endpoint on purpose: `/rankings` and the §9 baseline it carries stay untouched.
  Scored per request — at most one row per skill player active that season, 578–633 in each of
  2020–25 ([`architecture.md`](architecture.md)) — and no Redis: caching is Phase 11's.

**Missing data degrades the explanation, never the endpoint:** a bye, too little history, Out or
IR, no line yet (trailing team volume, said so), no injury report (availability 1, said so).

**Deviations from row 6, recorded rather than drifted into.**

- **`SignalKey` and `RankingRecipe` move to Phase 9.** V1's inputs are model features derived from
  stored stats, not signals blended into a rank; the first real blend is the consensus board.
- **`ExplainedScore` arrives for projections only.** The existing board still returns bare
  doubles, so §4's "every ranked number carries its parts" stays untrue of it — written down here
  rather than discovered later.

**Slices, each its own PR.**

| | Ships | Done when |
|---|---|---|
| 6a | Backtest harness + naive baselines (season-to-date and exponentially weighted means): projects week N from weeks < N across 2024–25 | `docs/perf/projection-accuracy.md` has MAE and bias by position under PPR, Half PPR and 0 PPR, MAE per stat, a pinned population, and a leakage test that a mutation breaks |
| 6b | Model v1 in the harness | it beats the best baseline on overall PPR MAE — **or the baseline ships, labelled as one** |
| 6c | `V7`, `InjuryIngestor`, `ProjectionJob` | a daily run fills next week's rows and freezes them at kickoff |
| 6d | Expected-bonus scoring, `ExplainedScore`, the two endpoints | the acceptance tests below |
| 6e | The player-page section and the board scope | browser-verified at phone and desktop widths |

**Acceptance — each a test, not a checklist item.**

1. `ScoringEngine` is unchanged and its tests pass.
2. With no bonuses, a projection's expected points are bit-identical to `ScoringEngine.score`.
3. The same projection under PPR and 0 PPR differs by exactly `rec × 1.0` — proof the projection is
   a stat line, not points.
4. Every `StatKey` has a projection column; no column holds points.
5. Projecting week N reads no row from week N or later — and fails when that filter is mutated.
6. The parts of an `ExplainedScore` sum to its total.
7. `QuerySafetyTests` cover every new string parameter; an anonymous call is 401; another member's
   `profileId` is 404, warm cache included.

**Measure first, in 6a:** the population the MAE is over (it moves MAE more than any weight
does); how optimistic the stored line is (nflverse keeps one line per game, likely the closing one,
while a live projection sees Wednesday's); and the injury reports' coverage of skill-position
player-weeks in 2024–25.

### Why the draft board is Phase 9 and not Phase 1

The season opens **September 10, 2026** — three days from this file's date. Draft ADP is frozen for
the next ~18 weeks. Shipping the consensus draft board first would mean shipping a museum piece and
having no reason to open the site until August. The in-season stack is what gets used in week 3.
Phase 9's board becomes the draft board next August with no rework, because the ADP ingest and the
`player_adp` table don't care which month it is.

---

## Appendix — reference links

- nflverse data releases — https://github.com/nflverse/nflverse-data/releases
- nflverse `games.csv` (betting columns) — https://github.com/nflverse/nfldata
- Sleeper API docs — https://docs.sleeper.com/
- Fantasy Football Calculator ADP API — https://help.fantasyfootballcalculator.com/article/42-adp-rest-api
- Polymarket Gamma API — https://docs.polymarket.com/
- Apple App Review Guidelines — https://developer.apple.com/app-store/review/guidelines/
- ESPN v3 endpoint notes (community gist) — https://gist.github.com/nntrn/ee26cb2a0716de0947a0a4e9a157bc1c
