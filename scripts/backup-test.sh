#!/usr/bin/env bash
#
# Tries to break the database backups: deploy/backup.sh, deploy/backup-serve.sh, scripts/backup-pull.sh
# and session-check's row about them.
#
#   ./scripts/backup-test.sh                       scratch data on this repo's own migrations
#   ./scripts/backup-test.sh --from-dump <file>    the same, on a pg_dump -Fc of a real database
#
# Needs Docker, and macOS for the Mac's half. Everything happens in new folders from `mktemp -d`, with
# HOME pointed at one of them, and in throwaway containers: a scratch Postgres, and an Ubuntu 24.04
# standing in for the server, with a real sshd and a 4 MB disk to fill. It never opens
# ~/fantasykai-backups, another database or launchd, and it removes what it made. The first run builds
# the Ubuntu image.

set -uo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 1
source_dump=""
if [[ "${1:-}" == "--from-dump" ]]; then
    source_dump="${2:?--from-dump needs a file}"
fi

real_home="${HOME:?}"
tmp="$(mktemp -d)" || exit 1
[[ -n "$tmp" && -d "$tmp" && "$tmp" != "$real_home"* ]] || { echo "mktemp gave no usable folder: '$tmp'" >&2; exit 1; }
id="fk-backup-test-$$"
volume=""
cleanup() {
    docker rm -f -v "${id:?}-pg" "${id:?}-vm" >/dev/null 2>&1
    [[ -z "$volume" ]] || hdiutil detach -quiet -force "${volume:?}" >/dev/null 2>&1
    rm -rf "${tmp:?}"
}
trap cleanup EXIT
mkdir -p "${tmp:?}/home" "${tmp:?}/bin"

passed=0 failed=0
check() { # check <what> <command...>
    local what="$1"; shift
    if "$@" >/dev/null 2>&1; then passed=$((passed + 1)); echo "  ok    $what"
    else failed=$((failed + 1)); echo "  FAIL  $what"; [[ -z "${out:-}" ]] || echo "        last output: $(head -c 300 <<<"$out")"; fi
}
is() { [[ "$1" == "$2" ]]; }
says() { grep -qi -- "$1" <<<"$out"; }
group() { printf '\n%s\n' "$1"; }
out=""

# ── The scratch database and the stand-in server ───────────────────────────────

docker build -q -t fk-backup-test-vm - >/dev/null <<'DOCKER' || { echo "could not build the test image" >&2; exit 1; }
FROM ubuntu:24.04
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends openssh-server systemd procps tzdata >/dev/null && mkdir -p /run/sshd
COPY --from=docker:cli /usr/local/bin/docker /usr/local/bin/docker
DOCKER
docker run -d --name "$id-pg" --label "com.docker.compose.project=$id" --label com.docker.compose.service=postgres \
    --label com.docker.compose.oneoff=False -e POSTGRES_USER=fantasykai -e POSTGRES_PASSWORD=scratch -e POSTGRES_DB=fantasykai \
    --tmpfs /var/lib/postgresql/data postgres:16-alpine >/dev/null || exit 1
docker run -d --name "$id-vm" -p 127.0.0.1::22 -v /var/run/docker.sock:/var/run/docker.sock --tmpfs /small:size=4m \
    -v "$repo/deploy:/home/ubuntu/fantasy-kai/deploy:ro" -e "FK_BACKUP_PROJECT=$id" \
    fk-backup-test-vm /usr/sbin/sshd -D -e >/dev/null || exit 1
# The server's own temp folders: V is its home, S is on the small disk.
V="$(docker exec "$id-vm" mktemp -d)" && S="$(docker exec "$id-vm" mktemp -d -p /small)" && [[ -n "$V" && -n "$S" ]] || exit 1
vm() { docker exec -i -e "HOME=${V:?}" "$id-vm" bash -c "$1" </dev/null 2>&1; }
backup() { vm "$1 /home/ubuntu/fantasy-kai/deploy/backup.sh"; } # backup "<VAR=value ...>"
sql() { docker exec -i "$id-pg" psql -U fantasykai -v ON_ERROR_STOP=1 -qtA "${@:2}" -d "$1"; }
# Over TCP: the image answers on its socket while it is still setting itself up.
for _ in $(seq 200); do docker exec "$id-pg" pg_isready -q -h 127.0.0.1 -U fantasykai 2>/dev/null && break; sleep 0.3; done

