# Deploying fantasy-kai — Phase 5d

The runbook. Why this host and not the one the docs used to name is in
[`../docs/north-star.md`](../docs/north-star.md) §5d; this file is the steps.

**The shape:** one Oracle Cloud Always Free VM runs Postgres, Redis, the backend
image and Caddy from [`compose.prod.yml`](compose.prod.yml). Vercel serves the
Next.js frontend. One domain joins them — `example.com` on Vercel,
`api.example.com` on the VM.

**That single domain is a design constraint, not packaging.** The refresh token
is a `SameSite=Strict` cookie, and Strict is decided by *registrable domain*, not
by origin. A `*.vercel.app` frontend calling a `*.fly.dev` API is cross-site, so
the browser never sends the cookie to `POST /api/v1/auth/refresh` and every page
reload silently logs the user out. `localhost:3000` → `localhost:8080` hides this
completely, because ports do not affect same-site. Sharing one registrable domain
is what lets `SameSite=Strict` stay as handoff §8 specified it, rather than being
weakened to `None` to accommodate the hosting.

---

## 1. Before anything: the accounts

1. **A domain.** Any registrar, ~$12/yr. The one cost in this plan.
2. **Oracle Cloud.** A card is required for identity verification; Always Free
   resources are never charged. **Choose the home region carefully — it cannot be
   changed later**, and Ampere A1 capacity is frequently exhausted in popular ones.
3. **Vercel**, Hobby tier. GitHub sign-in is enough.

## 2. The VM

