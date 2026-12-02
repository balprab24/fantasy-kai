# Status report — fantasy-kai, 2026-11-30

This is a read-only diagnosis that feeds the frontend rescope. The previous report (2026-11-10, with
its 11-16 update) is in git history.

**Measured on:**
- a detached worktree of `origin/main` at **`395cbe1`** (#105), `~/fantasy-kai-diag`;
- 2026-11-30, 11:51–12:25 CST;
- JDK 25.0.4.1 and Node 24.21.0.

**What was not touched:**
- No app code was changed.
- Nothing was committed, pushed, merged or deleted, and nothing was deployed.
- Production saw only read-only checks.

**How numbers are sourced:**
- Every number below came from a command run that day.
- *(doc)* marks a number taken from a document and not re-derived.
- **SKIPPED** marks a check that could not run, with the reason.

**Two environment notes:**
- **The usual checkout is on a stale branch.** `~/fantasy-kai` sits on `feat/projections-availability`.
  Today's session-start hook therefore reported 2 FAIL and 4 drift against that old tree. On main the
  same script reports 0 drift (see Health).
- **The network dropped mid-session.** Local DNS, and then all network access, failed at about
  12:20 CST. Every remote check in this report was already complete by then.

## TL;DR

1. **Main is green.**
   - Backend: **527/527 tests pass** in 1:26.
   - Frontend: lint and `tsc` clean, **113/113** unit tests, and the build passes.
   - CI's last 5 runs on main are green, and session-check on main shows 0 drift.
   - Vercel serves `395cbe1`. **The API's commit cannot be read from any endpoint.** By the deploy
     record it runs `5a05dd6`, which is 28 backend files behind main.
2. **Frontend: all 9 routes render at 390 and 1440 with no page overflow.** The gaps:
   - **Main has no projections UI**: no code calls the Slice 5 API, and #108's fields are unused.
   - `/profiles` turns a failed load into "Nothing saved yet".
   - On a phone, the board's points sit behind a sideways scroll.
3. **Start here:**
   - Add a version signal to the API, then redeploy main (after #106) before the 12-08 job run.
   - Then rescope the frontend around projections and the mobile board.

## P0 / P1 / P2

**Severity scale:**
- **P0:** exploitable now against production, or a credential exposed.
- **P1:** a plausible attack path, or a production correctness or ops risk likely to bite this season.
- **P2:** hardening, hygiene, debt or doc drift.

`file:line` refers to main at `395cbe1` unless stated otherwise.

| ID | Sev | Area | Finding | Where | Failure scenario | Fix |
|---|---|---|---|---|---|---|
| OPS-1 | **P1** | Ops | **The production API's commit cannot be read from any endpoint.** `/actuator/info` is 401 to anonymous callers and returns `{}` to a member (measured locally): the jar carries no build-info or git data. By the deploy record it runs **`5a05dd6` (2026-11-17)** *(doc)*. `git diff --stat 5a05dd6 395cbe1 -- backend/`: 28 files, +3,457/−496. Slice 5 (5.0–5.7) and later dependency bumps are undeployed | `backend/pom.xml:218` (plugin without the build-info goal); `application.yml:35` | The 12-08 first job run is switched on against a backend nobody can identify from outside, and a rollback cannot be checked against what was running | Put build-info and the git commit in the jar (a member-only `/actuator/info` is fine) and record the SHA on every deploy. Redeploy main per `deploy/README.md` §7 after #106 |
| FE-1 | P2 | Frontend | **`/profiles` has no loading or error state.** With an injected 500 the presets card is empty and "Nothing saved yet" shows | `app/(app)/profiles/page.tsx:46–47`, `:87` | During an outage a member with saved rulesets is told they have none | Add `isPending` and `isError` branches |
| FE-2 | P2 | Frontend | **The phone board hides its numbers.** At 390 the table is 880 px inside a 372 px scroller. The first screen shows rank, name, position and team, but not Points or Per game | `components/rankings/BoardColumns.tsx:23` | The product's core number needs a sideways scroll on mobile | Rescope the mobile row (see Work order) |
| FE-3 | P2 | Accessibility | axe found:<br>• serious `scrollable-region-focusable` on the game log and career scrollers at 390;<br>• serious `color-contrast` **4.45:1** on the RB chip on the chosen scoring row (1440);<br>• `page-has-heading-one` on the team not-found state;<br>• a minor `empty-table-header`.<br>There is no skip link: 200 row links sit between the filters and the footer | `components/player/StatTable.tsx:129`; `components/ui/PositionChip.tsx:11`; `app/(app)/teams/[id]/page.tsx:105` | At 390 a keyboard user cannot scroll the game log | Give the scrollers `tabIndex=0` and a label; darken the chip text on lift; add an `h1`; add a skip link |
| FE-4 | P2 | Content | The public pages show a board **captured 2026-11-17, through Week 10**; Week 12 is complete. The landing lists **Sleeper import** under "Coming next", but it ships | `components/landing/heroData.ts:19`; `app/(site)/page.tsx:157` | Stale numbers and a false roadmap on the public face | Re-capture after Week 13 is final, and fix the copy |
| FE-5 | P2 | Dead weight | knip reports:<br>• unused `ComingMenu.tsx`, `SearchField.tsx`, `heroImage.ts`;<br>• unused `@tanstack/react-table` and `@tanstack/react-virtual`, which Dependabot still bumps (#105 was one);<br>• 11 unused exports | `frontend/package.json:14–15` | Dependabot churn on dead dependencies | Delete them |
| REPO-1 | P2 | Process | **`~/fantasy-kai` is on the stale `feat/projections-availability`.** Every session there loads its **87,551-byte** `CLAUDE.md`, while main's is 772 bytes. Its SessionStart hook reports false results: today 2 FAIL and 4 drift, against 0 drift on main | `~/fantasy-kai` checkout | Sessions start from wrong instructions and a false alarm | Owner: move the checkout to main after preserving the blank-line `RulesetJson.java` edit and the untracked files |
| REPO-2 | P2 | Repo hygiene | `backend/mvnw.cmd` shows as modified in **every fresh checkout**. Measured in today's new worktree and in `-s5` | `.gitattributes:4` (`*.cmd text eol=crlf`) | Noise in every status, and a risk of staging it | Renormalize once (an owner's PR) |
| REPO-3 | P2 | Repo | `docs/go-live-tracker` has 4 commits, 1 beyond #106, but no upstream and no PR | worktree `-s106` | It exists only on this laptop | Push it, or open a PR |
| REPO-4 | P2 | Tooling | A jar built by `verify` has mtime **1980-01-31** and no `.srcsha`. session-check's mtime fallback therefore reports `jar FAIL` after every verify | `scripts/lib/jar-state.sh` (fallback path) | A real jar FAIL is lost among the routine ones | Treat "no `.srcsha`" as unknown, or write `.srcsha` during verify |

## Repo state

`main` is `395cbe1`, re-verified with `git ls-remote` at 12:12 CST. The local `main` ref is stale
(`0943f20`); use `origin/main`.

| Branch | vs `origin/main` (behind/ahead) | PR | Recommendation |
|---|---|---|---|
| `feat/projections-slice6-contract` | 0 / 2 (local = remote `27b0832`) | **#108** open, mergeable, 5/5 checks green | **Keep.** Merge when Slice 6 resumes; it is paused today. Whichever of #106 and #108 merges second rebases session-check's `EXPECT_TESTS` *(doc)* |
| `docs/projections-slice-6-plan` | 0 / 4 (`35c1254`) | **#107** open, mergeable, green | **Merge.** Docs only; the plan was approved 2026-11-27 *(doc)* |
| `chore/projections-job-flag` | 0 / 3 (`e848a4f`) | **#106** open, mergeable, green | **Merge.** It gates the first job run on 12-08 *(doc)* |
| `chore/agents` | 35 / 0 (local = remote `6a8c5e9`) | #99 merged 11-21 | **Delete**, local and remote |
| `feat/projections-slice5-contract` | local `f190179` 13 / 0; remote `0b90299` 9 / 0 | #101 merged 11-24 | **Delete** both; every commit is in main |
| `feat/projections-slice5-contract-tests` | local `781dfaf` 32 / 0; remote `c1b4038` 29 / 0 | #100 merged 11-22 | **Delete** both, **after** deciding on `stash@{0}`, which was made on this branch |

**Open PRs:** #106, #107 and #108. Each is `MERGEABLE` with 5/5 checks green.

**Last 5 CI runs on main** (`gh run list --branch main --limit 5`), all `success`:

| Started | Workflow | Commit | Trigger |
|---|---|---|---|
| 11-30 17:59Z | CI | `395cbe1` | schedule |
| 11-27 04:31Z | CI | `395cbe1` | |
| 11-26 03:21Z | CI | `4270c5f` | |
| 11-26 03:03Z | CI | `97c34bb` | |
| 11-26 02:53Z | Dependabot Updates | `d0c06fd` | |

**Uncommitted work**

`~/fantasy-kai` (on `feat/projections-availability` at `7665721`):
- `M .claude/commands/review-pass.md` (+2)
- `M .claude/settings.json` (+12, the `TaskCompleted` hook)
- `M backend/src/main/java/com/fantasykai/scoring/RulesetJson.java` (+2). It is **blank lines only**:
  `git diff -w --ignore-blank-lines` is empty. It is the owner's edit; do not discard it.
- `?? .claude/agents/`, `.claude/hooks/`, `.claude/local/`, `docs/CLAUDE-HANDOFF-2026-10-30.md`,
  `docs/research/`, `scripts/team.sh`

Other worktrees:
- `-s5`: `M backend/mvnw.cmd` (line-ending noise).
- `-diag` (this session): `M backend/mvnw.cmd` (line-ending noise) and `M docs/status-report.md`
  (this file).

**Stash:** `stash@{0}`, "WIP on feat/projections-slice5-contract-tests" at `183fbf7`. It touches 4
files (`ProjectionRow`, `ProjectionsService`, `ProjectionApiTests`, `ProjectionOrderingTests`),
+173/−18. It was not touched.

**Worktrees (9)**

| Path | Branch | vs main | PR |
|---|---|---|---|
| `~/fantasy-kai` | `feat/projections-availability` | stale | — |
| `-ci` | `chore/ci-all-bases` | 71 / 1 | #86 merged |
| `-dense` | `codex/dense-rankings-2026-11-02` | 88 / 5 | #80 merged (squash) |
| `-dense-rebased` | `codex/dense-rankings-rebased` | 71 / 8 | no PR |
| `-ingest-v2` | `fix/ingest-fetch-deadline-v2` | 71 / 1 | #87 merged |
| `-new-ruleset` | `feat/scoring-new-ruleset` | 68 / 1 | #92 merged |
| `-s106` | `docs/go-live-tracker` | 0 / 4 | **no upstream, no PR** |
| `-s5` | the #108 branch | 0 / 2 | #108 open |
| `-diag` | detached at `395cbe1` | 0 / 0 | this report |

session-check lists 6 local branches as merged and safe to delete:
- `chore/agents`
- `chore/hero-recapture-2026-11-16`
- `docs/projections-slice-5-plan`
- `feat/projections-backtest`
- `feat/projections-slice5-contract`
- `feat/projections-slice5-contract-tests`

## Health

| Gate | Command | Result |
|---|---|---|
| session-check on main | `COMPOSE_PROJECT_NAME=fantasy-kai ./scripts/session-check.sh` in `-diag` | **0 drift.** Claims: tests 528, endpoints 25, backend 141, frontend 97, migrations 11; all 11 Flyway checksums match. Its 2 FAILs are fresh-worktree artifacts (no `.env`; the jar mtime fallback, REPO-4). Warns: the local mirror is 2 d 14 h old (last ingest 11-27 21:55); the hero shows Week 10; `mvnw.cmd` is dirty |
| Session-start hook | runs on `~/fantasy-kai` | 2 FAIL and 4 drift, all **artifacts of the stale checkout** (9 migrations on disk against 11 applied; counts from an old tree). Not main's state |
| Backend | `./mvnw -B verify` (JDK 25.0.4.1, Docker) | **BUILD SUCCESS, total time 01:26 min.** 60 `TEST-*.xml` files sum to **527 tests: 0 failures, 0 errors, 0 skipped.** 528 `@Test` against 527 run: `CrosswalkCoverageMeasurement` does not match Surefire's name patterns *(doc, 11-10 report)*. Tomcat **10.1.59** is in the jar. ERROR lines in the log come from tests that exercise failure paths |
| Frontend install | `npm ci` | exit 0; 383 packages added |
| Lint | `npm run lint` | exit 0, no findings |
| Typecheck | `npx tsc --noEmit` (there is no script for it) | exit 0 |
| Unit tests | `npm test` | **113 tests, 37 suites, 113 pass, 0 fail**, 0.39 s |
| Build | `npm run build` | exit 0 in 9.6 s (Next 16.4.6, Turbopack). All 10 routes are `ƒ` (dynamic). **No "First Load JS" column**; Next 16 dropped it, which the CI log for run 45940400709 confirms. Measured instead, below |
| Production API | `curl https://api.fantasykai.com/actuator/{health,health/liveness,info}` | health **200 `{"status":"UP"}`**; liveness 200; info **401** to anonymous callers. Locally a member gets `{}`, so **no version endpoint exists**: the commit is **UNKNOWN by endpoint**. Deploy record: `5a05dd6`, 2026-11-17 *(doc)* (OPS-1) |
| Vercel frontend | `gh api …/deployments?environment=Production` | **`395cbe1`**, created 2026-11-27 04:31Z, status success: on main's commit. `curl -sI https://www.fantasykai.com/` returns 200 |

**First Load JS, measured.** Headless Chrome against `next start` on 127.0.0.1, with the cache disabled.
The figure is the sum of JS responses up to network idle, compressed with gzip as `next start` serves
it (Vercel serves brotli, so production bytes differ). 1 kB = 1,000 bytes. The 390 and 1440 figures
were identical.

| Route | JS files | Compressed | Decoded | HTML (compressed) |
|---|---|---|---|---|
| `/` | 10 | 170.2 kB | 590.8 kB | 15.0 kB |
| `/login` | 11 | 159.5 kB | 556.6 kB | 6.6 kB |
| `/register` | 11 | 159.5 kB | 556.6 kB | 6.6 kB |
| `/rankings` | 11 | 168.3 kB | 553.5 kB | 6.4 kB |
| `/players/[id]` (full page) | 12 | 177.4 kB | 581.7 kB | 6.3 kB |
| Overlay, extra over `/rankings` | +6 | +41.0 kB | +122.7 kB | — |
| `/teams` | 10 | 159.7 kB | 527.1 kB | 6.3 kB |
| `/teams/[id]` | 11 | 165.5 kB | 544.9 kB | 6.5 kB |
| `/profiles` | 11 | 163.2 kB | 537.5 kB | 6.4 kB |

Security review done 2026-11-30. No P0. Findings are tracked privately, outside this public repo.

## Frontend inventory

### How it was captured

- **Stack:** main's jar on 127.0.0.1:8080 against the local mirror (data through Week 12; last ingest
  11-27), and `next start` on 127.0.0.1:3000.
- **Accounts:** throwaway account A was registered through `/register` in the browser; B was created
  through the API. **Both were deleted afterwards** and the database is back to 11 users.
- **Browser:** headless Chrome via puppeteer 24.43.1, reduced motion, cache off.
- **What every load recorded:**
  - every API call;
  - console errors;
  - horizontal overflow (`scrollWidth − clientWidth`);
  - clipped text;
  - target sizes;
  - axe-core 4.10.3.
- **How the states were produced:** loading and error by holding the API calls 6 s or answering them
  with 500; empty by a search with no match, an account with no leagues, and an account with no
  rulesets.

| Route | Purpose | Data (API calls measured on load) | States | Mobile, 390 vs 1440 | Issues |
|---|---|---|---|---|---|
| `/` | Public landing; the "rule mixer" board re-scored under each preset; sign-up | **Captured**: `heroData.ts`, Half PPR 2026 through Week 10. 0 API calls | n/a (static capture) | No overflow; 5,427 px tall against 4,124. axe clean | Stale capture; the "Coming next" copy is wrong (FE-4) |
| `/login` | Sign in, beside a captured board slice | 0 on load; `POST /auth/login` on submit | Busy button; `role=alert` errors for 401, 429 and network failure | No overflow. axe clean | Footer links are 16–17 px tall (inline, so likely exempt); stale slice |
| `/register` | Join, beside a captured board slice | `POST /auth/register` → 201, then `GET /scoring-profiles` and `GET /rankings/board` (measured), landing on `/rankings` | Busy; alerts; "email taken" handling | No overflow. axe clean | — |
| `/rankings` | The member board: ruleset, view, season and window selects; position chips; search; filters; tiers; 200 rows, then "Show next 200" | `POST /auth/refresh`, `GET /scoring-profiles`, `GET /rankings/board?profileId=2&season=2026&scope=season&page=0&size=200`. **Live**: 581 players, "Data through Week 12" | Loading skeleton (`role=status`) ✓; error alert with Try again ✓; empty search ✓; "No {season} games scored" (code) | No page overflow. **At 390 the table is an 880 px scroller in 372 px**: # and Player are sticky; Points, Per game, Recent, Form and Last 4 are off-screen. axe clean at both widths | FE-2; 200 row links and no skip link (FE-3) |
| `/players/[id]`, overlay | Opens from a board row: native `<dialog>` with `showModal()`, prev and next, Escape to close | Adds `GET /players/{id}`, `/gamelog?profileId&season`, `/career?profileId`. +41 kB of JS. **Live** | Loading ✓; error alert with Try again ✓ | 1440: a 1360×876 modal scrolling 1,969 px inside. 390: a full-screen sheet scrolling 2,992 px | axe serious: game-log scroller not focusable at 390 (FE-3). **Keyboard ✓**: Enter opens it, focus stays inside over 25 Tabs, Escape closes it and returns focus to the row |
| `/players/[id]`, full page | Identity card and headshot; tiles; "Scored as" comparing all 4 presets; Game log, Performance, Career and Scoring tabs | refresh, `scoring-profiles`, `/players/{id}`, **`/career` ×4** (profiles 1–4), `/gamelog`, `/rankings/board` (for the overall rank): 9 calls plus 8 CORS preflights. **Live** | Loading (2 status regions) ✓; error ✓ | No page overflow; the game-log and career tables scroll sideways (671/356 and 674/356 px). 2,891 px tall against 3,399 | axe `color-contrast` 4.45:1 on the RB chip (FE-3); a minor empty `<th>` |
| `/teams` | My Teams: imported leagues, plus "Connect Sleeper" (username and season → discover → import) | refresh, `GET /leagues`. `POST /leagues/sleeper/discover` and `POST /leagues` on action. **Live**, 0 leagues | Loading skeleton ✓ (`teams/page.tsx:78`); error alert ✓; empty "No leagues yet…" ✓ | Fine at both widths. axe clean | The copy promises "ESPN and Yahoo are next" (S4 not started *(doc)*) |
| `/teams/[id]` | League detail: standings, rosters, team needs, my team, sync (506 lines) | refresh, `scoring-profiles`, `GET /leagues/{id}` (404 for an unknown id). `/needs`, `PUT /my-team` and `POST /sync` on action (code) | Loading skeleton ✓ but **no `role=status`**; error ✓; not-found "No such league" ✓ | Fine | Not-found has no `h1`. **The populated view was not exercised**: no Sleeper import, by decision today |
| `/profiles` | Scoring: presets with "Rank with it", your rulesets, "Build a ruleset" | refresh, `GET /scoring-profiles`; POST and DELETE on action | **No loading and no error state**; empty ✓ only for "Yours" | Fine at both widths | FE-1; **no edit**: `PUT` exists but nothing calls it |

**Keyboard**
- `/rankings`: 40 Tab stops, all with a visible 2 px focus ring. The order is logical: brand, sign out,
  nav, 4 selects, positions, search, Filters, the focusable table region, then row links.
- Player page: 27 stops, all with a ring, then the browser chrome.
- Overlay: verified above.

**Contrast of the colour-graded cells**
- 184 heat-band cells on the player page, computed from computed styles with alpha compositing.
- **0 below AA.** Minimum ratios:
  - red figure: 5.21;
  - red tile: 6.93;
  - green: 7.09;
  - orange: 7.47;
  - yellow: 10.68.
- **The board's per-game quality band also passes.** My DOM selector missed it (the classes are
  `q-good`, not `heat-*`), so these ratios are computed from `globals.css` tokens instead:
  - good (`text-q-good` on `bg-q-good/10` over `surface`): 8.37;
  - mid (`ink` on `well`): 15.47;
  - **poor (`faint` on `well`): 4.99, the lowest**;
  - unavailable (`mute` on `well`): 7.08.

  axe's live `color-contrast` rule on `/rankings` found 0 failures at both widths.
