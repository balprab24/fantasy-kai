#!/usr/bin/env bash
#
# Phase 6 Slice 1: the projection backtest. Research code -- it reads the local database
# and writes a report; it builds no jar, touches no table and serves nothing.
#
#     ./scripts/backtest.sh validate      # 2021-23 train, 2024 makes every choice,
#                                         # writes backend/src/test/resources/projection/frozen-config.json
#     ./scripts/backtest.sh test          # the frozen choices, refit on 2021-24, 2025 read once
#     ./scripts/backtest.sh prospective   # the frozen choices, refit on 2021-25, 2026 so far
#
# Experiment v2 (air yards + league environment, on a corrected dataset):
#
#     ./scripts/backtest.sh v2-validate     # 2024 picks lambda and the candidate,
#                                           # writes backend/src/test/resources/projection/frozen-config-v2.json
#     ./scripts/backtest.sh v2-diagnostic   # frozen; 2025 shown, never chosen on
#     ./scripts/backtest.sh v2-prospective  # frozen; 2026's finished weeks -- the acceptance test
#
# Production parity (Phase 6 Slice 2): the production WeightedAverageProjectionProvider against
# research baseline D on every 2024-25 player-week, bit for bit, on both research datasets:
#
#     ./scripts/backtest.sh parity
#
# Availability (Phase 6 Slice 4): the approved V1 rule -- Out and reserve lists not ranked -- run on
# 2025's P0 with the production classifier, against nflverse's weekly roster and injury report:
#
#     ./scripts/backtest.sh availability
#
# Uncertainty (league plan S2): production's projection error by position and projected points,
# 2021-2025, fitted as sigma = a + b * mu for ProjectionUncertainty:
#
#     ./scripts/backtest.sh uncertainty
#
# Calibration (league plan S3, pre-registered): does the weekly win probability predict who
# wins synthetic 12-team leagues 2021-2025? Brier at most 0.225 and reliability slope 0.8-1.2:
#
#     ./scripts/backtest.sh calibration
#
# Attempt 2, pre-registered after attempt 1 failed: the same, plus production's availability rules
# (2021-2025 rosters and injury reports, downloaded into the cache) and K/DST:
#
#     ./scripts/backtest.sh calibration-v2
#
# Attempt 3, pre-registered after attempt 2 failed: every sigma and a spread multiplier k fitted
# on 2021-2023, the unchanged gate read on 2024-2025 only:
#
#     ./scripts/backtest.sh calibration-v3
#
# Injury odds (docs/kai/prompts.md 5; docs/perf/injury-odds.md): how often a hurt player plays, by last
# practice and body part, and what the man behind him scores. Counted on 2015-2024, every choice made
# on 2025. validate writes the file production loads,
# backend/src/main/resources/injuries/injury-odds-v1.json; test reads 2026 once:
#
#     ./scripts/backtest.sh injuries-validate | injuries-test
#
# Week signals (docs/kai/prompts.md 7; docs/perf/week-signals.md): what the betting line, the weather, a
# first game back and a missing teammate do to a usual stat line. Fitted on 2015-2024, every choice made
# on 2025. validate writes backend/src/main/resources/signals/week-signals-v1.json; test reads 2026 once:
#
#     ./scripts/backtest.sh signals-validate | signals-test
#
# Week signals, second version (docs/perf/week-signals-v2.md): his role, and the line's raises and cuts apart.
# Every season from 2018 to 2025 is graded with effects fitted on the ones before it. choose writes the file
# production loads, backend/src/main/resources/signals/week-signals-v2.json; test reads 2026 once; worth says what
# the gain is made of, on 2018 to 2025 again. limits is docs/perf/week-signals-limits.md: how far his role should be
# allowed to move a player, on the same seasons. No limit helped, so it writes no file:
#
#     ./scripts/backtest.sh signals-v2-choose | signals-v2-test | signals-v2-worth | signals-v2-limits
#
# These eight need no database. Their files are in .cache/nflverse-injuries/ (about 250 MB, and 100 MB
# more for a test; the signals add 20 MB of play-by-play a season, and the second version 5 MB of
# ffopportunity's expected points), apart from the cache below, so nobody else's 2026 changes under them.
#
# Kickers and defenses (docs/perf/streamers.md, which holds the bar): choose picks two settings on 2016-2017,
# validate projects 2018-2025 a season at a time and writes the model if the first line of the bar is met, and
# test reads 2026 once. Each refuses to run until the file before it is committed. No database:
#
#     ./scripts/backtest.sh streamers-choose | streamers-validate | streamers-test
#
# refit is the model before that, streamers-v2: the same method on 2015-2025 with the data mistakes those three were
# graded with put right. It writes backend/src/main/resources/streamers/streamers-v2.json and grades nothing:
#
#     ./scripts/backtest.sh streamers-refit
#
# factors tries eleven more things to know before kickoff, on 2015-2025 (docs/perf/streamers-factors.md, which holds the
# rule and has to be committed). It adds about 400 MB to the cache, and never downloads 2026's:
#
#     ./scripts/backtest.sh streamers-factors
#
# refit-v3 fits what passed on 2015-2025 and writes the model the application uses, streamers-v3.json. It grades nothing:
#
#     ./scripts/backtest.sh streamers-refit-v3
#
# v2 reads two nflverse files per season from .cache/nflverse/ (gitignored), downloading
# any that are missing exactly once. A cached file is never refreshed behind your back: the
# reports print every file's sha256, and deleting the cache is how you choose new data.
#
# Output lands in backend/target/backtest/ (gitignored): <stage>-results.md,
# <stage>-predictions.csv, and features.csv from validate.
#
# The test and prospective stages refuse to run until frozen-config.json is committed and
# unmodified. That is the pre-registration: the commit that froze the choices is older than
# any number the test season produced, and the report names it.
#
# Needs Docker Postgres (docker compose up -d) and Java 25. Nothing else.