if [[ -n "$source_dump" ]]; then
    docker exec -i "$id-pg" pg_restore -U fantasykai -d fantasykai --no-owner --exit-on-error <"$source_dump" || exit 1
else
    migrations="$repo/backend/src/main/resources/db/migration"
    for v in $(ls "$migrations" | sed 's/^V\([0-9]*\)__.*/\1/' | sort -n); do
        cat "$migrations/V${v}__"*.sql | sql fantasykai >/dev/null || { echo "V$v did not apply" >&2; exit 1; }
    done
    sql fantasykai -c "INSERT INTO users (email, password_hash) SELECT 'm' || n || '@example.test', md5(n::text) FROM generate_series(1, 500) n" >/dev/null || exit 1
fi
# Big enough that a dump takes a moment, so there is a halfway to stop it at.
sql fantasykai -c "CREATE TABLE zz_bulk AS SELECT n, md5(n::text) || md5((n * 7)::text) AS filler FROM generate_series(1, 600000) n" >/dev/null || exit 1

# Every table's row count, asked of the database itself, so a table added later is counted too.
counts() {
    sql "$1" -c "SELECT format('%I.%I', schemaname, tablename) || ' ' || (xpath('/row/c/text()',
        query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text
        FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1"
}
# Postgres writes a restored `IN (...)` check with its casts in other places, so casts and brackets are
# left out of the comparison. So is the random token each dump carries.
schema() { docker exec "$id-pg" pg_dump -U fantasykai --schema-only "$1" | grep -Ev '^\\(un)?restrict' | sed -E 's/::(character varying|text)(\[\])?//g; s/[()]//g'; }
# What a folder on the server holds, by name and content.
state() { vm "cd ${1:?} && find . -type f ! -name .lock -exec sha256sum {} + | sort -k2"; }
names() { vm "ls ${1:?} | grep -E '^nightly-[0-9]{8}T[0-9]{6}Z\.dump\$'"; }
count() { names "$1" | wc -l | tr -d ' '; }

# ── The server's half ──────────────────────────────────────────────────────────

