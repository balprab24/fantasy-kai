#!/usr/bin/env bash
# Free data for the advanced-metrics research, into .cache/metrics (never committed).
#   ./download.sh          seasons through 2025
#   ./download.sh 2026     the held-out season. Refuses until PASS-MARK.md is committed.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(git -C "$here" rev-parse --show-toplevel)
out="$root/.cache/metrics"; mkdir -p "$out/sleeper"
N=https://github.com/nflverse/nflverse-data/releases/download
F=https://github.com/ffverse/ffopportunity/releases/download/latest-data
list=$(mktemp)
add() { [ -s "$out/$2" ] || printf 'url = "%s"\noutput = "%s"\n' "$1" "$out/$2" >>"$list"; }
if [ "${1:-}" = 2026 ]; then
  git -C "$root" ls-files --error-unmatch research/advanced-metrics/PASS-MARK.md >/dev/null 2>&1 \
    || { echo "PASS-MARK.md is not committed: 2026 stays closed" >&2; exit 1; }
  seasons=2026
else seasons=$(seq 2014 2025); fi
for y in $seasons; do
  add $N/stats_player/stats_player_week_$y.parquet stats_player_week_$y.parquet
  add $N/snap_counts/snap_counts_$y.parquet snap_counts_$y.parquet
  add $N/injuries/injuries_$y.parquet injuries_$y.parquet
  add $N/weekly_rosters/roster_weekly_$y.parquet roster_weekly_$y.parquet
  add $N/pbp/play_by_play_$y.parquet play_by_play_$y.parquet
  add $N/depth_charts/depth_charts_$y.parquet depth_charts_$y.parquet
  add $F/ep_weekly_$y.parquet ep_weekly_$y.parquet
  if [ $y -ge 2016 ] && [ $y -le 2025 ]; then add $N/pbp_participation/pbp_participation_$y.parquet pbp_participation_$y.parquet; fi
  [ $y -ge 2022 ] && add $N/ftn_charting/ftn_charting_$y.parquet ftn_charting_$y.parquet
  if [ $y -ge 2018 ]; then for k in rec rush pass def; do add $N/pfr_advstats/advstats_week_${k}_$y.parquet pfr_${k}_$y.parquet; done; fi
  if [ $y -ge 2020 ]; then for w in $(seq 1 18); do add https://api.sleeper.app/players/nfl/research/regular/$y/$w sleeper/owned_${y}_$w.json; done; fi
done
sfx=""; [ "$seasons" = 2026 ] && sfx=_2026   # files with every season in them: read again for 2026
add $N/players/players.parquet players$sfx.parquet
add $N/schedules/games.parquet games$sfx.parquet
add $N/nextgen_stats/ngs_receiving.parquet ngs_receiving$sfx.parquet
add $N/nextgen_stats/ngs_rushing.parquet ngs_rushing$sfx.parquet
add $N/nextgen_stats/ngs_passing.parquet ngs_passing$sfx.parquet
add $N/draft_picks/draft_picks.parquet draft_picks$sfx.parquet
curl -sS --fail --location --retry 3 --parallel --parallel-max 6 --config "$list" || echo "some files failed (listed above)"
rm -f "$list"; ls "$out" | wc -l
