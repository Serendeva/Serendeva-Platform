#!/bin/sh
# Healthy while the last successful backup (or, before the first one, the container start) is under 26 h old.
set -eu
dir=${BACKUP_STATE_DIR:-/work}
ref=$(cat "$dir/last-success" 2>/dev/null || cat "$dir/first-start" 2>/dev/null) || exit 1
[ $(($(date +%s) - ref)) -lt 93600 ]
