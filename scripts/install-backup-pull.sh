#!/usr/bin/env bash
#
# Installs the Mac's daily backup copy as a launchd user agent (deploy/README.md section 10).
#
#   ./scripts/install-backup-pull.sh ubuntu@<vm-ip> ~/.ssh/fantasykai-backup
#
# The script is copied out of the checkout, so changing branch or moving the repository cannot stop the
# backups. Run this again after changing scripts/backup-pull.sh.

set -euo pipefail

host="${1:-}" key="${2:-}"
if [[ -z "$host" || -z "$key" ]]; then
    echo "usage: $0 ubuntu@<vm-ip> <private key>" >&2
    exit 2
fi
[[ "$host" =~ ^[a-z][a-z0-9_-]*@[A-Za-z0-9.:-]+$ ]] || { echo "not user@host: $host" >&2; exit 2; }
[[ -f "$key" ]] || { echo "no key at $key" >&2; exit 2; }
key="$(cd "$(dirname "$key")" && pwd)/$(basename "$key")"

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
label="com.fantasykai.backup-pull"
home="$HOME/Library/Application Support/fantasykai"
script="$home/backup-pull.sh"
log="$HOME/Library/Logs/fantasykai-backup-pull.log"
installed="$HOME/Library/LaunchAgents/$label.plist"
for value in "$key" "$HOME"; do
    [[ "$value" =~ ^[A-Za-z0-9\ ._/@+-]+$ ]] || { echo "a path with characters this cannot put in a plist: $value" >&2; exit 2; }
done

mkdir -p "$home" "$HOME/Library/Logs" "$HOME/Library/LaunchAgents"
install -m 700 "$repo/scripts/backup-pull.sh" "$script"
sed -e "s|__SCRIPT__|$script|" -e "s|__HOST__|$host|" -e "s|__KEY__|$key|" -e "s|__LOG__|$log|" \
    "$repo/scripts/$label.plist" >"$installed"
plutil -lint -s "$installed"
! grep -q '__[A-Z]*__' "$installed" || { echo "$installed still has a placeholder in it" >&2; exit 1; }

# Not loaded yet the first time, which is not an error.
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$installed"
launchctl print "gui/$(id -u)/$label" >/dev/null || { echo "launchd did not load $label" >&2; exit 1; }

echo "installed. It runs now, and then every hour this Mac is awake."
echo "  log:     $log"
echo "  copies:  $HOME/fantasykai-backups"
echo "  stop it: launchctl bootout gui/$(id -u)/$label    (and delete $installed)"