set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
stage="${1:-validate}"
case "$stage" in
    validate|test|prospective|v2-validate|v2-diagnostic|v2-prospective|parity|availability|uncertainty|calibration|calibration-v2|calibration-v3|injuries-validate|injuries-test|signals-validate|signals-test|signals-v2-choose|signals-v2-test|signals-v2-worth|signals-v2-limits|streamers-choose|streamers-validate|streamers-test|streamers-refit|streamers-factors|streamers-refit-v3) ;;
    *) echo "usage: $0 [validate|test|prospective|v2-validate|v2-diagnostic|v2-prospective|parity|availability|uncertainty|calibration|calibration-v2|calibration-v3|injuries-validate|injuries-test|signals-validate|signals-test|signals-v2-choose|signals-v2-test|signals-v2-worth|signals-v2-limits|streamers-choose|streamers-validate|streamers-test|streamers-refit|streamers-factors|streamers-refit-v3]" >&2; exit 2 ;;
esac

frozen="backend/src/test/resources/projection/frozen-config.json"
if [[ "$stage" == v2-* ]]; then
    frozen="backend/src/test/resources/projection/frozen-config-v2.json"
fi
if [[ "$stage" == injuries-* ]]; then
    frozen="backend/src/main/resources/injuries/injury-odds-v1.json"
fi
if [[ "$stage" == signals-* ]]; then
    frozen="backend/src/main/resources/signals/week-signals-v1.json"
fi
if [[ "$stage" == signals-v2-* ]]; then
    frozen="backend/src/main/resources/signals/week-signals-v2.json"
fi
if [[ "$stage" == streamers-validate ]]; then
    frozen="backend/src/test/resources/projection/streamers-choices.json"
elif [[ "$stage" == streamers-factors || "$stage" == streamers-refit-v3 ]]; then
    frozen="docs/perf/streamers-factors.md"
elif [[ "$stage" == streamers-test || "$stage" == streamers-refit ]]; then
    frozen="backend/src/test/resources/projection/streamers-v1.json"
fi
frozen_commit=""
if [[ "$stage" == streamers-validate || ( "$stage" != validate && "$stage" != *-validate && "$stage" != *-choose ) ]]; then
    if ! git -C "$repo" ls-files --error-unmatch "$frozen" >/dev/null 2>&1; then
        echo "refusing the $stage stage: $frozen is not committed." >&2
        echo "run the matching validate, commit the file it writes, then run $stage." >&2
        exit 1
    fi
    if ! git -C "$repo" diff --quiet HEAD -- "$frozen"; then
        echo "refusing the $stage stage: $frozen differs from its committed version." >&2
        exit 1
    fi
    frozen_commit="$(git -C "$repo" log -1 --format=%H -- "$frozen")"
fi

if [[ -z "${JAVA_HOME:-}" ]]; then
    JAVA_HOME="$(/usr/libexec/java_home -v 25 2>/dev/null || true)"
    export JAVA_HOME