- axe's one failure is the position chip, not a graded cell.

**Dead weight, from knip 5.88.1**
- Unused files:
  - `ComingMenu.tsx`
  - `SearchField.tsx`
  - `heroImage.ts`
  - `scripts/capture-landing.mjs` and `scripts/heat-bands.mjs`, which are false positives: both are run
    by hand.
- Unused dependencies: `@tanstack/react-table` and `@tanstack/react-virtual`.
- 11 unused exports and 14 unused exported types. Examples: `hasAccessToken`, `readBoardSequence`,
  `HERO_TOTAL`, `PositionBadge`.

**Flags stuck on or off**
- `HEADSHOTS_ENABLED = true` (constant).
- `COMING` (`nav.ts:25`; `Sidebar.tsx:22–23`): Start/Sit, Waivers, Draft and Players are permanently
  disabled nav items.
- The backend's `projections.job-enabled: false`, waiting on #106 and 12-08.
- There are no `NEXT_PUBLIC_*` feature flags; the only one read is `NEXT_PUBLIC_API_URL`.
- **Half-built UI:**
  - the four "Coming" items;
  - Trades is absent (parked);
  - **projections have no UI on main**. The old projections view on `feat/projections-availability`
    is built on the pre-redesign frontend; per the 11-10 report, do not merge it.

