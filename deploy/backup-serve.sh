#!/usr/bin/env bash
#
# All that the Mac's backup key can do on the server. ~/.ssh/authorized_keys names this script as that
# key's only command (deploy/README.md section 10), so ssh runs it whatever the Mac asked for, and what
# it asked for arrives in SSH_ORIGINAL_COMMAND. That key has no passphrase, because a job uses it with
# nobody there. If it is ever stolen, it reads backups and nothing else: no shell, no deploy/.env.
#
#   latest        the newest backup, as "<name> <bytes> <sha256>"
#   get <name>    that backup

set -euo pipefail

DIR="${FK_BACKUP_DIR-${HOME:?}/backups/nightly}"
: "${DIR:?FK_BACKUP_DIR is empty}"
NAME='nightly-[0-9]{8}T[0-9]{6}Z\.dump'
refuse() { echo "backup-serve: $*" >&2; exit 2; }

asked="${SSH_ORIGINAL_COMMAND:-}"
cd "$DIR" 2>/dev/null || refuse "no backups on this server yet"

if [[ "$asked" == "latest" ]]; then
    name="$(find . -maxdepth 1 -type f -name 'nightly-*.dump' | sed 's|^\./||' | grep -E "^$NAME\$" | sort | tail -n 1)" || true
    [[ -n "$name" ]] || refuse "no backups on this server yet"
    sum="$(cut -d' ' -f1 "$name.sha256")" || refuse "$name has no checksum"
    echo "$name $(stat -c %s "$name") $sum"
elif [[ "$asked" =~ ^get\ ($NAME)$ ]]; then
    name="${BASH_REMATCH[1]}"
    [[ -f "$name" && ! -L "$name" ]] || refuse "no such backup"
    exec cat -- "$name"
else
    refuse "this key can only read backups"
fi
