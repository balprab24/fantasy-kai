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
proved it: 2026-09-29, backend `6c2580b` → `366b0ad`, carrying `V6`. [The launch](#the-launch-v13-to-v19-then-the-new-site)
has its own order, checks and way back, at the end of this section. On the VM, from `~/fantasy-kai`, with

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

**4. Pull:** `git status --short` may print ` M backend/mvnw.cmd`, a line-ending quirk that every clone
shows and that doesn't stop a pull. It must print nothing else. Then `git pull --ff-only origin main`.

A pull can add a required variable to `compose.prod.yml`, and until `deploy/.env` has it every `$C`
command stops and names it, `exec` and `logs` included. `V13` did that with `WEATHER_CONTACT`. Put a
new one in `deploy/.env` before the pull.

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
container creation to *Started*. Caddy answers `502` while nothing listens: for 12.4 s, seen from
outside on 2026-12-24.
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
rollback's *image* half is proven by step 1. The two commands were rehearsed on 2026-12-26 with this
compose file, and have not yet been run on the VM.

### The launch: `V13` to `V19`, then the new site

This is the first launch of the new look. On December 26, 2026 production ran `700e7e1`, at `V13`, and nothing newer had been
deployed. So everything goes live together: the API with injuries, games, week signals, kickers and defenses, and Spring Boot 4.2.1,
then the site with its new landing page, sign-in, This week, Rankings, Player, Injuries, Games, and Kickers and defenses.

Three draft PRs hold it: #144 (the API), #130 (the site) and #145 (the site's second half, which merges into #130). #130's own
description has an older list of steps. Use this one.

**When:** Wednesday to Saturday, after the 8:00 PM Eastern pull, with part B's pull done before midnight. The 8:00 PM pull makes the
day's one Sleeper call, so part B's leaves Sleeper alone, and no other pull runs until morning. Earlier in the day, part B would take
that call and miss the evening's news. After midnight it would take the next day's, which on a Saturday night costs the inactives for
Sunday's 1:00 games. The landing page's capture in part C works from Wednesday. To see that tonight's call was made, on the VM (it
must say tonight, 20:00, `SUCCESS`):

```bash
$C exec -T postgres psql -U fantasykai -d fantasykai -Atc "SELECT started_at AT TIME ZONE 'America/New_York', status
  FROM ingest_runs WHERE source = 'sleeper.players' ORDER BY id DESC LIMIT 1"
```

**Do it all in one sitting.** Between parts B and C the live site is wrong about its own numbers. The points on `/week` count six
things, and the old page says it looks at none of them (`METHOD_IGNORES` in `frontend/src/lib/projections.ts`). Its "Not ranked" line
leaves out the quarterbacks who aren't expected to start. And part of every number then comes from ffopportunity, whose license asks
for a credit wherever it is shown. Only the new footer has it.

**From #144's merge until you're sure of the launch, merge nothing else into `main`.** Every merge is a new build of the live site, and
Vercel's free plan can only go back one. #146 and the Dependabot PRs can wait.

#### A. Merge the code

On the laptop, from a clean checkout:

1. `gh pr ready 145 && gh pr merge 145 --merge`. It merges into #130's branch, so nothing goes live.
2. `gh pr ready 144 && gh pr merge 144 --merge`. The API doesn't change until part B. The live site is built again, and two
   sentences on My Teams say Fantasy Kai doesn't count *some* of a league's kicking and defense settings. Until part B it counts none.
3. Bring `main` into #130's branch. One file conflicts, over the counts at the top of `scripts/session-check.sh`. `main`'s are
   right, except the number of frontend files:

   ```bash
   git fetch origin && git switch feat/kai-new-look && git pull --ff-only
   git merge origin/main
   sed -i.bak -e '/^<<<<<<< /,/^=======$/d' -e '/^>>>>>>> /d' \
     -e 's/^EXPECT_FRONTEND_FILES=[0-9]*/EXPECT_FRONTEND_FILES=142/' scripts/session-check.sh && rm scripts/session-check.sh.bak
   ./scripts/session-check.sh       # under CLAIMS, five times "ok"
   git add scripts/session-check.sh && git commit --no-edit && git push
   ```

4. Wait until every check on #130 is green. It is the first time CI runs the whole launch as one. If one is red, stop: only those two
   sentences have changed for members.