## Gaps

### Backend data with no UI

Measured by grepping `frontend/src` for every API path and DTO field.

| What | Defined at | Frontend callers |
|---|---|---|
| `GET /api/v1/projections`, the Slice 5 board. It carries: `state`, `season`, `week`; `source{id, label, summary, typicalError}`; `dataThrough`, `generatedAt`, `availabilityAsOf`; `excluded{unavailable, noHistory, bye}`; and rows with `points`, `parts`, `bonuses`, `availability`, `history`, `gamesUsed`, `kickoff`, `locked`, `opponent`, `home` | `ProjectionController.java:33`, `ProjectionBoard.java:35`, `ProjectionRow.java:29` | **0** |
| `GET /api/v1/players/{id}/projection`: one line, plus the same line under every preset (`presets[]`) | `ProjectionController.java:45`, `PlayerProjectionResponse.java:17` | **0** |
| The error figure. Main has **one headline** (`typicalError{metric, value, population, measured[]}`, about 5.5 PPR MAE *(doc)*). #108 turns it into **`figures[]` with a `kind`** and adds the 5.9 figure that counts players who then sat as zeros *(doc)* | `ProjectionSource.java:78` (main); `27b0832` `ProjectionSource.java:78` | **0** |
| **#108 (Slice 6.0, unmerged):** `rank`, `positionRank`, `usage{passAtt, rushAtt, targets}`, `rowsWeek`, `excluded.notProjected` | `27b0832` `ProjectionRow.java:42`, `ProjectionBoard.java:40`, `:68` | **0**. Slice 6.1–6.3 is paused |
| `GET /api/v1/players/{id}/performance` | `BoardController.java:97` | **0** |
| `GET /api/v1/players` (search and list) | `PlayerController.java:36` | **0**; search is client-side by decision D6 *(doc)* |
| `PUT /api/v1/scoring-profiles/{id}` (edit a ruleset) | `ScoringProfileController.java:84` | **0**; `profiles/page.tsx` uses only POST (`:29`) and DELETE (`:42`) |
| The breakdown of a ranked number | `RankingRow.java:12` (`double points`, no parts) | — The board cannot say "why is he here". `parts` exist only in projections, and nothing renders them |

