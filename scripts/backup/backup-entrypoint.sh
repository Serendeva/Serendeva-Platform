#!/usr/bin/env bash
# Container entrypoint. With arguments it runs them (for example `docker compose run --rm backup
# pg-restore-drill.sh`); without, it runs pg-backup.sh once a day at BACKUP_AT_UTC (HH:MM, default 04:30:
# after the 02:30 sweep, the 03:00 prune and the 03:30 account purge in apps/api/.../platform.schedule.ts)
# and logs one line per run. A failed run is logged and retried the next day; the healthcheck notices.
set -euo pipefail

if [ $# -gt 0 ]; then exec "$@"; fi

at=${BACKUP_AT_UTC:-04:30}
[[ "$at" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || { echo "BACKUP_AT_UTC must be HH:MM (UTC), got '$at'" >&2; exit 2; }
target=$((10#${BASH_REMATCH[1]} * 3600 + 10#${BASH_REMATCH[2]} * 60))

export BACKUP_STATE_DIR=${BACKUP_STATE_DIR:-/work}
[ -e "$BACKUP_STATE_DIR/first-start" ] || date +%s >"$BACKUP_STATE_DIR/first-start"

echo "backup scheduler: daily at $at UTC, retention ${BACKUP_RETENTION_DAYS:-30} days"
while :; do
  now=$(date +%s)
  wait=$(((target - now % 86400 + 86400) % 86400))
  sleep "$wait"
  rc=0
  /usr/local/bin/pg-backup.sh || rc=$?
  [ "$rc" -eq 0 ] || echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) backup ERROR run failed (exit $rc), next attempt tomorrow" >&2
  sleep 2 # never start twice in the same second
done