fi
# java_home exits 0 and returns some other JDK when 25 is absent: read what java PRINTS.
java_version="$("$JAVA_HOME/bin/java" -version 2>&1 | head -1 | sed -E 's/.*"([0-9]+).*/\1/')"
if [[ "$java_version" != "25" ]]; then
    echo "JAVA_HOME is Java $java_version, not 25: $JAVA_HOME" >&2
    exit 1
fi

if [[ -f "$repo/.env" ]]; then
    set -a
    # shellcheck disable=SC1091
    source "$repo/.env"
    set +a
fi
export DB_URL="${DB_URL:-jdbc:postgresql://localhost:5433/fantasykai}"
export DB_USERNAME="${DB_USERNAME:-fantasykai}"
export DB_PASSWORD="${DB_PASSWORD:-fantasykai}"

# Name exactly what is uncommitted rather than flagging "changes": a whitespace edit to an
# unrelated file and an edit to the model are not the same claim, and the report is evidence.
head="\`$(git -C "$repo" rev-parse --short HEAD)\`"
dirty="$(git -C "$repo" status --porcelain -- backend/src backend/pom.xml scripts/backtest.sh \
    | awk '{print $2}' | paste -sd ',' - | sed 's/,/, /g')"
if [[ -n "$dirty" ]]; then
    head="$head + uncommitted: $dirty"
fi
export BACKTEST_HEAD="$head"