**Projection rows: 0 locally.** The job is off, so even a finished UI shows its "not projected" state
until the first run, planned for 12-08 *(doc)*.

### UI with no real data behind it

- **The board on the landing, login and register pages is a capture** (`heroData.ts:19`, 2026-11-17,
  through Week 10).
- **The sidebar's "Coming" entries** (Start/Sit, Waivers, Draft, Players) have no backend.
- **The landing's "Coming next" copy** (`page.tsx:157`) includes Sleeper import (it ships) and trades
  (parked).
- **My Teams' "ESPN and Yahoo are next"**: S4 is planned and not started *(doc)*.
- **Dead components:** `ComingMenu`, `SearchField`, `heroImage`.

## Recommended work order

**Before the 12-08 first job run (small, safe):**
1. **Add a version signal** (build-info and git) and record the SHA on every deploy. Merge #107 and
   #106, then redeploy main (`deploy/README.md` §7), then the go-live steps R2, R3 and R8 *(doc)*.
   (OPS-1)

**The frontend rescope:**

2. **Projections** (Slice 6.1–6.3). Merge #108 when Slice 6 resumes. Today nothing renders any of these
   fields: the panel, the "This week" board, the error figures, `rank`, `positionRank`, `usage`,
   `notProjected`.
3. **Mobile board:** points and per game must be visible on the first screen at 390. (FE-2)
4. **`/profiles`:** add loading and error states, and **ruleset edit** (`PUT` already exists). (FE-1)
5. **Accessibility batch:** focusable scrollers, chip contrast on lift, an `h1` on not-found, a skip
   link. (FE-3)