#### B. The API

Steps 1 to 8 above, on the VM. What is different this time:

- **Step 1** is done. The table at the end has the result.
- **Step 3:** the running commit is `700e7e1`, so `docker tag fantasykai-backend:latest fantasykai-backend:700e7e1`. Going back
  depends on this tag.
- **Step 4:** `deploy/.env` needs nothing new.
- **Before step 5,** save the old backend's log, because the swap deletes it. The injuries check in
  [`docs/development.md`](../docs/development.md#why-the-pull-is-daily) reads it:

  ```bash
  $C logs --no-color backend > ~/backups/backend-700e7e1-$(date -u +%Y%m%dT%H%M%SZ).log
  ```

- **Step 5** can build for longer than December 24's 30 seconds: `pom.xml` changed, so every library is downloaded again.
- **Step 6:** the Caddyfile hasn't changed, so skip it.
- **Step 7 comes straight after step 5.** Until that pull has run, health reads DOWN, because four sources never have:
  `nflverse.kicking_defense`, `nflverse.play_by_play`, `nflverse.player_role` and `ffopportunity.ep_weekly`. Nothing restarts, since
  liveness is separate. There are no kickers, defenses or injury odds until then. It is also the backfill, back to 2020.
- **Step 8** uses up your network's sign-ins. Wait a minute before part C, or its first command is refused.

Between steps 7 and 8, check what the pull wrote. None of these may be 0:

```bash
for t in player_week_call player_week_signal kicker_game_stats defense_game_stats kicker_week_projection defense_week_projection \
         team_game_plays team_game_fourth_downs defense_game_snaps player_game_role player_game_expected_stats; do
  echo "$t $($C exec -T postgres psql -U fantasykai -d fantasykai -Atc "SELECT count(*) FROM $t")"
done
```

Role and expected stats must have every season since 2020. On December 26, 2026, 2020 to 2025 came to 157,624 role rows and 33,613
expected ones. A season it couldn't read makes the run `FAILED` and is named in `ingest_runs.error`. The others are stored, and
running step 7 again tries it again:

```sql
SELECT g.season, 'role' AS kind, count(*) FROM player_game_role JOIN games g ON g.id = game_id GROUP BY 1
UNION ALL
SELECT g.season, 'expected', count(*) FROM player_game_expected_stats JOIN games g ON g.id = game_id GROUP BY 1
 ORDER BY 1, 2;
```

#### C. The site

On the laptop, on `feat/kai-new-look`:

1. **Take the landing page's map and the shared link's picture again.** The commands are in
   [`docs/development.md`](../docs/development.md) on that branch, under "Capture the landing page". They sign in to the new API with
   any account and read the week's games, so they also prove `/games` works.
2. Commit the three files and push, then wait until #130 is green again:

   ```bash
   git add frontend/src/components/landing/heroData.ts frontend/src/app/opengraph-image.jpg frontend/src/app/opengraph-image.alt.txt
   git commit -m "chore(web): the landing page's week, on launch day" && git push
   ```

3. `gh pr ready 130 && gh pr merge 130 --merge`. Vercel puts it live by itself. On December 24, 2026 that took 18 seconds.
4. **Look at it signed in, on a laptop and a phone.** This week, Rankings, a player, Injuries, Games, Kickers and defenses, and My
   Teams each show numbers and no error. The landing page says today's date, and the footer credits ffopportunity. Reload: you are
   still signed in. Players whose game had started before part B show only their usual points, because nothing is added after kickoff.

**The next morning,** check that health is still UP after the 6:00 AM pull. Then close #136 to #142 if GitHub hasn't, because their
commits are all in. #146 can go in. In the docs, "What works today" in the README and "not deployed" in the roadmap are then out of
date.

#### If it goes wrong

| When | Put back |
|---|---|
| Before #130 is merged | The API |
| After it, and only the pages are wrong | The site |
| After it, and the API is wrong | The site, **then** the API. The old API has no `/games`, `/injuries` or `/streamers`, so the new pages would only show errors |

**The site.** In Vercel, open the project and press **Instant Rollback** on the Production Deployment tile. On the free plan it offers
one build, the one before. Check that its commit is #144's merge, press **Continue**, then **Confirm Rollback**. It is live at once, and
nothing is built ([Vercel's page](https://vercel.com/docs/instant-rollback)).

- The old site works on the new API, but says the wrong things about its numbers (above). If the fix will take more than a day, put
  the API back too.
- **From then on, merging into `main` puts nothing live.** To launch again, merge the fix, press **Manage** on the same tile, pick the
  new build and press **Confirm**. After that, merges go live by themselves again.
- If something else was merged after #130, that button can't reach the old site. Undo the merge instead, through a PR:
  `git revert -m 1 <#130's merge commit>`. To launch again, revert that revert. Merging the branch a second time brings nothing back,
  because git already has its commits.

**The API.** On the VM, with the tag from step 3:

```bash
docker tag fantasykai-backend:700e7e1 fantasykai-backend:latest
$C up -d --no-build --wait backend
curl -s https://api.<domain>/api/v1/version    # 700e7e1 again
```

The database stays at `V19`. The old build logs one warning, that the schema is newer than it knows, and leaves the new tables alone.
Members stay signed in both ways. If the last run of a source that only the new build has is `FAILED`, the old build reads health as
DOWN and can't run it again. Liveness stays up. To go forward again, repeat step 5.

**The data,** only if a migration or a pull wrote something wrong. It takes everything back to step 2's backup: whoever signed up since
has to do it again, and whoever used the site since has to sign in again. Accounts deleted since come back, so do
[section 11's steps for that](#restoring-a-backup-brings-deleted-accounts-back) too. The broken copy is kept:

```bash
$C stop backend
$C exec -T postgres psql -U fantasykai -d postgres \
  -c 'ALTER DATABASE fantasykai RENAME TO fantasykai_broken' -c 'CREATE DATABASE fantasykai'
$C exec -T postgres pg_restore -U fantasykai -d fantasykai --exit-on-error < ~/backups/pre-<change>-<time>.dump    # step 2's file
```

Then put the API back as above.

#### What was tested on December 26, 2026

Parts A to C and the ways back were run in this order on a laptop, with these commands and this compose file: `700e7e1` on its own
database, a member with a league, a copy standing in for GitHub, and saved answers standing in for Sleeper and weather.gov. Vercel's
buttons and the server itself were not part of it.

| What | Result |
|---|---|
| `V13` to `V19`, after `700e7e1` | 0.12 seconds. All 24 tables came out identical, column by column |
| `V15` to `V19`, after `main` at `94557e4` | 0.09 seconds. All 26 tables came out identical, column by column |
| The swap in step 5, seen from outside | 6 seconds without an answer. A member who was signed in stayed signed in |
| The pull in step 7 | 43 seconds, 48 files, 263 MB. Every source worked, and health went from DOWN to UP |
| The old site on the new API | Every page loaded without an error |
| The API put back, then forward again | 5 to 6 seconds without an answer each time. The new build's tables didn't change |
| The backend's memory, at 1.5 GB and 2 CPUs. Every pull once a minute, 20 members reading, then 1,200 reads 200 at a time | At most 1,416 MB of 1,536. With Java's whole heap of 1,076 MB in use from the start, 1,430 MB. Every source worked and every read was answered |
| The same at 1 GB, the limit until then, with the whole heap in use | Killed for memory after 3 minutes, when the 200 reads came at once |
| All containers together, during the pull in step 7 with members reading | At most 3,068 MB: backend 1,287, the pull 1,258, Postgres 433, Caddy 79, Redis 11. The server has 11,927 MB |
| Back to `94557e4` before that pull | 56 reads came back byte for byte the same as on `V15` |
| Back to `94557e4`, and to `700e7e1`, after that pull | Each started, showed the new build's usual points, ran a whole pull, and left alone everything that only the new build stores |
| Forward again after each | It started, pulled, and health was UP |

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

## 10. Nightly backups

**Installed on December 31, 2026**, on the VM and on the Mac. The first copy was restored into a scratch
database, and every table had the same count as the real one. The steps below are how it was done.
`./scripts/backup-test.sh` tests the scripts on scratch databases and a stand-in server, never on the real one.

| Where | What runs | Keeps |
|---|---|---|
| The VM, 3:00 AM Eastern every night | `backup.sh`, by a systemd timer, into `~/backups/nightly/` | the last 14 |
| The Mac, once a day while it is awake | `scripts/backup-pull.sh`, by launchd, into `~/fantasykai-backups/` | the last 30 |

Both touch only files named `nightly-<UTC time>.dump`. The `pre-*` ones from section 7 are never
counted or removed, and section 7 still takes its own: a deploy needs one from that minute.

**A bad backup cannot replace a good one.** A dump gets its real name only after it has been read back
from end to end, and old ones are removed only after that. If a backup is less than half the size of an
older one, it is kept but nothing old is removed, and the run is marked failed.

### On the VM

**1. Get the scripts.** From `~/fantasy-kai`; `git status --short` must print nothing first. Pulling
does not change the running site, but the checkout is then newer than the site: at the next redeploy,
take `<running-sha>` from `/api/v1/version` and not from `git log`.

```bash
git status --short
git pull --ff-only origin main
```

**2. Make one backup by hand.** It must end with a line like `backup: nightly-….dump, <n> bytes, <n> tables`.

```bash
./deploy/backup.sh
ls -l ~/backups/nightly
```

**3. Install the timer, and run the job once the way the timer will:**

```bash
sudo install -m 644 deploy/fantasykai-backup.service deploy/fantasykai-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now fantasykai-backup.timer
sudo systemctl start fantasykai-backup.service
journalctl -u fantasykai-backup.service -n 5 --no-pager    # the same line as in step 2
systemctl list-timers fantasykai-backup.timer --no-pager   # NEXT: 08:00 UTC in winter, 07:00 in summer
```

### On the Mac

**4. Make a key that can only read backups.** The job runs with nobody there, so the key has no
passphrase. That is why it is not your own key, and why the server lets it do one thing.

```bash
ssh-keygen -t ed25519 -N '' -C fantasykai-backup -f ~/.ssh/fantasykai-backup
printf '\nrestrict,command="/home/ubuntu/fantasy-kai/deploy/backup-serve.sh" %s\n' "$(cat ~/.ssh/fantasykai-backup.pub)" \
  | ssh -i ~/.ssh/<your-key> ubuntu@<vm-ip> 'cat >> ~/.ssh/authorized_keys'
```

**5. Check the new key, and that your own still works.** Use the address you will give the job in step 6:
it calls only a server this Mac already knows by that address.

```bash
K="ssh -i ~/.ssh/fantasykai-backup -o IdentitiesOnly=yes ubuntu@<vm-ip>"
eval "$K latest"    # the newest backup's name, size and checksum
eval "$K id"        # must say: backup-serve: this key can only read backups
ssh -i ~/.ssh/<your-key> ubuntu@<vm-ip> id
```

**6. Install the job.** From an up-to-date checkout of `main`:

```bash
./scripts/install-backup-pull.sh ubuntu@<vm-ip> ~/.ssh/fantasykai-backup
sleep 20; cat ~/Library/Logs/fantasykai-backup-pull.log    # "copied nightly-….dump, … checksum matches"
./scripts/session-check.sh | grep backups                  # ok
```

It wakes every hour and does nothing while the newest copy is under 20 hours old, so a Mac that was
asleep or offline catches up within the hour. The installer copies the script out of the repository, so
run it again after `scripts/backup-pull.sh` changes.

**7. Restore the copy.** A backup that has never been restored is a file, not a backup. Do it now, and
again every month or so. The scratch database lives in memory, and is gone once it is stopped.

```bash
COUNTS="SELECT tablename, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1] AS rows FROM pg_tables WHERE schemaname = 'public' ORDER BY 1"
f="$(ls ~/fantasykai-backups/nightly-*.dump | tail -n 1)"
docker run -d --rm --name fk-restore --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=fantasykai -e POSTGRES_PASSWORD=scratch -e POSTGRES_DB=fantasykai postgres:16-alpine
sleep 10
docker exec -i fk-restore pg_restore -U fantasykai -d fantasykai --exit-on-error < "$f" && echo "$f restored"
diff <(docker exec fk-restore psql -U fantasykai -c "$COUNTS") \
     <(echo "$COUNTS" | ssh -i ~/.ssh/<your-key> ubuntu@<vm-ip> 'cd fantasy-kai && docker compose --env-file deploy/.env -f deploy/compose.prod.yml exec -T postgres psql -U fantasykai') \
  && echo "every table has the same count"
docker stop fk-restore
```

Tables the site wrote to since the backup differ by those rows: sign-ins (`refresh_tokens`) any time,
and more after a scheduled pull.

Restoring one onto the real server brings back every account deleted since it was made:
[section 11](#restoring-a-backup-brings-deleted-accounts-back) has what to do before and after.

### When something is wrong

`session-check.sh` warns when the newest copy on the Mac is more than 3 days old, or suddenly less than
half its old size. It is the only warning there is: nothing sends a message.

- The Mac: `~/Library/Logs/fantasykai-backup-pull.log`. An hour that fails leaves a line there, and the
  next hour tries again.
- The VM: `systemctl status fantasykai-backup.service` and `journalctl -u fantasykai-backup.service`. A
  failed night is tried twice more, 10 minutes apart. It refuses to start if it could leave less than
  1 GB of disk, because Postgres is on the same one.

**What this does not cover.** Up to a day of changes is lost if the VM is. `deploy/.env` is not in a
backup: keep its secrets in a password manager. The files are not encrypted, only closed to other users,
so a Mac without FileVault leaves them readable to whoever holds its disk.

**To turn it off:** `sudo systemctl disable --now fantasykai-backup.timer` on the VM, and
`launchctl bootout gui/$(id -u)/com.fantasykai.backup-pull` on the Mac, then delete
`~/Library/LaunchAgents/com.fantasykai.backup-pull.plist`. The backups stay.

## 11. Deleting an account

Members do it themselves, at `/delete-account`, with their password. Everything of theirs goes at once, and they are signed out
on every device. This is for somebody who can't sign in: `/privacy` tells them to email fantasykai21@gmail.com from the address
they signed up with.

**1. Make sure it is them.** Anybody can write any address in a "From" line. Reply to the address on the account, and wait for
an answer from it before you go on.

**2. Delete it.** On the VM, with `$C` from section 7. It must print `DELETE 1`. `DELETE 0` means no account has that address.

```bash
$C exec -T postgres psql -U fantasykai -d fantasykai -v who='<their address>' <<'SQL'
DELETE FROM users WHERE email = :'who';
SQL
```

Their leagues, rosters, scoring and sign-in times go with it, and any page they have open stops working.

**3. Tell them it's done,** and that the nightly copies of it are gone in about a month.

The `pre-*` copies from section 7 keep it until you delete them, and nothing does that for you.

### Restoring a backup brings deleted accounts back

Every account deleted since the backup was made is in it. **Before you restore**, while the database still answers, save who has an
account. These are numbers, not addresses:

```bash
$C exec -T postgres psql -U fantasykai -d fantasykai -tAc 'SELECT id FROM users ORDER BY id' > ~/members.txt; wc -l ~/members.txt
```

**After it**, this lists the ones that came back:

```bash
[ -s ~/members.txt ] && $C exec -T postgres psql -U fantasykai -d fantasykai -tAc 'SELECT id FROM users ORDER BY id' | grep -vxFf ~/members.txt
```

Delete them again, by number, then `rm ~/members.txt`:

```bash
$C exec -T postgres psql -U fantasykai -d fantasykai -c 'DELETE FROM users WHERE id IN (<the numbers>)'
```

If the database is already gone, `$C logs backend | grep 'deleted by its member'` has the numbers since the backend was last
recreated. If the VM is gone too, nobody knows who they were. That can only be the accounts deleted since the last nightly copy, and
they can delete theirs again: `/privacy` says so.

### Once, after the first deploy with this in it: clear the old addresses from the database's log

Until this version, signing up with an address that already had an account wrote that address in Postgres's log. Nothing new is
written, and the old lines stay until the container is recreated. Deploy the backend first, then count them:

```bash
$C logs postgres 2>&1 | grep -c 'Key (email)'
```

If that isn't 0, recreate the container. The log goes with it, and the data is in the `pgdata` volume. The site answers with errors
for a few seconds. Rehearsed on a scratch database on December 31, 2026, and not yet run on the VM.

```bash
$C up -d --force-recreate --no-deps --wait postgres && $C logs postgres 2>&1 | grep -c 'Key (email)'    # 0
curl -s https://api.<domain>/actuator/health    # "status":"UP"
```