if [[ "$stage" == injuries-* || "$stage" == signals-* ]]; then
    cache="$repo/.cache/nflverse-injuries"
    mkdir -p "$cache"
    base="https://github.com/nflverse/nflverse-data/releases/download"
    ffverse="https://github.com/ffverse/ffopportunity/releases/download"
    # validate and choose never even download 2026.
    last=2025
    [[ "$stage" == *-test ]] && last=2026
    assets="players/players.csv schedules/games.csv"
    for season in $(seq 2014 "$last"); do
        assets+=" stats_player/stats_player_week_$season.csv snap_counts/snap_counts_$season.csv"
        if [[ "$season" != 2014 ]]; then
            assets+=" injuries/injuries_$season.csv depth_charts/depth_charts_$season.csv"
            assets+=" weekly_rosters/roster_weekly_$season.csv"
            [[ "$stage" == signals-* ]] && assets+=" pbp/play_by_play_$season.csv.gz"
        fi
        [[ "$stage" == signals-v2-* ]] && assets+=" v1.0.0-data/ep_weekly_$season.csv"
        # Only tried, on 2022 to 2025.
        [[ "$stage" == signals-v2-choose && "$season" -ge 2022 ]] && assets+=" ftn_charting/ftn_charting_$season.csv"
    done
    for asset in $assets; do
        file="$cache/$(basename "$asset")"
        if [[ ! -s "$file" ]]; then
            echo "downloading $(basename "$asset") into the cache" >&2
            from="$base"
            [[ "$asset" == v1.0.0-data/* ]] && from="$ffverse"
            curl -fsSL --retry 3 -o "$file.part" "$from/$asset"
            mv "$file.part" "$file"
        fi
    done
    export NFLVERSE_CACHE="$cache"
fi
if [[ "$stage" == streamers-* ]]; then
    cache="$repo/.cache/streamers"
    mkdir -p "$cache"
    base="https://github.com/nflverse/nflverse-data/releases/download"
    adp="https://fantasyfootballcalculator.com/api/v1/adp"
    # A stage never downloads stats or drafts for a season it may not read. games.csv is one file for every
    # season, and StreamerData leaves out the later ones.
    last=2017
    [[ "$stage" == streamers-validate || "$stage" == streamers-refit || "$stage" == streamers-factors || "$stage" == streamers-refit-v3 ]] && last=2025
    [[ "$stage" == streamers-test ]] && last=2026
    wanted="games.csv $base/schedules/games.csv"$'\n'
    for season in $(seq 2014 "$last"); do
        for kind in team player; do
            name="stats_${kind}_week_$season.csv"
            wanted+="$name $base/stats_$kind/$name"$'\n'
        done
        if [[ "$season" -ge 2018 ]]; then
            for format in standard half-ppr ppr; do
                for position in DEF PK; do
                    wanted+="adp_${format}_${position}_$season.json $adp/$format?teams=12&year=$season&position=$position"$'\n'
                done
            done
        fi
    done
    if [[ "$stage" == streamers-factors || "$stage" == streamers-refit-v3 ]]; then
        wanted+="players.csv $base/players/players.csv"$'\n'
        for season in $(seq 2014 2025); do
            wanted+="snap_counts_$season.csv $base/snap_counts/snap_counts_$season.csv"$'\n'
            [[ "$season" == 2014 ]] && continue
            wanted+="play_by_play_$season.csv.gz $base/pbp/play_by_play_$season.csv.gz"$'\n'
            wanted+="injuries_$season.csv $base/injuries/injuries_$season.csv"$'\n'
            wanted+="roster_weekly_$season.csv $base/weekly_rosters/roster_weekly_$season.csv"$'\n'
        done
    fi
    missing="$(while read -r name url; do
        [[ -z "$name" || -s "$cache/$name" ]] && continue
        echo "$name" >&2
        printf '%s\n%s\n' "$cache/$name" "$url"
    done <<< "$wanted")"
    # GNU xargs runs once on empty input.
    [[ -z "$missing" ]] || printf '%s\n' "$missing" | xargs -n 2 -P 6 sh -c 'curl -fsSL --retry 3 -o "$0.part" "$1" && mv "$0.part" "$0"'
    export NFLVERSE_CACHE="$cache"
fi
if [[ "$stage" == calibration-v2 || "$stage" == calibration-v3 ]]; then
    # Attempt 2 of the trade calibration gate (docs/perf/trade-calibration.md): 2021-2025 weekly
    # rosters and injury reports, through production's AvailabilityRules.
    cache="$repo/.cache/nflverse"
    mkdir -p "$cache"
    base="https://github.com/nflverse/nflverse-data/releases/download"
    for season in $(seq 2021 2025); do
        for asset in "weekly_rosters/roster_weekly_$season.csv" "injuries/injuries_$season.csv"; do
            file="$cache/$(basename "$asset")"
            if [[ ! -s "$file" ]]; then
                echo "downloading $(basename "$asset") into the cache" >&2
                curl -fsSL --retry 3 -o "$file.part" "$base/$asset"
                mv "$file.part" "$file"
            fi
        done
    done
    export NFLVERSE_CACHE="$cache"
fi
if [[ "$stage" == v2-* || "$stage" == parity || "$stage" == availability ]]; then
    cache="$repo/.cache/nflverse"
    mkdir -p "$cache"
    base="https://github.com/nflverse/nflverse-data/releases/download"
    last=2026
    [[ "$stage" == v2-validate ]] && last=2024     # validation never even downloads later seasons
    [[ "$stage" == v2-diagnostic || "$stage" == parity ]] && last=2025
    for season in $(seq 2020 "$last"); do
        for asset in "stats_player/stats_player_week_$season.csv" "snap_counts/snap_counts_$season.csv"; do
            file="$cache/$(basename "$asset")"
            if [[ ! -s "$file" ]]; then
                echo "downloading $(basename "$asset") into the cache" >&2
                curl -fsSL --retry 3 -o "$file.part" "$base/$asset"
                mv "$file.part" "$file"
            fi
        done
    done
    if [[ "$stage" == availability ]]; then
        for asset in "weekly_rosters/roster_weekly_2025.csv" "injuries/injuries_2025.csv"; do
            file="$cache/$(basename "$asset")"
            if [[ ! -s "$file" ]]; then
                echo "downloading $(basename "$asset") into the cache" >&2
                curl -fsSL --retry 3 -o "$file.part" "$base/$asset"
                mv "$file.part" "$file"
            fi
        done
    fi
    export NFLVERSE_CACHE="$cache"
fi
if [[ -n "$frozen_commit" ]]; then
    since="$(git -C "$repo" log --format=%h "$frozen_commit"..HEAD -- \
        backend/src/test/java/com/fantasykai/projection scripts/backtest.sh | paste -sd ' ' -)"
    export BACKTEST_SINCE_FREEZE="${since:-none}"
fi

cd "$repo/backend"
./mvnw -q -B -DskipTests test-compile dependency:build-classpath \
    -Dmdep.outputFile=target/backtest.classpath -Dmdep.includeScope=test
"$JAVA_HOME/bin/java" -cp "target/test-classes:target/classes:$(cat target/backtest.classpath)" \
    com.fantasykai.projection.Backtest "$stage" "$frozen_commit"