group "A backup, restored"
D="$V/backups/nightly" # where the script puts them when it is told nothing
R=FK_BACKUP_RESERVE_MB=1
before="$(counts fantasykai)"
out="$(backup "$R")"; rc=$?
check "it succeeds" is "$rc" 0
first="$(names "$D")"
check "one file, and its checksum beside it" vm "cd $D && [ \$(ls | wc -l) = 2 ] && sha256sum -c *.sha256"
check "only its owner can read it" is "$(vm "stat -c %a $D $D/*" | tr '\n' ' ')" "700 600 600 "
sql postgres -c 'CREATE DATABASE restored' >/dev/null
docker exec "$id-vm" cat "$D/$first" | docker exec -i "$id-pg" pg_restore -U fantasykai -d restored --exit-on-error
check "it restores without an error" is "$?" 0
after="$(counts restored)"
check "every table has the same number of rows ($(wc -l <<<"$before" | tr -d ' ') tables, $(awk '{ n += $2 } END { print n }' <<<"$before") rows)" is "$before" "$after"
check "and that did not compare nothing with nothing" test "$(wc -l <<<"$before")" -gt 10
check "the columns, triggers and constraints are the same" is "$(schema fantasykai | shasum)" "$(schema restored | shasum)"
[[ -z "${FK_TEST_COUNTS:-}" ]] || paste -d' ' <(echo "$before") <(awk '{ print $2 }' <<<"$after") | sed 's/^/        /'

group "Memory, at its highest"
docker exec -d "$id-pg" sh -c 'while :; do for p in $(pgrep pg_dump; pgrep pg_restore); do awk "/^Name|VmHWM/ { printf \"%s \", \$2 } END { print \"\" }" /proc/$p/status; done; sleep 0.05; done >/tmp/mem 2>/dev/null'
docker exec -d "$id-vm" sh -c 'while :; do for p in $(pgrep -x docker); do awk "/VmHWM/ { print \$2 }" /proc/$p/status; done; sleep 0.05; done >/tmp/mem 2>/dev/null'
sleep 1; out="$(backup "$R")"
peak() { docker exec "$1" awk "$2 { if (\$NF + 0 > m) m = \$NF + 0 } END { printf \"%.0f\", m / 1024 }" /tmp/mem; }
dump_mb="$(peak "$id-pg" '/pg_dump/')" restore_mb="$(peak "$id-pg" '/pg_restore/')" client_mb="$(peak "$id-vm" '')"
check "pg_dump $dump_mb MB, pg_restore $restore_mb MB, Docker's client $client_mb MB: each seen, and under 100" \
    test "$dump_mb" -gt 0 -a "$dump_mb" -lt 100 -a "$restore_mb" -gt 0 -a "$restore_mb" -lt 100 -a "$client_mb" -gt 0 -a "$client_mb" -lt 100
docker exec "$id-pg" pkill -f /tmp/mem; docker exec "$id-vm" pkill -f /tmp/mem

group "A dump that fails, with good backups and one made by hand already there"
vm "echo by-hand > $D/pre-v14.dump"
good="$(state "$D")"
halfway() { # halfway <command>: run it once the dump is part written
    vm "for i in \$(seq 1000); do [ \$(cat $D/*.partial 2>/dev/null | wc -c) -gt 1000000 ] && break; sleep 0.02; done; $1"
}
keeps() { check "$1: it fails" is "$rc" 1; check "$1: every file is as it was, and no part of a new one is left" is "$(state "$D")" "$good"; }

halfway "docker exec $id-pg pkill -9 pg_dump" >/dev/null & out="$(backup "$R")"; rc=$?; wait
keeps "pg_dump killed halfway"
halfway "docker exec $id-pg psql -U fantasykai -c \"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'pg_dump'\"" >/dev/null & out="$(backup "$R")"; rc=$?; wait
keeps "the database drops the connection halfway"
# A docker that hands over the first part of a dump and says all went well.
vm "mkdir $V/liar && printf '%s\n' '#!/bin/bash' 'if [[ \"\$*\" == *\"nice -n 19 pg_dump\"* ]]; then /usr/local/bin/docker \"\$@\" | head -c \$CUT; exit 0; fi' 'exec /usr/local/bin/docker \"\$@\"' > $V/liar/docker && chmod +x $V/liar/docker"
size="$(vm "stat -c %s $D/$first")"
for cut in 0 5000 $((size / 2)) $((size - 1)); do
    out="$(backup "$R CUT=$cut PATH=$V/liar:\$PATH")"; rc=$?
    keeps "only the first $cut of $size bytes, reported as a success"
done
halfway "pkill -9 -f '[b]ackup.sh'; docker exec $id-pg pkill -9 pg_dump" >/dev/null & out="$(backup "$R")"; wait
check "the script killed halfway leaves the good ones, and one file marked unfinished" vm "cd $D && [ \$(ls *.partial | wc -l) = 1 ] && [ \$(ls *Z.dump | wc -l) = 2 ] && sha256sum -c *.sha256"
sleep 1; out="$(backup "$R")"; rc=$?
check "and the next run clears that and succeeds" vm "cd $D && [ $rc = 0 ] && ! ls *.partial && [ \$(ls *Z.dump | wc -l) = 3 ]"

group "A full disk"
vm "mkdir -m 700 $S/b && cd $S/b && head -c 200000 /dev/urandom > nightly-20260101T080000Z.dump && sha256sum nightly-20260101T080000Z.dump > nightly-20260101T080000Z.dump.sha256"
good="$(state "$S/b")"
out="$(backup "FK_BACKUP_DIR=$S/b")"; rc=$?
check "too little room: it does not start, and says so" says "not enough disk"
check "too little room: nothing changed" is "$rc $(state "$S/b")" "1 $good"
# A df that says there is plenty, so the disk really fills while the dump is being written.
vm "mkdir $V/plenty && printf '%s\n' '#!/bin/sh' 'echo h; echo x 1 1 99999999' > $V/plenty/df && chmod +x $V/plenty/df"
out="$(backup "FK_BACKUP_DIR=$S/b PATH=$V/plenty:\$PATH")"; rc=$?
check "the disk fills while it writes: it fails" is "$rc" 1
check "the disk fills while it writes: that is really why" says "no space left"
check "the disk fills while it writes: the old backup is there and nothing else" is "$(state "$S/b")" "$good"
check "the disk fills while it writes: the room is given back" vm "[ \$(df -Pk $S | awk 'NR == 2 { print \$4 }') -gt 3000 ]"

group "Keeping the last 14"
many="$V/many"
vm "mkdir -m 700 $many && cd $many && for i in \$(seq 10 29); do ln $D/$first nightly-202601\${i}T080000Z.dump; echo x > nightly-202601\${i}T080000Z.dump.sha256; done; echo keep | tee pre-v14.dump nightly-notes.dump > nightly-20260101T080000Z.dump.bak"
out="$(backup "$R FK_BACKUP_DIR=$many")"; rc=$?
check "14 are left: the new one and the 13 before it" is "$rc $(count "$many") $(names "$many" | head -n 1)" "0 14 nightly-20260117T080000Z.dump"
check "the checksums of the old ones went with them" is "$(vm "ls $many | grep -c 'Z.dump.sha256\$'")" 14
check "files it did not make are left alone" vm "cd $many && ls pre-v14.dump nightly-notes.dump nightly-20260101T080000Z.dump.bak"

group "A database that lost its rows"
vm "mkdir -m 700 $V/shrunk && cd $V/shrunk && for i in \$(seq 10 29); do ln $D/$first nightly-202601\${i}T080000Z.dump; done"
sql postgres -c 'CREATE DATABASE empty TEMPLATE template0' >/dev/null
docker exec "$id-pg" sh -c 'pg_dump -U fantasykai --schema-only fantasykai | psql -q -U fantasykai -d empty' >/dev/null 2>&1
vm "mkdir $V/other && printf '%s\n' '#!/bin/bash' 'if [ \"\$1\" = exec ]; then set -- exec -e POSTGRES_DB=empty \"\${@:2}\"; fi' 'exec /usr/local/bin/docker \"\$@\"' > $V/other/docker && chmod +x $V/other/docker"
out="$(backup "$R FK_BACKUP_DIR=$V/shrunk PATH=$V/other:\$PATH")"; rc=$?
check "its backup is kept, so are all 20 before it, and the run is marked failed" is "$rc $(count "$V/shrunk")" "3 21"

group "Other ways it cannot run"
good="$(state "$D")"
out="$(backup "$R FK_BACKUP_PROJECT=nothing-here")"; rc=$?
check "no Postgres running: it fails and changes nothing" is "$rc $(state "$D")" "1 $good"
out="$(backup "$R FK_BACKUP_DIR=")"; rc=$?
check "an empty folder name stops it, and the usual folder is not touched" is "$rc $(state "$D")" "1 $good"
vm "exec 9>$D/.lock; flock 9; sleep 3" >/dev/null & sleep 1; out="$(backup "$R")"; wait
check "two at once: the second does not start" says "another backup is running"

group "The site, while a backup runs"
( for _ in $(seq 25); do docker exec "$id-pg" psql -U fantasykai -d fantasykai -qtAc "INSERT INTO zz_bulk VALUES (0, 'during')" 2>&1 || echo failed; done >"$tmp/writes" ) & writer=$!
out="$(backup "$R")"; wait "$writer"
check "25 writes go through" test -f "$tmp/writes" -a ! -s "$tmp/writes"
check "Postgres was never restarted" is "$(docker inspect -f '{{ .RestartCount }} {{ .State.Running }}' "$id-pg")" "0 true"
check "the script asks Docker only for ps and exec" is "$(grep -v '^ *#' "$repo/deploy/backup.sh" | grep -oE '\bdocker [a-z]+' | sort -u | tr '\n' ' ')" "docker exec docker ps "

group "The timer"
out="$(vm "cp /home/ubuntu/fantasy-kai/deploy/fantasykai-backup.* /etc/systemd/system/ && printf '[Service]\nExecStart=/bin/true\n' > /etc/systemd/system/docker.service; systemd-analyze verify /etc/systemd/system/fantasykai-backup.timer /etc/systemd/system/fantasykai-backup.service")"; rc=$?
check "systemd accepts both files" is "$rc $(grep -c 'fantasykai-backup' <<<"$out")" "0 0"
at="$(sed -n 's/^OnCalendar=//p' "$repo/deploy/fantasykai-backup.timer")"
next() { vm "TZ=UTC systemd-analyze calendar --base-time='$1' '$at' | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2} UTC' | tail -n 1"; }
check "3:00 AM Eastern is 08:00 UTC in January and 07:00 UTC in July" is "$(next '2027-01-10 12:00 UTC') $(next '2027-07-10 12:00 UTC')" "08:00:00 UTC 07:00:00 UTC"

# ── The Mac's half ─────────────────────────────────────────────────────────────

if [[ "$(uname)" == "Darwin" ]]; then
    group "The Mac's copy, over a real ssh"
    ssh-keygen -q -t ed25519 -N '' -f "$tmp/key"
    port="$(docker port "$id-vm" 22 | sed 's/.*://')"
    vm "mkdir -p -m 700 /home/ubuntu/.ssh && echo 'restrict,command=\"HOME=$V /home/ubuntu/fantasy-kai/deploy/backup-serve.sh\" $(cat "$tmp/key.pub")' > /home/ubuntu/.ssh/authorized_keys && usermod -p '*' ubuntu; chown -R ubuntu:ubuntu /home/ubuntu/.ssh $V; chmod 755 /home/ubuntu" >/dev/null
    printf '#!/bin/bash\nexec /usr/bin/ssh -F /dev/null -o UserKnownHostsFile=%q "$@"\n' "$tmp/known_hosts" >"$tmp/bin/ssh.real"
    printf '#!/bin/bash\ntouch %q\nexit 255\n' "$tmp/asked" >"$tmp/bin/ssh.none"
    # An ssh that spoils only the copying: what to do with the bytes, and what to exit with.
    spoil() { printf '#!/bin/bash\nif [[ "$*" == *"get nightly"* ]]; then %q "$@" | %s; exit %s; fi\nexec %q "$@"\n' "$tmp/bin/ssh.real" "$1" "$2" "$tmp/bin/ssh.real" >"$tmp/bin/ssh.spoilt"; use spoilt; }
    use() { cp "$tmp/bin/ssh.$1" "$tmp/bin/ssh" && chmod +x "$tmp/bin/"ssh*; }
    # HOME is a temp folder and an empty M stops the test, so no mistake here can reach the real copies.
    pull() { env HOME="${tmp:?}/home" PATH="$tmp/bin:$PATH" FK_BACKUP_HOST=ubuntu@127.0.0.1 FK_BACKUP_PORT="$port" FK_BACKUP_KEY="$tmp/key" FK_BACKUP_DIR="${M:?}" "$repo/scripts/backup-pull.sh" "$@" 2>&1; }
    mac_state() { (cd "${M:?}" && find . -type f -exec shasum -a 256 {} + | sort -k2); }
    chmod +x "$tmp/bin/"ssh*; use real

    M="$tmp/copies"
    out="$(pull)"; rc=$?
    check "a server this Mac does not know is refused" is "$rc $(ls "$M" | wc -l | tr -d ' ')" "1 0"
    ssh-keyscan -p "$port" 127.0.0.1 >"$tmp/known_hosts" 2>/dev/null

    newest="$(names "$D" | tail -n 1)"
    chmod 755 "$M"; echo by-hand >"$M/pre-v14.dump"
    out="$(pull)"; rc=$?
    check "it copies the newest, byte for byte" is "$rc $(shasum -a 256 <"$M/$newest" | cut -d' ' -f1)" "0 $(vm "sha256sum < $D/$newest" | cut -d' ' -f1)"
    check "only this user can read it, or the folder" is "$(stat -f %Lp "$M" "$M/$newest" "$M/$newest.sha256" | tr '\n' ' ')" "700 600 600 "
    use none; out="$(pull)"; rc=$?
    check "an hour later it does nothing, and does not call the server" is "$rc $(ls "$tmp/asked" 2>/dev/null)" "0 "
    use real; out="$(pull --now)"; rc=$?
    check "asked again with --now, it fetches nothing it has" says "nothing newer"

    group "The Mac's copy going wrong"
    M="$tmp/older"; mkdir -m 700 "$M"; cp -c "$tmp/copies/$newest" "$M/nightly-20260101T080000Z.dump"; echo by-hand >"$M/pre-v14.dump"
    good="$(mac_state)"
    mac_keeps() { check "$1: it fails, and every copy is as it was" is "$rc $(mac_state)" "1 $good"; }
    use none; out="$(pull)"; rc=$?; mac_keeps "no network"
    spoil "head -c 1000000" 255; out="$(pull)"; rc=$?; mac_keeps "the connection drops halfway"
    spoil "head -c 1000000" 0; out="$(pull)"; rc=$?; mac_keeps "half a file, reported as a success"
    spoil "LC_ALL=C tr a b" 0; out="$(pull)"; rc=$?; mac_keeps "the right size with the wrong bytes"
    check "and the checksum is what caught that one" says "does not match its checksum"
    use real

    hdiutil create -quiet -size 6m -fs HFS+ -volname "$id" "$tmp/small.dmg" && mkdir "$tmp/small" && volume="$tmp/small" &&
        hdiutil attach -quiet -nobrowse -mountpoint "$volume" "$tmp/small.dmg"
    M="$tmp/small/copies"; mkdir -m 700 "$M"; head -c 200000 /dev/urandom >"$M/nightly-20260101T080000Z.dump"
    good="$(mac_state)"; out="$(pull)"; rc=$?; mac_keeps "the Mac's disk is full"
    check "and it could never have fitted" test "$(stat -f %z "$tmp/copies/$newest")" -gt "$(df -Pk "$volume" | awk 'NR == 2 { print $2 * 1024 }')"

    M="$tmp/repo/copies"; mkdir -p "$M"; git -C "$tmp/repo" init -q; out="$(pull)"; rc=$?
    check "a folder inside a git repository is refused" says "inside a git repository"
    out="$(env HOME="${tmp:?}/home" FK_BACKUP_HOST=x@y FK_BACKUP_KEY=z FK_BACKUP_DIR= "$repo/scripts/backup-pull.sh" 2>&1)"; rc=$?
    check "an empty folder name stops it, and the usual folder is not made or touched" is "$rc $(ls "$tmp/home")" "1 "

    group "Keeping the last 30 on the Mac"
    M="$tmp/many"; mkdir -m 700 "$M"
    for i in $(seq 10 28); do for m in 01 02; do cp -c "$tmp/copies/$newest" "$M/nightly-2026$m${i}T080000Z.dump"; done; done
    echo keep >"$M/pre-v14.dump"; out="$(pull)"; rc=$?
    check "the newest 30 are left, and the one made by hand" is "$rc $(ls "$M" | grep -c '^nightly.*dump$') $(ls "$M" | head -n 1) $(ls "$M" | grep -c '^pre-')" "0 30 nightly-20260119T080000Z.dump 1"
    M="$tmp/big"; mkdir -m 700 "$M"
    for i in $(seq 10 28); do for m in 01 02; do mkfile -n 200m "$M/nightly-2026$m${i}T080000Z.dump"; done; done
    out="$(pull)"; rc=$?
    check "a newest backup less than half the size of an old one removes nothing" is "$rc $(ls "$M" | grep -c 'dump$')" "3 39"

    group "The Mac's key, if somebody took it"
    try() { "$tmp/bin/ssh" -T -p "$port" -i "$tmp/key" -o IdentitiesOnly=yes -o BatchMode=yes "$@" </dev/null 2>&1; }
    vm "echo SECRET > $V/secret; echo SECRET > $D/pre-v14.dump; ln -s $V/secret $D/nightly-20200101T000000Z.dump; chown -h ubuntu:ubuntu $V/secret $D/*"
    for ask in "" "id" "cat $V/secret" "get ../../secret" "get pre-v14.dump" "get nightly-20200101T000000Z.dump" "latest; cat $V/secret" "get $newest $V/secret"; do
        out="$(try ubuntu@127.0.0.1 "$ask")"; rc=$?
        check "\"$(sed "s|$V|~|" <<<"${ask:-a shell}")\" is refused" is "$rc $(grep -c 'SECRET\|uid=' <<<"$out")" "2 0"
    done
    out="$(try -W 127.0.0.1:22 ubuntu@127.0.0.1)"
    check "a tunnel to the database is refused" says "prohibited"

    group "The Mac's installer, on a temp home and a pretend launchctl"
    printf '#!/bin/bash\necho "$@" >>%q\n' "$tmp/launchctl" >"$tmp/bin/launchctl"; chmod +x "$tmp/bin/launchctl"
    out="$(HOME="${tmp:?}/home" PATH="$tmp/bin:$PATH" "$repo/scripts/install-backup-pull.sh" ubuntu@203.0.113.7 "$tmp/key" 2>&1)"; rc=$?
    plist="$tmp/home/Library/LaunchAgents/com.fantasykai.backup-pull.plist"
    check "it writes a job launchd can read, with the server and key in it" is "$rc $(plutil -extract EnvironmentVariables.FK_BACKUP_HOST raw "$plist") $(plutil -extract EnvironmentVariables.FK_BACKUP_KEY raw "$plist")" "0 ubuntu@203.0.113.7 $(cd "$tmp" && pwd)/key"
    check "what it runs is a copy outside the checkout" cmp "$(plutil -extract ProgramArguments.1 raw "$plist")" "$repo/scripts/backup-pull.sh"
    check "it loads that one job and no other" is "$(grep -c 'com.fantasykai.backup-pull' "$tmp/launchctl") $(grep -vc 'com.fantasykai.backup-pull' "$tmp/launchctl")" "3 0"

    group "The session check's row"
    row() { FK_BACKUP_DIR="${M:?}" "$repo/scripts/session-check.sh" --no-network 2>&1 | grep backups; }
    copy() { cp -c "$tmp/copies/$newest" "$M/$1"; (cd "$M" && shasum -a 256 "$1" >"$1.sha256"); }
    M="$tmp/nowhere"; out="$(row)"; check "no folder: it could not check" says "?  *backups"
    M="$tmp/row"; mkdir -m 700 "$M"; echo by-hand >"$M/pre-v14.dump"; out="$(row)"; check "no nightly copy yet: a warning" says "warn  backups"
    copy "nightly-$(date -u -v-73H +%Y%m%dT%H%M%SZ).dump"; out="$(row)"; check "73 hours old: a warning" says "warn  backups"
    touch "$M"/*; out="$(row)"; check "73 hours old with a new file time: still a warning" says "warn  backups"
    copy "nightly-$(date -u -v-71H +%Y%m%dT%H%M%SZ).dump"; out="$(row)"; check "71 hours old: ok" says "ok    backups"
    mkfile -n 200m "$M/nightly-20260101T080000Z.dump"; out="$(row)"; check "less than half the size of an older copy: a warning" says "warn  backups"
    echo x >>"$M/$(ls "$M" | grep 'Z.dump$' | tail -n 1)"; out="$(row)"; check "damaged since it was copied: FAIL" says "FAIL  backups"
else
    printf '\n  ?     the Mac half was not tested: this is not a Mac\n'
fi

printf '\n%d ok, %d FAIL\n' "$passed" "$failed"
(( failed == 0 ))