Shape `VM.Standard.A1.Flex`, 2 OCPU / 12 GB, Ubuntu LTS. (Oracle's Always Free page states 1,500 OCPU-hours and 9,000 GB-hours a month for
`VM.Standard.A1.Flex`, which is 2 OCPU / 12 GB run continuously. Secondary reports
say this was halved from 4 OCPU / 24 GB in mid-2026; the halving date is not from
Oracle's own page and is not worth relying on — the current allowance is.)

**Open 80 and 443 in two places, not one.** The OCI security list on the subnet
*and* the instance's own firewall — Oracle's Ubuntu images ship a default-deny
INPUT chain, so traffic the security list permits is still dropped by the host
with no log and no error. This is the classic first-hour trap:

```bash
pos=$(sudo iptables -L INPUT --line-numbers -n | awk '/REJECT/{print $1; exit}')
sudo iptables -I INPUT "$pos" -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT "$pos" -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo netfilter-persistent save
sudo iptables -L INPUT -n --line-numbers   # 80 and 443 must sit ABOVE the REJECT
```

**Insert at the REJECT's position, never at a hardcoded number.** This file used to
say `-I INPUT 6`, copied from guides written against an image whose chain had six
rules. Ubuntu 24.04 on A1 (2026-09-22) ships **five**, with the REJECT at 5 — so
`-I INPUT 6` lands *after* it, the rules are present in the listing, and no packet
ever reaches them. A firewall rule that is listed is not a rule that is reached.

Then Docker:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu   # log out and back in
```

**If Ampere A1 is out of capacity** — which is common — the fallback is two
`VM.Standard.E2.1.Micro` x86 instances (1 GB each, also Always Free): one for the
JVM and Caddy, one for Postgres and Redis, over the VCN's private network. Both
on a single 1 GB box does not fit: `-XX:MaxRAMPercentage=70` gives the JVM ~700 MB
and leaves nothing for Postgres.

## 3. Configure and start

```bash
git clone https://github.com/balprab24/fantasy-kai.git && cd fantasy-kai
cp deploy/.env.example deploy/.env
$EDITOR deploy/.env        # every variable is required; see the file
docker compose --env-file deploy/.env -f deploy/compose.prod.yml up -d --wait postgres redis
```

**Only Postgres and Redis here — the backend waits until §4.** This file used to
start the whole stack in §3, and that order cannot work: the backend boots, Flyway
creates V1–V5 in the empty database, and §4's `db-restore.sh` then refuses the
target as non-empty. Found by running it on 2026-09-22.

Point an `A` record for `api.<domain>` at the VM's public IP **before** Caddy first
starts — it requests a certificate on first contact, and repeated failures are how
you meet Let's Encrypt's rate limit. **Before starting Caddy, prove 80 and 443 reach
the VM by IP, not by name:** `nc -vz <vm-ip> 80` must say *refused* (packets arrive,
nothing listening yet), not *timed out* (the OCI security list is dropping them).
Testing by name while DNS is changing can hit a cached parking page and report open
ports that are not — which is exactly what happened on 2026-09-22.

## 4. Move the data

Through an ssh tunnel. `compose.prod.yml` binds Postgres to `127.0.0.1` on the VM
so this is the only way in:

```bash
ssh -N -L 15432:localhost:5432 ubuntu@<vm-ip> &
./scripts/db-restore.sh 'postgresql://fantasykai:PASSWORD@localhost:15432/fantasykai'
```

It refuses a non-empty target and compares row counts before and after. The dump
was **17 MB** on 2026-09-22, against **37 MB** quoted for the local database on
09-14 — what that 37 MB measured was never written down, so re-measure rather than
quoting either. Then start the rest:

```bash
docker compose --env-file deploy/.env -f deploy/compose.prod.yml up -d --build --wait
```

The backend log should say *"Schema is up to date. No migration necessary."*: the
dump carries `flyway_schema_history`, so Flyway finds V5 applied and does nothing.

**A full dump also carries `users`, `refresh_tokens` and user-owned
`scoring_profiles`** — on 2026-09-22 that was three dev test accounts
(`*@example.com`) — the addresses the test suite registers with a password constant that is
public in the repo — able to log into production until deleted. Delete
them before the site is public; `db-restore.sh` should exclude those rows and does
not yet.

## 5. The frontend

Vercel → import the repo, root directory `frontend`,
`NEXT_PUBLIC_API_URL=https://api.<domain>`. Attach the apex and `www`. Then set
`ALLOWED_ORIGINS` in `deploy/.env` to those two origins and
`docker compose ... up -d backend`.

**Known limitation, and a consequence of the same-site fix:** Vercel preview
deploys are served from `*.vercel.app`, which is cross-site from `api.<domain>`.
**Nothing data-driven works on previews** — not sign-in, and not reads either. This file used to
say "reads do"; measured 2026-09-23, the API answers `Origin: https://fantasykai.vercel.app` with
**403**, because `ALLOWED_ORIGINS` lists only the real domain. The cookie problem is real too, but
CORS stops the request first. Production only.

---

## 6. Acceptance — prove each constraint by trying to violate it

`QuerySafetyTests` proves the SQL-injection defence by attempting the attack and
then checking the table survived. Same treatment here. Each of these is a command
with an expected result, and **`./deploy/acceptance.sh` runs 1, 2, 4a, 4c, 5, 6, 7, 9 and 10** in one
go from the laptop — 3 needs a browser and an account, 4b a second real client, 8 the VM.

| # | Check | Expected |
|---|---|---|
| 1 | `curl https://api.D/actuator/health/liveness` | `200 {"status":"UP"}` |
| 2 | `curl https://api.D/actuator/health` anonymously | status only — **no component details** |
| 3 | Register, log in, hard-reload in a **real browser** | session survives — the `SameSite` fix, proven not reasoned |
| 4a | Six `/api/v1/auth/login` **through Caddy** with a varying forged `X-Forwarded-For` | the 6th is `429` — this tests **Caddy**, not the app |
| 4b | With that bucket at `429`, one request from a **genuinely different client** (phone off wifi) | `401`, not `429` |
| 4c | With that bucket at `429`, three more logins: `Forwarded: for=203.0.113.77`; `X-Forwarded-Prefix: /x`; and the path `/api/v1/%61uth/login` | all three `429`. A `401` on any of them means the bypass is live — every backend and Caddyfile before the 2026-09-24 fix returns it |
| 5 | `curl -H 'Origin: https://evil.example'` | no `access-control-allow-origin`; the real origin gets one |
| 6 | `curl -sI http://api.D/...` and a `https` response | `308` to https, and `strict-transport-security` present |
| 7 | `nc -z <vm-ip> 5432` / `6379` | **refused** — neither is on the internet |
| 8 | Ingest once on the VM (command below), then wait for 06:00 ET | an `ingest_runs` row appears **that nobody triggered** |
| 9 | `/api/v1/rankings` vs local, same profile and season | identical top 10 — as a member on both sides since 2026-09-29 (`PROD_TOKEN`, `LOCAL_TOKEN`) |
| 10 | `/api/v1/rankings` and `/api/v1/scoring-profiles` with **no token** | `401` + `problem+json` on both — the reads need an account (north-star §2). A `200` means the gate is the website's alone again |

**Check 4 said something false until 2026-09-21, and the correction is the point.**

It used to read: six logins with a varying forged `X-Forwarded-For`, the 6th still
`429`, "run locally on 2026-09-14 and passed". A test written against the
application — `AuthRateLimitTests.aForgedForwardedForBuysAFreshBucket_whichIsWhyCaddyMustReplaceIt`
— returns **401, not 429**. Six forged addresses, six fresh buckets. The claim had
survived because nothing ever executed it.

**So the application does not defend this; Caddy does.** `AuthRateLimitFilter` keys
its bucket on `X-Forwarded-For`, falling back to `getRemoteAddr()` — and
`server.request.header.forwarded.strategy: framework` means Spring has *already rewritten*
`getRemoteAddr()` from the forged header before the filter runs, so both paths trust
it. What makes the deployment safe is external, and **both halves are load-bearing**:

1. Caddy with `trusted_proxies` unset **discards** an incoming `X-Forwarded-For` and
   writes the real peer.
2. `compose.prod.yml` gives the backend `expose` and **no published port**, so nothing
   can reach it except through Caddy.

Publish that port, put a CDN or Cloudflare's orange cloud in front, or set
`trusted_proxies`, and the 5/min limit becomes decoration. Fly would have broken it
too — it *appends* to a client-supplied header rather than replacing it.

That is why 4a is now specified **through Caddy**: run against the live host it tests
the one control that actually exists. Run against the app directly it tests nothing,
which is how the old wording came to be believed.

**4c exists because 4a covered one header, and the proxy passed three other ways around the
limiter.** Found 2026-09-24, and reproduced against a local copy of this exact stack before
anything was changed:

- `Forwarded: for=<forged>` — RFC 7239's spelling of the client address. Spring reads it
  *before* `X-Forwarded-For`; Caddy rewrites only the `X-Forwarded-*` trio and passed this
  through. Seven varying forgeries, seven `401`s.
- `X-Forwarded-Prefix: /x` — rewrote the request URI to `/x/api/v1/auth/login`, which the
  limiter's `startsWith` check did not match and routing still sent to login. One constant
  header, limiter never consulted.
- `/api/v1/%61uth/login` — no header at all. The limiter compared the raw, still-encoded URI;
  routing decodes. **No proxy setting can fix this one**, which is why the fix is two layers:
  Caddy strips the four forwarded headers it does not write (`header_up -…`), and the
  application ignores them too (`ForwardedHeaderConfig`) and matches the path the way routing
  does (`AuthRateLimitFilter`). Each layer was proven alone: new Caddyfile over the old
  backend closed the two header bypasses but not the encoded path; the old Caddyfile over the
  new backend closed all three. `AuthRateLimitTests` pins the application half.

**4b is still why 4a alone is not enough,** and it now needs a genuinely different
client (a phone off wifi) rather than a second forged header. 4a passing is also
exactly what you would see if the limiter had collapsed into a **single global
bucket** — every user in the world sharing five attempts a minute, a worse bug than
the one 4a tests for. Every request in 4a comes from one machine, so it cannot tell
them apart. 4b can.

Do not add `trusted_proxies` to the Caddyfile, or change
`server.request.header.forwarded.strategy`, without re-running **both** — and without
re-reading `AuthRateLimitTests`, which will still be green while the deployment is
broken, because it pins the application's behaviour and the application is not the
control.

**Check 8's first half needs a command that works on the VM**, and the obvious one
does not. `scripts/ingest-once.sh` wants a **packaged jar and a JDK** — the VM has
neither, only Docker — and it sources `<repo>/.env`, while the production secrets
live in `deploy/.env`. Run the image instead:

```bash
docker compose --env-file deploy/.env -f deploy/compose.prod.yml \
  run --rm --no-deps --entrypoint sh backend \
  -c 'exec java $JAVA_OPTS -jar app.jar \
      --spring.main.web-application-type=none \
      --fantasykai.ingest.once=true'
```

**`--entrypoint sh` is load-bearing.** The image's `ENTRYPOINT` is
`["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]`, and without the override
compose *appends* the command to it — so it lands in `sh -c`'s `$0`/`$1`, which the
entrypoint string never reads. Both flags vanish silently, Tomcat starts, the
healthcheck goes green, and the "one-shot" runs forever as **a second backend with
its own `IngestScheduler`** — two ingests at 06:00. This file carried that command
until 2026-09-23; running it is how it was found. The fixed form exits 0,
prints no `Tomcat started`, and leaves no `backend-run` container.

**It uses up the day's one Sleeper player call** (since `V12`). The evening pull then leaves Sleeper
alone, and that day's `player_day` rows say what was true when you ran it. On a Sunday, run it after
the 11:45 AM ET pull, or the 1:00 games' inactives are missed. Run before about 8 AM ET, it also
leaves more than 36 hours until the next Sleeper pull, so health goes DOWN the next day until then.

`--no-deps` because Postgres and Redis are already up; `run --rm` so the one-shot
does not become a second long-lived backend. `web-application-type=none` is the
shape `OneShotContextTests` covers and the reason `SecurityConfig.filterChain`
carries `@ConditionalOnWebApplication`.

Check 8's second half spans a night by construction. A run that fires with nobody
watching is the entire point of this phase: `IngestScheduler` only fires inside a
live JVM, which is why the backend is `restart: unless-stopped` and why nothing here
is allowed to scale to zero. **Measured on 2026-09-21, before any of this deployed:
the laptop's pull had been dead four days and 2026 week 2 — 1,043 stat rows — was
simply absent from the database.** Third occurrence. That is the argument for this
phase, restated with a number.

## 7. Redeploy a running stack

The procedure every backend change after the first deploy follows, written from the one that
proved it: 2026-09-29, backend `6c2580b` → `366b0ad`, carrying `V6`. On the VM, from
`~/fantasy-kai`, with

```bash
C="docker compose --env-file deploy/.env -f deploy/compose.prod.yml"
```

**1. If the change carries a migration, prove the rollback before you need it.** Build the
*running* commit's image on the laptop and boot it against a database already at the new version:

```bash
git archive <running-sha> backend | tar -x -C "$TMP" && docker build --build-arg GIT_COMMIT=<running-sha> -t fantasykai-backend:<running-sha>-local "$TMP/backend"
docker run --rm -p 18080:8080 -e DB_URL=jdbc:postgresql://host.docker.internal:5433/fantasykai \
  -e DB_USERNAME=... -e DB_PASSWORD=... -e JWT_SECRET=... -e ALLOWED_ORIGINS=http://localhost:3000 \
  fantasykai-backend:<running-sha>-local
```

Flyway ignores migrations newer than the code it ships with, so an additive migration leaves the
old image bootable — measured, not assumed: on 2026-09-29 the `6c2580b` image logged *"Schema
"public" has a version (6) that is newer than the latest available migration (5)"* and served
rankings 3.1 s later. A migration that fails this test makes the backup in step 2 the only way
back, and deserves a second look before it ships.

**2. Back up, copy it off the box, and restore the copy.**

```bash
mkdir -p ~/backups && f=~/backups/pre-<change>-$(date -u +%Y%m%dT%H%M%SZ).dump
$C exec -T postgres pg_dump -U fantasykai -Fc fantasykai > "$f" && sha256sum "$f"
# then, from the laptop:
scp -i ~/.ssh/<your-key> ubuntu@<vm-ip>:backups/<file> ~/fantasykai-backups/
```

Restore the laptop's copy into a scratch database and compare every table's count with
production's; then drop the scratch database. A backup that has never been restored is a file, not
a backup. The dump carries users' emails and password hashes: it lives in `~/fantasykai-backups/`,
never in the repository.

**3. Tag the running image:** `docker tag fantasykai-backend:latest fantasykai-backend:<running-sha>`.

**`V16` (PR #136) goes before `V17` (PR #138), or in the same release.** #138 is built on #136, so nothing that has
`V17` lacks `V16`. Merge #136 first. Flyway refuses a migration numbered below one already applied: with `V17` alone in
production, a backend with a new `V16` does not start. Do not turn on `out-of-order`.

The upgrade from `V15` was run on December 25, 2026 on a copy of the local database, filled by one real pull at `V15`.
`V16` and `V17` applied, every table that was there came out identical, and one pull then ran the projections, the
injury calls, the signals, and the kickers and defenses. The `V15` build also started on the upgraded database, so
rolling back the image works.

**`V17` (kickers and defenses) makes aggregate health DOWN until its first morning pull**, because a source that has never run
counts as stale in season. That pull is also the backfill. Liveness stays up. To not wait for 6:00 AM Eastern, run the one-shot
pull once.

**`V18` (what `streamers-v3` knows about a defense) does the same with one more source, `nflverse.play_by_play`,** and goes after
`V17`. Its first pull reads three seasons of play-by-play, about 60 MB, and took 5.5 seconds. Upgraded on
December 25, 2026 on a copy that a real `V17` pull had filled: every existing table and column came out identical.

**Rolling back after `V18` works.** Tested on December 25, 2026 with the image production ran then, `700e7e1`, built from its commit,
on a scratch copy it had filled itself at `V13`. On the `V18` database it started, and 29 reads of
players, rankings, projections and rulesets came back byte for byte the same, as did a league's three on a second copy. It then saved and deleted a ruleset, ran a whole pull, restarted, and left everything the new build had stored alone. The new
build then started and pulled again. Flyway logs one warning, that the schema is newer than the image. That is expected.

- The older image has no `/streamers`, `/injuries` or `/games`, so a website that uses them has to go back too.
- If the last run of a source that only the new build has is `FAILED` when you roll back, the older image reads aggregate health
  as DOWN and can't run it again. Liveness stays up.

**4. Pull:** `git status --short` must print nothing, then `git pull --ff-only origin main`.

A pull can add a required variable to `compose.prod.yml`, and until `deploy/.env` has it every `$C`
command stops and names it, `exec` and `logs` included. `V13` adds `WEATHER_CONTACT`: put it in
`deploy/.env` before this pull.

**`V16` and the website have to change together.** With it, the points on `/week` take in the line and the weather,
and quarterbacks who aren't expected to start come off the board. The page still says it doesn't look at either
(`METHOD_IGNORES` in `frontend/src/lib/projections.ts`), its "Not ranked" line doesn't count those quarterbacks
(`excluded.backups`), and it has no label for one who keeps his place while only Sleeper has him Out (`outOnSleeper`).
PR #137 changes that, on `feat/kai-new-look`. So, in one sitting: this deploy, then merge #137, then #130, which deploys
the website. If #130 isn't ready, `main`'s `/week` needs its own version of #137 first.

**Before `V19` goes live, the website has to credit ffopportunity.** Every number on `/week` is then partly made from its
data. Its license asks for a credit where that is shown, and passes on to what is made from it. The footer
(`frontend/src/components/Attribution.tsx`) doesn't name it yet, on any branch. This goes in after nflverse's credit, both
links included:

> Expected points from [ffopportunity](https://github.com/ffverse/ffopportunity) by ffverse, used under
> [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Our projections are partly made from them, and that part
> carries the same license.

**`V19` adds two reasons, `ROLE` and `EPA`, and a new word in `skipped`, `GAMES_UNKNOWN`.** `main`'s website doesn't show
reasons, so nothing breaks there. The new one, in #137 and #139, names the first four only: before it goes live it needs
these too, or Rankings' columns won't add up to the points and a player's page has two rows with no name.

**With `V19`, health reads DOWN until the next 6:00 AM pull,** because two sources have never run
(`nflverse.player_role` and `ffopportunity.ep_weekly`). Nothing restarts, since liveness is separate. That pull reads every
season from 2020 for both, about 110 MB, and until it has, everybody's role and EPA are skipped with `GAMES_UNKNOWN`. The
points are then what the first four signals make them. Check afterwards that both have every season. On December 25, 2026,
2020 to 2025 came to 157,624 role rows and 33,613 expected ones. A season it couldn't read makes the run `FAILED` and is
named in `ingest_runs.error`. The others are stored, and the next pull tries it again:

```sql
SELECT g.season, 'role' AS kind, count(*) FROM player_game_role JOIN games g ON g.id = game_id GROUP BY 1
UNION ALL
SELECT g.season, 'expected', count(*) FROM player_game_expected_stats JOIN games g ON g.id = game_id GROUP BY 1
 ORDER BY 1, 2;
```

**Going back from `V19` to a build that has `V16` and not `V19`** needs one step more. That build doesn't know the two new names, and
`/projections` fails on the first row that has one. Start it, then delete this week's:

```bash
$C exec -T postgres psql -U fantasykai fantasykai <<'SQL'
BEGIN;
SET LOCAL fantasykai.signal_repair_reason = 'rolled back to <sha>, which does not know ROLE and EPA';
DELETE FROM player_week_signal WHERE season = <season> AND week = <week> AND signal IN ('ROLE', 'EPA');
COMMIT;
SQL
```

**5. Build and swap the backend:**

```bash
GIT_COMMIT=$(git rev-parse --short HEAD) $C build backend && $C up -d --wait backend
$C logs backend --since 5m | grep -E 'Migrating|Successfully applied|Started FantasyKai'
docker run --rm --entrypoint sh fantasykai-backend:latest -c "unzip -l app.jar | grep -E 'tomcat-embed-core|jackson-databind|netty-handler|postgresql|log4j-api'"
curl -s https://api.<domain>/api/v1/version    # "commit" must be the SHA you just pulled
```

`GIT_COMMIT` is how the image learns its commit: the build context is `backend/`, which has no
`.git`. Leave it off and the build still succeeds, but `/api/v1/version` reports `"commit": null`.

119 s to build and 18 s from swap to healthy on 2026-09-29, of which the new JVM took ~12 s from
container creation to *Started*. Caddy answers `502` while nothing listens — how long that window
lasts from outside has not been measured.
The version check must say **11.0.30** for Tomcat, **3.1.9** and **2.21.9** for Jackson (both are
there), **4.2.22.Final**, **42.7.15** and **2.26.1**, or newer — docs/development.md, "Spring Boot 4.2,
and when its free support ends".

**6. If the Caddyfile changed, recreate Caddy — never just reload it:**

```bash
$C up -d --force-recreate --no-deps caddy
$C exec -T caddy grep -c header_up /etc/caddy/Caddyfile    # must equal the count on disk
```

The Caddyfile is a **single-file bind mount, and a single-file bind mount pins an inode, not a
path.** `git pull` replaces the file — a new inode — and the running container keeps reading the
old one. Measured on 2026-09-29 after the pull: the host's Caddyfile was inode 552587 with four
`header_up` lines; the container's was 552551 with **none**. `caddy reload` would have reloaded
the old config, reported success, and left all three 4c bypasses open behind a green step.
Certificates survive a recreate because they live in the `caddy_data` volume.

**7. Ingest once** (the command in §6) if the change adds columns the ingest fills — then query
those columns. The exit code says the pull ran, not that it wrote what you added. A change that adds
an *ingest source* needs this too: in season, aggregate health is DOWN until the new source has run.

**8. Run the acceptance checks:** `VM=<vm-ip> ./deploy/acceptance.sh` from the laptop, with the local stack up
for check 9. It exits 1 on any failure and prints `?`, never PASS, for a check it could not run.

**Rolling back** the backend is the tag from step 3:

```bash
docker tag fantasykai-backend:<running-sha> fantasykai-backend:latest
$C up -d --no-build --wait backend
```

`up` does not rebuild an image that exists; `--no-build` makes that a guarantee rather than a
default, because the checkout is the new code and a build from it would undo the rollback. If the
Caddyfile moved too, `git checkout <running-sha> -- deploy/Caddyfile` and repeat step 6. The
rollback's *image* half is proven by step 1; these two commands have not yet been run on the VM.

## 8. Repairing a locked projection, injury call or week signal

A projection row **locks at its game's kickoff** and is from then on the record of what was
projected before the game: the live-accuracy report compares it with what happened. A trigger on
`player_week_projection` (`V7`, `guard_locked_projection`) refuses any `UPDATE` or `DELETE` of a
locked row, from any code path. Genuine corruption, such as a projection for a game that never
existed, has one deliberate escape: **one row, one transaction, a stated reason, the old row kept.**
On the VM, from `~/fantasy-kai`, with `$C` as in section 7:

```bash
$C exec -T postgres psql -U fantasykai fantasykai <<'SQL'
BEGIN;
SET LOCAL fantasykai.projection_repair_reason = '<why, one sentence, at least 10 characters>';
DELETE FROM player_week_projection
 WHERE season = <season> AND week = <week> AND provider = 'weighted-average-v1' AND player_id = <id>;
COMMIT;
SQL
$C exec -T postgres psql -U fantasykai fantasykai -c \
  "SELECT id, repaired_at, operation, reason, db_user, old_row FROM player_week_projection_repairs ORDER BY id DESC LIMIT 5;"
```

What is guaranteed, each checked on 2026-11-27 against the real trigger on a **local** database
inside a transaction that was rolled back (not on production):

- Without the setting, the `DELETE` (or `UPDATE`) is refused: *"projection for player ... was
  locked at ... and is never rewritten by the application; a repair needs
  fantasykai.projection_repair_reason"*.
- A reason shorter than 10 characters is refused by the repair log's check constraint
  (`ck_repairs_reason`), and the repair does not happen.
- With a reason it succeeds, and the row as it stood, `locked_at` included, is kept as JSONB in
  `player_week_projection_repairs`, with who ran it and when.
- The setting is `SET LOCAL`: it lasts one transaction. No application code sets it
  (`ProjectionSchemaTests` checks `src/main`).

Do not `TRUNCATE` (it does not fire row triggers; it is for an empty test database), do not repair
many rows under one vague reason, and do not set the reason for the session. A deleted locked row
does not come back: the job writes only for games that have not kicked off, and this one has.

**An injury call** (`player_week_call`, `V14`) locks and is repaired the same way, with its own setting
and its own log. A projection's reason does not unlock a call:

```bash
$C exec -T postgres psql -U fantasykai fantasykai <<'SQL'
BEGIN;
SET LOCAL fantasykai.call_repair_reason = '<why, one sentence, at least 10 characters>';
DELETE FROM player_week_call WHERE season = <season> AND week = <week> AND player_id = <id>;
COMMIT;
SQL
$C exec -T postgres psql -U fantasykai fantasykai -c \
  "SELECT id, repaired_at, operation, reason, db_user, old_row FROM player_week_call_repairs ORDER BY id DESC LIMIT 5;"
```

`InjuryCallSchemaTests` checks all of it on every build. It has not been needed on production.

**A week signal** (`player_week_signal`, `V16`) is the same again, with `fantasykai.signal_repair_reason` and
`player_week_signal_repairs`. A player has up to six rows a week, so name the one:

```bash
$C exec -T postgres psql -U fantasykai fantasykai <<'SQL'
BEGIN;
SET LOCAL fantasykai.signal_repair_reason = '<why, one sentence, at least 10 characters>';
DELETE FROM player_week_signal
 WHERE season = <season> AND week = <week> AND provider = 'weighted-average-v1' AND player_id = <id>
   AND signal = '<LINE, WEATHER, BACK, TEAMMATE, ROLE or EPA>';
COMMIT;
SQL
$C exec -T postgres psql -U fantasykai fantasykai -c \
  "SELECT id, repaired_at, operation, reason, db_user, old_row FROM player_week_signal_repairs ORDER BY id DESC LIMIT 5;"
```

`WeekSignalSchemaTests` checks it on every build.

**A kicker or defense projection** (`kicker_week_projection`, `defense_week_projection`, `V17`) works the same way. The setting
is `fantasykai.streamer_repair_reason`, and both tables share one log, `streamer_projection_repairs`, whose `table_name`
says which. A kicker's row is found by `player_id` and a defense's by `team_id`. `StreamerJobTests` checks it on every build.

## 9. Switching the projection job on (and off)

**Not yet done on production as of 2026-11-27: this is a procedure, not a record.** Rehearse it on
a restored copy first (step 3 below).

**What you are committing to.** With the flag on, the daily 06:00 ET pull, after the ingest, writes
next week's raw stat lines for every rostered skill player whose team has a game that has not
kicked off, and locks each row at its game's kickoff. Locked rows are never rewritten (section 8 is
the only repair). The **first stored row fixes the meaning of `weighted-average-v1` for good**: any
later change to its weighting, window, roster eligibility or availability semantics must be a new id
(`weighted-average-v2`), because a stored projection has to keep saying how it was made.

**Preconditions** (the plan's section 7, `docs/projections-slice-5-plan.md`; R-numbers are its rows):

1. **The backend is current `main`** (the member endpoints and this flag): section 7. (R1, R4)
2. **`player_game_appearances` covers 2020 to the current season.** The baseline reads history across
   seasons, and production held the current season only as of 2026-11-17. Run the backfill (R2).
   The players ingest must have run before it: a snap row whose pfr id has no `players` row is
   silently dropped. Accept it on **both** of these, for seasons 2020 to 2025 only (2026 changes
   daily):

   *The job's zero-stat count* (a player whose **current** position is QB/RB/WR/TE; without that
   filter the counts are 746 / 816 / 812 / 854 / 823 / 689, which is the confusion the plan's R2a was):

   ```sql
   SELECT g.season, count(*) FROM player_game_appearances a
     JOIN players p ON p.id = a.player_id JOIN games g ON g.id = a.game_id
    WHERE g.season_type = 'REG' AND g.season BETWEEN 2020 AND 2025
      AND p.position IN ('QB','RB','WR','TE')
      AND NOT EXISTS (SELECT 1 FROM player_game_stats s WHERE s.player_id = a.player_id AND s.game_id = a.game_id)
    GROUP BY 1 ORDER BY 1;     -- expect 731, 796, 806, 858, 820, 687 (research's own: 730, 796, 806, 851, 818, 687)
   ```

   *A checksum over natural keys*, because equal counts can hide offsetting differences, and surrogate
   ids differ between databases. `COLLATE "C"` makes it independent of the database's collation:

   ```sql
   SELECT g.season, count(*) AS rows,
          md5(string_agg(g.nflverse_game_id || '|' || (p.external_ids->>'pfr') || '|' || t.abbr || '|' || a.offense_snaps,
                         ',' ORDER BY g.nflverse_game_id COLLATE "C", (p.external_ids->>'pfr') COLLATE "C")) AS checksum
     FROM player_game_appearances a JOIN players p ON p.id = a.player_id
     JOIN games g ON g.id = a.game_id JOIN teams t ON t.id = a.team_id
    WHERE g.season <= 2025 GROUP BY 1 ORDER BY 1;
   -- expected, measured on the local mirror 2026-12-03 after refreshing its players table (rows include postseason games):
   -- 2020  6299  5131631cc34fb61d0848312c8b4e2b0d     2021  6748  6be15bb6c4ea0af81d6f6c69570d2e2e
   -- 2022  6701  beb92dedec31fc9e7b07c76c21877216     2023  6786  25a0d3629ee90630ede63225116c6941
   -- 2024  6774  4a118b4184bbc5c085144e55c4a97de9     2025  6678  f6315b17588363a6e2e819724c556f01
   ```

   **These values changed on 2026-12-03.** nflverse's players master now gives two players their pfr ids,
   Fred Brown (WR) and Rod Williams (TE). That resolves 17 snap rows the mirror's older players table had
   dropped: 1 in 2020, 13 in 2023 and 3 in 2024. The snap files did not change. Values measured before a
   players refresh are stale in exactly this way: refresh the players master before measuring, because the
   backfill reads it before the snap files (`docs/HANDOFF.md` section 4, "The mirror refresh").

   If production's checksum differs, find the rows before anything else (compare per game): the
   expected values are the snap files' content (their sha256 values are in the v2 backtest reports)
   resolved through the players master, so a difference is a real difference.
3. **Rehearse on a restored production copy with the flag on** (R3): `candidates` about the rostered
   skill players on teams with an open game, `written` no more than `candidates`, `locked` 0, a second
   run writes identical rows, twenty sampled lines equal the mirror's, and the board request is timed
   at production size.
4. **The week's rosters are published for every playing team** (`roster_week`), or there are fewer
   candidates than there should be.
5. **Time it** (R5): the first run must be Tuesday to Thursday morning, before the week's first
   kickoff. A game that kicked off before the first run gets no row, and its players have no
   projection that week.
6. **Your sign-off on the rehearsal's board** (R8): the top 20 under PPR.

**Turn on:**

```bash
# deploy/.env on the VM:  PROJECTIONS_JOB_ENABLED=true
$C up -d --wait backend        # recreates the container with the new environment
$C exec -T backend printenv PROJECTIONS_JOB_ENABLED     # must print true
```

**Verify after the first 06:00 ET pull** (or after the one-shot in section 6, which runs the whole
daily pull, the job included):

```sql
SELECT source, status, started_at, finished_at, rows_read, rows_upserted, error
  FROM ingest_runs WHERE source = 'fantasykai.projections' ORDER BY id DESC LIMIT 3;
SELECT season, week, count(*) AS rows, count(*) FILTER (WHERE locked_at IS NOT NULL) AS locked,
       min(generated_at) AS first_written, max(generated_at) AS last_written
  FROM player_week_projection GROUP BY season, week ORDER BY season DESC, week DESC LIMIT 3;
```

Expect a `SUCCESS` row each morning, rows for the target week, and `locked` at 0 until the week's
first kickoff, then growing as games start. The freshness check reads each source's latest run, so a
`FAILED` projection run turns the aggregate `/actuator/health` DOWN (liveness is separate, so
nothing restarts) and `scripts/session-check.sh` reports it as a FAIL.

**The same switch runs the injury calls** (since `V14`), after the 6:00 AM, 8:00 PM and Sunday 11:45 AM
pulls. Their row is `fantasykai.injury-calls`, and a `FAILED` one turns health DOWN the same way:

```sql
SELECT season, week, reason, count(*), count(*) FILTER (WHERE locked_at IS NOT NULL) AS locked
  FROM player_week_call GROUP BY 1, 2, 3 ORDER BY 1 DESC, 2 DESC, 3;
```

**And the week's signals** (since `V16`), at the end of every pull, the weather ones included. Their row is
`fantasykai.week-signals`, and a `FAILED` one turns health DOWN too. `skipped` says what was missing: a few
`NO_LINE` early in the week are normal. So is `ROOF_UNKNOWN` for both teams in every game at the five stadiums
with a moving roof (101 rows on December 25, 2026): nobody says open or closed until the game is played.
`INJURIES_UNKNOWN` on everyone means the injury calls haven't run. `GAMES_UNKNOWN` means a game he has played isn't in
`player_game_role` or `player_game_expected_stats`: normal in the morning for whoever played last night, until the 8:00 PM
pull. On everyone it means one of those two sources isn't being read.

```sql
SELECT season, week, signal, skipped, count(*), count(*) FILTER (WHERE locked_at IS NOT NULL) AS locked,
       max(generated_at) AS as_of
  FROM player_week_signal GROUP BY 1, 2, 3, 4 ORDER BY 1 DESC, 2 DESC, 3, 4;
```

**Turn off:** `PROJECTIONS_JOB_ENABLED=false` (or remove it) and `$C up -d --wait backend`. Open rows
stop regenerating, and the API reports `STALE` once every game of the stored week is at least 48
hours old. Locked rows stay, and nothing is deleted: turning it off does not undo, it stops.
