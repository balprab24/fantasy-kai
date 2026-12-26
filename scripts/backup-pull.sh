#!/usr/bin/env bash
#
# Copies the newest nightly database backup from the server to this Mac. launchd runs it every hour the
# Mac is awake (scripts/install-backup-pull.sh), and it copies once a day: it does nothing while the
# newest copy is under 20 hours old, and never fetches one it has. An hour that fails, because the Mac
# slept or had no network, is made up by the next.
#
# A copy counts only once its size and checksum match the server's. Until then it has a name nothing
# reads, and no old copy is removed. Only this user can read the folder, which must not be in a git
# repository: the files hold members' emails and password hashes.
#
# FK_BACKUP_HOST=ubuntu@<vm-ip> FK_BACKUP_KEY=<private key> backup-pull.sh [--now]
#   --now   ask the server whatever the age of the newest copy
#
# Exit 0: copied, or nothing to copy. 1: failed, nothing changed. 3: copied, but less than half the size
# of an earlier copy, so nothing old was removed.

set -euo pipefail
umask 077

# Set but empty stops here: it must never quietly become the real folder.
DIR="${FK_BACKUP_DIR-${HOME:?}/fantasykai-backups}"
: "${DIR:?FK_BACKUP_DIR is empty}"
KEEP="${FK_BACKUP_KEEP:-30}"
PORT="${FK_BACKUP_PORT:-22}"

partial=""
trap '[[ -z "$partial" ]] || rm -f "${partial:?}"' EXIT
say() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }
die() { say "backup-pull: $*" >&2; exit 1; }

# The copies, oldest first. Only the nightly ones: the backups made by hand before a deploy are in the
# same folder, and are never listed here and so never removed.
copies() { (cd "$DIR" && find . -maxdepth 1 -type f -name 'nightly-*.dump' | sed 's|^\./||' | grep -E '^nightly-[0-9]{8}T[0-9]{6}Z\.dump$' | sort) || true; }
sum_of() { shasum -a 256 <"$1" | cut -d' ' -f1; }
bytes() { wc -c <"$1" | tr -d ' '; }

main() {
    [[ -n "${FK_BACKUP_HOST:-}" && -n "${FK_BACKUP_KEY:-}" ]] || die "set FK_BACKUP_HOST and FK_BACKUP_KEY"
    [[ "$KEEP" =~ ^[1-9][0-9]*$ ]] || die "FK_BACKUP_KEEP must be 1 or more"
    mkdir -p "$DIR"
    chmod 700 "$DIR"
    ! git -C "$DIR" rev-parse --git-dir >/dev/null 2>&1 || die "$DIR is inside a git repository; backups must never be"
    find "${DIR:?}" -maxdepth 1 -type f -name '.nightly-*.partial' -mmin +720 -delete # left by a run that was cut off

    local newest taken
    newest="$(copies | tail -n 1)"
    if [[ -n "$newest" && "${1:-}" != "--now" ]]; then
        taken="${newest#nightly-}"
        taken="$(date -j -u -f '%Y%m%dT%H%M%SZ' "${taken%.dump}" +%s)" || die "cannot read the date in $newest"
        (( $(date +%s) - taken >= 20 * 3600 )) || exit 0
    fi

    # The host has to be one this Mac already knows. BatchMode: nobody is here to answer a question.
    local ssh=(ssh -T -p "$PORT" -i "$FK_BACKUP_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes
        -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 "$FK_BACKUP_HOST")
    local answer name size sum
    answer="$("${ssh[@]}" latest </dev/null)" || die "the server did not say what its newest backup is"
    [[ "$answer" =~ ^(nightly-[0-9]{8}T[0-9]{6}Z\.dump)\ ([0-9]+)\ ([0-9a-f]{64})$ ]] || die "the server's answer makes no sense: $answer"
    name="${BASH_REMATCH[1]}" size="${BASH_REMATCH[2]}" sum="${BASH_REMATCH[3]}"

    if [[ -f "$DIR/$name" && "$(sum_of "$DIR/$name")" == "$sum" ]]; then
        say "nothing newer than $name on the server"
        exit 0
    fi

    partial="$DIR/.$name.$$.partial"
    "${ssh[@]}" "get $name" </dev/null >"$partial" || die "copying $name failed; nothing kept"
    [[ "$(bytes "$partial")" == "$size" ]] || die "$name came across as $(bytes "$partial") bytes and not $size; nothing kept"
    [[ "$(sum_of "$partial")" == "$sum" ]] || die "$name does not match its checksum; nothing kept"

    local largest=0 file s
    while read -r file; do
        [[ -n "$file" ]] || continue
        s="$(bytes "$DIR/$file")"
        (( s <= largest )) || largest="$s"
    done < <(copies)

    printf '%s  %s\n' "$sum" "$name" >"$DIR/$name.sha256" || die "cannot write in $DIR"
    mv -f "$partial" "$DIR/$name"
    say "copied $name, $size bytes, checksum matches"

    if (( size * 2 < largest )); then
        say "backup-pull: less than half the size of an earlier copy ($largest bytes). Nothing old was removed: check the server's database" >&2
        exit 3
    fi

    # From the newest down, everything past the first $KEEP.
    copies | sort -r | tail -n "+$((KEEP + 1))" | while read -r file; do
        rm -f "${DIR:?}/${file:?}" "${DIR:?}/${file:?}.sha256"
        say "removed $file, older than the last $KEEP"
    done
}

main "$@"
exit
