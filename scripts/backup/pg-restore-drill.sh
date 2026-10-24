#!/usr/bin/env bash
# Restore drill: fetch a backup, verify its checksum, decrypt, restore it into a THROWAWAY database
# named restore_drill_*, sanity-check it, print a summary with timings, then always drop that database.
#
#   pg-restore-drill.sh [--backup serendeva-YYYYMMDDTHHMMSSZ.dump.enc] [--migrations-dir DIR]
#
#   Target server (libpq): PGHOST PGPORT PGUSER PGPASSWORD   (needs CREATEDB; use a scratch server, not production)
#   Same key and destination variables as pg-backup.sh. RESTORE_DRILL_DB overrides the generated database
#   name, but it must start with restore_drill_. --migrations-dir (packages/database/prisma/migrations of a
#   checkout) also checks that the backup is at the newest migration.
# Prints counts and names only, never row contents.
set -euo pipefail
LOG_TAG=drill
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

backup=""
migrations_dir=""
while [ $# -gt 0 ]; do
  case "$1" in
    --backup) backup=${2:?--backup needs a name}; shift 2 ;;
    --migrations-dir) migrations_dir=${2:?--migrations-dir needs a path}; shift 2 ;;
    *) fail "unknown argument: $1 (see the header of this script)" ;;
  esac
done

# The guard comes first: nothing is downloaded, decrypted or created for a name that is not a drill database.
drill_db=${RESTORE_DRILL_DB:-restore_drill_$(date -u +%Y%m%dt%H%M%S)_$RANDOM}
[[ "$drill_db" =~ ^restore_drill_[a-z0-9_]+$ ]] ||
  fail "refusing to restore into database '$drill_db': the name must match restore_drill_[a-z0-9_]+ (this script never touches a real database)"
[ "$drill_db" != "${PGDATABASE:-}" ] || fail "refusing: the drill database equals PGDATABASE"
[ -z "$backup" ] || [[ "$backup" =~ $BACKUP_NAME_RE ]] || fail "--backup must look like serendeva-YYYYMMDDTHHMMSSZ.dump.enc"
[ -z "$migrations_dir" ] || [ -d "$migrations_dir" ] || fail "--migrations-dir $migrations_dir is not a directory"

created=0
drop_drill_db() {
  if [ "$created" = 1 ]; then
    if dropdb --if-exists --force "$drill_db" 2>/dev/null; then log "dropped throwaway database $drill_db"; else log "WARNING could not drop $drill_db: drop it by hand" >&2; fi
    created=0
  fi
}
cleanup() { drop_drill_db; cleanup_tmp; }
trap cleanup EXIT

passphrase_args
dest_init
make_work_dir

t0=$SECONDS
if [ -z "$backup" ]; then
  backup=$(dest_list | head -n 1)
  [ -n "$backup" ] || fail "no complete backup found under $BACKUP_DEST/$BACKUP_PREFIX"
fi
dest_get "$backup" "$WORK/dump.enc" || fail "could not download $backup"
dest_get "$backup.sha256" "$WORK/dump.sha256" || fail "could not download $backup.sha256 (an object without its sidecar is not a complete backup)"
t_download=$((SECONDS - t0))

expected=$(cut -d' ' -f1 "$WORK/dump.sha256")
actual=$(sha256sum "$WORK/dump.enc" | cut -d' ' -f1)
[ "$expected" = "$actual" ] ||
  fail "CHECKSUM MISMATCH for $backup: the file is damaged or was tampered with. Nothing was decrypted or restored"

t1=$SECONDS
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "$PASS_ARG" -in "$WORK/dump.enc" -out "$WORK/dump" 2>/dev/null ||
  fail "decryption failed: wrong passphrase (or a damaged file). Nothing was restored"
# A custom-format dump starts with PGDMP. Wrong keys can slip through CBC padding, so check, not assume.
[ "$(head -c 5 "$WORK/dump")" = PGDMP ] || fail "decryption failed: wrong passphrase (the result is not a pg_dump archive). Nothing was restored"
t_decrypt=$((SECONDS - t1))

t2=$SECONDS
createdb "$drill_db" || fail "could not create $drill_db (the role needs CREATEDB)"
created=1
# Error text can quote a failing row, so it is kept in a file and only the first lines of the headline are shown.
if ! pg_restore --no-owner --no-acl --exit-on-error --jobs="${RESTORE_JOBS:-2}" --dbname="$drill_db" "$WORK/dump" 2>"$WORK/restore.err"; then
  grep '^pg_restore: error:' "$WORK/restore.err" | head -n 3 | cut -c1-200 >&2 || true
  fail "pg_restore failed (details withheld because they can contain row data; re-run pg_restore by hand to read them)"
fi
t_restore=$((SECONDS - t2))

q() { psql --no-psqlrc --quiet --tuples-only --no-align --dbname="$drill_db" --command "$1"; }
count() { # table -> number or "missing"
  if [ "$(q "select to_regclass('public.$1') is not null")" = t ]; then q "select count(*) from public.$1"; else echo missing; fi
}
users=$(count users)
garments=$(count garments)
migration_line="skipped (no --migrations-dir)"
migration_ok=1
if [ -n "$migrations_dir" ]; then
  # shellcheck disable=SC2012 # names are our own timestamped folders
  want=$(ls -1 "$migrations_dir" | { grep -E '^[0-9]{14}_[a-z0-9_]+$' || true; } | sort | tail -n 1)
  have=missing
  if [ "$(q "select to_regclass('public._prisma_migrations') is not null")" = t ]; then
    have=$(q "select migration_name from public._prisma_migrations order by migration_name desc limit 1")
  fi
  if [ "$have" = "$want" ]; then migration_line="ok, latest $have"; else migration_line="MISMATCH backup=$have checkout=$want"; migration_ok=0; fi
fi
total=$((SECONDS - t0))

printf '\n===== restore drill =====\n'
printf 'backup            %s\n' "$backup"
printf 'database          %s (throwaway)\n' "$drill_db"
printf 'download          %ss\n' "$t_download"
printf 'checksum          ok\n'
printf 'decrypt           %ss\n' "$t_decrypt"
printf 'pg_restore        %ss\n' "$t_restore"
printf 'total             %ss (RTO target: under 3600 s)\n' "$total"
printf 'row counts        users=%s garments=%s\n' "$users" "$garments"
printf 'migrations        %s\n' "$migration_line"
printf 'REMINDER          set ORPHAN_SWEEP_MODE=off before a real restore (docs/DEPLOYMENT.md "Restoring")\n'
printf '=========================\n'

drop_drill_db
[ "$migration_ok" = 1 ] || fail "the backup is not at the newest migration of this checkout"
[ "$total" -lt 3600 ] || fail "restore took $total s: over the 1 h RTO target"
log "ok"