6. **Public content:** re-capture the hero after Week 13 is final, and fix the "Coming next" copy.
   (FE-4)
7. **Delete dead weight:** `ComingMenu`, `SearchField`, `heroImage`, and the two TanStack dependencies.
   (FE-5)

**Hygiene (any time; mostly owner calls):**

8. Renormalize `mvnw.cmd` (REPO-2); move `~/fantasy-kai` to main (REPO-1); push
   `docs/go-live-tracker` (REPO-3); decide `stash@{0}`; then delete the 6 merged branches.

## Appendix

### Not run, or SKIPPED

| Check | Why |
|---|---|
| `/teams/[id]` populated | **Not run.** No Sleeper import, by owner decision today. Described from the code |
| Member-level production probes (`acceptance.sh`, a prod account) | **Not run**, by owner rule. Production saw only read-only checks |
| Ingest, the heat-band generator, k6 | Not run; out of scope |
| Fixing doc drift | Not done (read-only session); listed instead (REPO-1, REPO-4) |

### Screenshots (`/tmp/fk-diag/`)

There are 37 files, plus 5 first-screen shots in `fold/`.

- **Routes at both widths:** `<route>-1440.png` and `<route>-390.png` for `landing`, `login`,
  `register`, `rankings`, `player-overlay`, `player-page`, `teams`, `team-detail`, `profiles`.
- **States:**
  - `<route>-loading-1440.png` for rankings, player-page, player-overlay, teams, team-detail, profiles;
  - `<route>-error-{1440,390}.png` for rankings, player-page, teams, team-detail, profiles, plus
    `player-overlay-error-1440.png`;
  - `rankings-empty-{1440,390}.png`.
- **First screens** (`fold/`): `rankings-390-fold.png`, `rankings-390-fold-scrolled.png`,
  `player-page-390-fold.png`, `teams-390-fold.png`, `profiles-390-fold.png`.

### Left behind on purpose

- **This worktree**, `~/fantasy-kai-diag`, detached at `395cbe1`. It holds this report plus `target/`,
  `node_modules/` and `.next/`. Remove it with `git worktree remove --force ~/fantasy-kai-diag` once the
  report is moved.
- **Two Docker images:** `ghcr.io/gitleaks/gitleaks:latest` and `aquasec/trivy:latest`.
- **The screenshots** in `/tmp/fk-diag/`.
- **Session state reset:**
  - the local servers are stopped;
  - the throwaway accounts (and their 3 rulesets and 53 tokens) are deleted;
  - `~/fantasy-kai`'s working tree is untouched.
