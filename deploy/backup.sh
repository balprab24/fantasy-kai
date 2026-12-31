#!/usr/bin/env bash
#
# One backup of the production database, on the server. fantasykai-backup.timer runs it at 3:00 AM
# Eastern every night; deploy/README.md section 10 installs it. Safe to run by hand at any time.
#
# It only ever adds a finished backup. The dump is written under a name nothing else reads, then read
# back from end to end, and only then given its real name. Old backups are removed after that, so a
# full disk, a dump that dies halfway or a power cut leaves every earlier backup as it was.
#
# It never stops the site: it asks Docker for nothing but `ps` and `exec`. pg_dump reads one snapshot
# while the site goes on reading and writing, and streams to disk, so its memory does not grow with
# the database. Postgres is on the same disk, so it refuses to start if the backup could leave less
# than 1 GB free.
#
# The files hold members' emails and password hashes: only this user can read them.
#
# Exit 0: a good backup. 1: no backup made, nothing else touched. 3: the backup is good but less than
# half the size of an earlier one, so nothing old was removed -- look at the database.

set -euo pipefail
umask 077

# Set but empty stops here: it must never quietly become the real folder.
DIR="${FK_BACKUP_DIR-${HOME:?}/backups/nightly}"
: "${DIR:?FK_BACKUP_DIR is empty}"
KEEP="${FK_BACKUP_KEEP:-14}"
RESERVE_MB="${FK_BACKUP_RESERVE_MB:-1024}"
PROJECT="${FK_BACKUP_PROJECT:-fantasykai}" # the name in compose.prod.yml

partial=""
die() { echo "backup: $*" >&2; exit 1; }
whole() { [[ "$1" =~ ^[0-9]+$ ]]; }

# The finished backups, oldest first. Their names are their UTC times, so names are the order: a file's
# own time changes when it is copied. Nothing else in the folder is ever listed, so never removed.
finished() { (cd "$DIR" && find . -maxdepth 1 -type f -name 'nightly-*.dump' | sed 's|^\./||' | grep -E '^nightly-[0-9]{8}T[0-9]{6}Z\.dump$' | sort) || true; }

# In a function, so bash has read all of it before a `git pull` can change this file under it.
main() {
    whole "$KEEP" && (( KEEP >= 1 )) || die "FK_BACKUP_KEEP must be 1 or more"
    whole "$RESERVE_MB" || die "FK_BACKUP_RESERVE_MB must be a number"
    mkdir -p "$DIR"
    chmod 700 "$DIR"
    exec 9>"$DIR/.lock"
    flock -n 9 || die "another backup is running"
    trap '[[ -z "$partial" ]] || rm -f "${partial:?}" "${partial:?}.sha256"' EXIT
    # Left by a run that was cut off. The lock says no other run is writing one.
    find "${DIR:?}" -maxdepth 1 -type f \( -name 'nightly-*.partial' -o -name 'nightly-*.partial.sha256' \) -delete

    # Found by its labels and not through `docker compose`, which stops at any variable missing from
    # deploy/.env. Its own environment says which user and database.
    local pg
    pg="$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=postgres" --filter "label=com.docker.compose.oneoff=False")"
    [[ "$pg" =~ ^[0-9a-f]+$ ]] || die "expected one running postgres container in the $PROJECT stack, found: ${pg:-none}"

    # The size of the database, tables and indexes, is more than a compressed dump of it can take.
    local need free
    need="$(docker exec "$pg" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT pg_database_size(current_database()) / 1024"' </dev/null)" || die "Postgres did not answer"
    free="$(df -Pk "$DIR" | awk 'NR == 2 { print $4 }')"
    whole "$need" && whole "$free" || die "could not read the database's size or the free space"
    (( free - need >= RESERVE_MB * 1024 )) ||
        die "not enough disk: $((free / 1024)) MB free, and this needs up to $((need / 1024)) MB with $RESERVE_MB MB left over"

    local name size largest=0 file s entries sum
    name="nightly-$(date -u +%Y%m%dT%H%M%SZ).dump"
    [[ ! -e "$DIR/$name" ]] || die "$name already exists"
    partial="$DIR/$name.partial"

    # A table being altered would hold this up, and everything queued behind it: give up after a minute.
    docker exec "$pg" sh -c 'exec timeout 1200 nice -n 19 pg_dump -U "$POSTGRES_USER" -Fc --lock-wait-timeout=60s "$POSTGRES_DB"' </dev/null >"$partial" ||
        die "pg_dump failed; nothing kept"

    # All of it, decompressed. `pg_restore --list` reads only the table of contents at the front, and
    # passes a file with half its rows missing.
    docker exec -i "$pg" sh -c 'exec timeout 1200 nice -n 19 pg_restore -f /dev/null' <"$partial" ||
        die "the dump cannot be read back; nothing kept"
    entries="$(docker exec -i "$pg" pg_restore --list <"$partial" | grep -c ' TABLE DATA ')" || true
    whole "$entries" && (( entries > 0 )) || die "the dump has no tables in it; nothing kept"

    size="$(stat -c %s "$partial")"
    while read -r file; do
        [[ -n "$file" ]] || continue
        s="$(stat -c %s "$DIR/$file")"
        (( s <= largest )) || largest="$s"
    done < <(finished)

    # The checksum goes in first: a backup without one could not be checked on the Mac.
    sum="$(sha256sum <"$partial" | cut -d' ' -f1)"
    printf '%s  %s\n' "$sum" "$name" >"$partial.sha256"
    sync "$partial" "$partial.sha256"
    mv "$partial.sha256" "$DIR/$name.sha256"
    mv "$partial" "$DIR/$name"
    sync "$DIR"
    (cd "$DIR" && sha256sum --status -c "$name.sha256") || die "$name does not match its checksum; no old backup was removed"
    echo "backup: $name, $size bytes, $entries tables"

    # A database that lost its rows still dumps cleanly, and fourteen nights of that would push out
    # every good backup. Half is far below anything the season does to it.
    if (( size * 2 < largest )); then
        echo "backup: less than half the size of an earlier backup ($largest bytes). Nothing old was removed: check the database" >&2
        exit 3
    fi

    finished | head -n "-$KEEP" | while read -r file; do
        rm -f "${DIR:?}/${file:?}" "${DIR:?}/${file:?}.sha256"
        echo "backup: removed $file, older than the last $KEEP"
    done
}

main "$@"
exit
