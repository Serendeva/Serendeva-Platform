#!/usr/bin/env bash
# Nightly Postgres backup: pg_dump (custom format) -> AES-256 -> BACKUP_DEST, plus a sha256 sidecar.
# AGENTS/OPERATIONS_AND_RELIABILITY.md §10, docs/DEPLOYMENT.md "Backups".
#
#   Database (libpq): PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE      (the password is never printed)
#   Key:              BACKUP_PASSPHRASE_FILE (path) or BACKUP_PASSPHRASE
#   Destination:      BACKUP_DEST = s3://bucket/prefix  (R2: R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)
#                                 | file:///some/dir    (tests and local runs)
#   Optional:         BACKUP_RETENTION_DAYS (30)  BACKUP_MIN_BYTES (10240)  BACKUP_STATE_DIR  BACKUP_TMPDIR
set -euo pipefail
LOG_TAG=backup
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-30}
MIN_BYTES=${BACKUP_MIN_BYTES:-10240}
KEEP_NEWEST=3 # retention never goes below this many backups, however old they are
case "$RETENTION_DAYS$MIN_BYTES" in *[!0-9]*) fail "BACKUP_RETENTION_DAYS and BACKUP_MIN_BYTES must be whole numbers" ;; esac

trap cleanup_tmp EXIT
passphrase_args
dest_init
make_work_dir

started=$(date +%s)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
name="serendeva-$stamp.dump.enc"
enc="$WORK/$name"

# The dump is encrypted while it streams: no plaintext copy ever touches the disk.
pg_dump --format=custom --no-owner --no-acl |
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "$PASS_ARG" -out "$enc" ||
  fail "pg_dump or encryption failed; nothing was uploaded"

size=$(wc -c <"$enc" | tr -d ' ')
[ "$size" -ge "$MIN_BYTES" ] ||
  fail "the encrypted dump is $size bytes, below the BACKUP_MIN_BYTES floor of $MIN_BYTES: refusing to upload; check the database name and permissions"

# Checksum of the ENCRYPTED file: a restore verifies it before it decrypts anything.
sha=$(sha256sum "$enc" | cut -d' ' -f1)
printf '%s  %s\n' "$sha" "$name" >"$WORK/$name.sha256"

# Object first, sidecar last: a backup only counts as complete once its sidecar exists.
dest_put "$enc" "$name" || fail "upload of $name failed"
dest_put "$WORK/$name.sha256" "$name.sha256" || fail "upload of $name.sha256 failed"

if [ -n "${BACKUP_STATE_DIR:-}" ]; then
  date +%s >"$BACKUP_STATE_DIR/last-success.tmp" && mv "$BACKUP_STATE_DIR/last-success.tmp" "$BACKUP_STATE_DIR/last-success"
fi
log "ok name=$name bytes=$size seconds=$(($(date +%s) - started)) dest=${BACKUP_DEST%%://*}"

# Retention: newest first; an object is deleted only if it is older than the cutoff AND at least
# KEEP_NEWEST backups are newer than it. The one just made is never a candidate.
cutoff=$(date -u -d "@$(($(date +%s) - RETENTION_DAYS * 86400))" +%Y%m%dT%H%M%SZ)
listing=$(dest_list) # a failed listing stops here instead of skipping retention silently
rank=0
deleted=0
while IFS= read -r old; do
  rank=$((rank + 1))
  [ "$rank" -gt "$KEEP_NEWEST" ] || continue
  [ "$old" != "$name" ] || continue
  stamp_old=${old#serendeva-}
  stamp_old=${stamp_old%%.*}
  [[ "$stamp_old" < "$cutoff" ]] || continue
  # Sidecar first: from that moment the backup no longer counts as complete.
  if ! dest_rm "$old.sha256" || ! dest_rm "$old"; then fail "retention could not delete $old (the new backup is safe)" 4; fi
  deleted=$((deleted + 1))
done <<<"$listing"
[ "$deleted" -eq 0 ] || log "retention removed $deleted backup(s) older than $RETENTION_DAYS days"
