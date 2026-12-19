#!/usr/bin/env bash
# Tests for pg-backup.sh and pg-restore-drill.sh against a THROWAWAY database on a real Postgres.
#
#   scripts/backup/test-backup-restore.sh
#
# Needs pg_dump/pg_restore/psql/openssl on PATH and a server whose role can CREATE DATABASE. The defaults are
# the dev/CI service (localhost:5432, serendeva/serendeva); override with PGHOST/PGPORT/PGUSER/PGPASSWORD.
# It only ever creates and drops databases named backup_test_src_* and restore_drill_*; it never reads or
# writes `serendeva` or `serendeva_test`. BACKUP_SCRIPTS_DIR points it at another copy of the scripts.
set -euo pipefail

SCRIPTS=${BACKUP_SCRIPTS_DIR:-$(cd "$(dirname "$0")" && pwd)}
export PGHOST=${PGHOST:-localhost} PGPORT=${PGPORT:-5432} PGUSER=${PGUSER:-serendeva} PGPASSWORD=${PGPASSWORD:-serendeva}

T=$(mktemp -d)
SUFFIX=$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')
SRC=backup_test_src_$SUFFIX
EMPTY=backup_test_src_empty_$SUFFIX
PASS=test-passphrase-$SUFFIX
EMAIL=marker-user@plaintext-marker.example
FAILED=0
CASES=0

sql() { psql --no-psqlrc --quiet --tuples-only --no-align --dbname="$1" --command "$2"; }
drill_dbs() { sql postgres "select datname from pg_database where datname like 'restore_drill_%' order by 1"; }
cleanup() {
  for db in "$SRC" "$EMPTY"; do dropdb --if-exists --force "$db" 2>/dev/null || true; done
  rm -rf "$T"
}
trap cleanup EXIT

check() { # description, then a command that must succeed
  local what=$1
  shift
  CASES=$((CASES + 1))
  if "$@" >/dev/null 2>&1; then echo "  ok   $what"; else echo "  FAIL $what"; FAILED=$((FAILED + 1)); fi
}
absent() { ! "$@"; }
has() { grep -q -- "$1" <<<"$OUT"; }
lacks() { ! grep -q -- "$1" <<<"$OUT"; }
# run <script> [args...] with the common environment; sets OUT and RC, never aborts the test run
run() {
  local script=$1
  shift
  set +e
  OUT=$(env BACKUP_DEST="file://$DEST" PGDATABASE="${USE_DB:-$SRC}" BACKUP_PASSPHRASE="${PASSPHRASE:-$PASS}" \
    BACKUP_TMPDIR="$WORKDIR" "${EXTRA_ENV[@]}" bash "$SCRIPTS/$script" "$@" 2>&1)
  RC=$?
  set -e
}
fresh() { # new destination + work directory for one case
  DEST=$(mktemp -d "$T/dest.XXXX")
  WORKDIR=$(mktemp -d "$T/work.XXXX")
  EXTRA_ENV=(BACKUP_UNUSED=1)
  USE_DB=$SRC
  PASSPHRASE=$PASS
}
# Backup object names / sidecar names / entry count in the case's destination (globs, no parsing of ls).
objects() { local f n=0; for f in "$DEST"/pg/*.dump.enc; do [ -e "$f" ] && n=$((n + 1)); done; echo "$n"; }
sidecars() { local f n=0; for f in "$DEST"/pg/*.sha256; do [ -e "$f" ] && n=$((n + 1)); done; echo "$n"; }
entries() { find "$DEST/pg" -mindepth 1 -maxdepth 1 2>/dev/null | wc -l; }
seed_old() { # <days-ago>... : fake complete backups, named by their date
  local d stamp
  for d in "$@"; do
    stamp=$(date -u -d "@$(($(date +%s) - d * 86400))" +%Y%m%dT%H%M%SZ)
    mkdir -p "$DEST/pg"
    echo old >"$DEST/pg/serendeva-$stamp.dump.enc"
    echo old >"$DEST/pg/serendeva-$stamp.dump.enc.sha256"
  done
}
newest() { local f last=""; for f in "$DEST"/pg/*.dump.enc; do last=$(basename "$f"); done; echo "$last"; } # globs sort by name

echo "Preparing throwaway databases $SRC and $EMPTY"
BASELINE_DRILLS=$(drill_dbs)
createdb "$SRC"
createdb "$EMPTY"
sql "$SRC" "
  create table users (id serial primary key, email text);
  create table garments (id serial primary key, name text);
  create table plaintext_marker_table (id int);
  create table _prisma_migrations (migration_name text, finished_at timestamptz);
  insert into users (email) select 'u' || g || '$EMAIL' from generate_series(1, 7) g;
  insert into garments (name) select md5(random()::text) || md5(random()::text) from generate_series(1, 2000);
  insert into _prisma_migrations values ('20260101000000_init', now()), ('20260202000000_later', now());"
MIGRATIONS=$T/migrations
mkdir -p "$MIGRATIONS/20260101000000_init" "$MIGRATIONS/20260202000000_later"
touch "$MIGRATIONS/migration_lock.toml"
printf '%s\n' "$PASS" >"$T/passfile"
chmod 600 "$T/passfile"

echo "backup: file destination, encryption, checksum, cleanup"
fresh
run pg-backup.sh
check "backup exits 0" test "$RC" -eq 0
FILE=$DEST/pg/$(newest)
check "object name is serendeva-<UTC stamp>.dump.enc" grep -Eq '^serendeva-[0-9]{8}T[0-9]{6}Z\.dump\.enc$' <<<"$(basename "$FILE")"
check "sidecar exists and holds the sha256 of the encrypted file" test "$(cut -d' ' -f1 "$FILE.sha256")" = "$(sha256sum "$FILE" | cut -d' ' -f1)"
check "control: a plain dump does show the marker table in clear" bash -c "pg_dump -Fc -Z0 '$SRC' | grep -aq plaintext_marker_table"
check "the encrypted file does not contain the marker" absent grep -aq plaintext_marker_table "$FILE"
check "pg_restore cannot read the raw file" absent pg_restore --list "$FILE"
check "the file is an openssl salted container" test "$(head -c 8 "$FILE")" = Salted__
check "no temp files are left behind" test -z "$(ls -A "$WORKDIR")"
check "the log never prints the passphrase or the db password" lacks "$PASS"
check "the log has one summary line" test "$(grep -c ' ok name=' <<<"$OUT")" -eq 1
GOOD_DEST=$DEST

echo "restore drill: counts, migrations, cleanup, reminder"
EXTRA_ENV=(BACKUP_PASSPHRASE_FILE="$T/passfile" BACKUP_PASSPHRASE=)
run pg-restore-drill.sh --migrations-dir "$MIGRATIONS"
check "drill exits 0 (key read from BACKUP_PASSPHRASE_FILE)" test "$RC" -eq 0
check "drill reports users=7" has "users=7 garments=2000"
check "drill reports the newest migration as ok" has "ok, latest 20260202000000_later"
check "drill prints the ORPHAN_SWEEP_MODE=off reminder" has "ORPHAN_SWEEP_MODE=off"
check "drill prints timings" has "pg_restore        [0-9]*s"
check "drill never prints row contents" lacks "plaintext-marker.example"
check "the throwaway database is dropped" test "$(drill_dbs)" = "$BASELINE_DRILLS"
check "no temp files are left behind by the drill" test -z "$(ls -A "$WORKDIR")"
mkdir "$MIGRATIONS/20260303000000_newer"
run pg-restore-drill.sh --migrations-dir "$MIGRATIONS"
check "a backup behind the checkout's newest migration fails the drill" test "$RC" -ne 0
check "... and says MISMATCH" has "MISMATCH"
check "... and still drops the database" test "$(drill_dbs)" = "$BASELINE_DRILLS"
rmdir "$MIGRATIONS/20260303000000_newer"

echo "integrity: tampered file"
DEST=$GOOD_DEST
# Change the byte at offset 100 to a DIFFERENT value. Writing a fixed 'X' left the file untouched about once in
# 256 runs (the dump is random ciphertext, a new salt every run), the drill then rightly passed, and this case failed.
tampered_file="$GOOD_DEST/pg/$(newest)"
original_byte=$(dd if="$tampered_file" bs=1 skip=100 count=1 2>/dev/null | od -An -tu1 | tr -d ' ')
printf "$(printf '\\%03o' $(((original_byte + 1) % 256)))" | dd of="$tampered_file" bs=1 seek=100 conv=notrunc 2>/dev/null
DEST=$GOOD_DEST
EXTRA_ENV=(BACKUP_UNUSED=1)
run pg-restore-drill.sh
check "tampered backup: drill fails" test "$RC" -ne 0
check "... with a checksum message" has "CHECKSUM MISMATCH"
check "... before any database is created or restored" lacks "pg_restore"
check "... and no drill database exists" test "$(drill_dbs)" = "$BASELINE_DRILLS"

echo "integrity: wrong passphrase"
fresh
run pg-backup.sh
PASSPHRASE=not-the-right-passphrase
run pg-restore-drill.sh
check "wrong passphrase: drill fails" test "$RC" -ne 0
check "... with a clear message" has "wrong passphrase"
check "... and no drill database exists" test "$(drill_dbs)" = "$BASELINE_DRILLS"
check "the wrong passphrase is not echoed" lacks "not-the-right-passphrase"

echo "a restore that fails still drops the throwaway database"
fresh
junk=$(printf 'PGDMP%s' "$(head -c 3000 /dev/zero | tr '\0' 'j')")
printf '%s' "$junk" | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "pass:$PASS" -out "$DEST/pg-junk.enc"
mkdir "$DEST/pg"
mv "$DEST/pg-junk.enc" "$DEST/pg/serendeva-20990101T000000Z.dump.enc"
echo "$(sha256sum "$DEST/pg/serendeva-20990101T000000Z.dump.enc" | cut -d' ' -f1)  serendeva-20990101T000000Z.dump.enc" >"$DEST/pg/serendeva-20990101T000000Z.dump.enc.sha256"
run pg-restore-drill.sh
check "a dump that decrypts but cannot be restored fails the drill" test "$RC" -ne 0
check "... says pg_restore failed" has "pg_restore failed"
check "... and the throwaway database is dropped anyway" test "$(drill_dbs)" = "$BASELINE_DRILLS"

N2=serendeva-20990102T000000Z.dump.enc
head -c 3000 /dev/zero | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "pass:$PASS" -out "$DEST/pg/$N2"
echo "$(sha256sum "$DEST/pg/$N2" | cut -d' ' -f1)  $N2" >"$DEST/pg/$N2.sha256"
run pg-restore-drill.sh
check "a decrypted result that is not a pg_dump archive is rejected" has "not a pg_dump archive"
check "... before any database is created" test "$(drill_dbs)" = "$BASELINE_DRILLS"

echo "named backup and missing key"
fresh
run pg-backup.sh
PASSPHRASE=$PASS
run pg-restore-drill.sh --backup "$(newest)"
check "--backup <name> restores that backup" test "$RC" -eq 0
run pg-restore-drill.sh --backup serendeva-20200101T000000Z.dump.enc
check "an unknown backup name fails" test "$RC" -ne 0
EXTRA_ENV=(BACKUP_PASSPHRASE= )
PASSPHRASE=
run pg-backup.sh
check "no passphrase: backup refuses to run" test "$RC" -ne 0
check "... and says which variables to set" has "BACKUP_PASSPHRASE_FILE"

echo "sanity floor: tiny dump"
fresh
USE_DB=$EMPTY
run pg-backup.sh
check "an almost empty dump is refused" test "$RC" -ne 0
check "... naming the floor" has "BACKUP_MIN_BYTES"
check "... and nothing was uploaded" test "$(entries)" -eq 0
check "... and no temp files remain" test -z "$(ls -A "$WORKDIR")"
USE_DB=backup_test_no_such_db_$SUFFIX
run pg-backup.sh
check "a failing pg_dump uploads nothing and fails" bash -c "test $RC -ne 0 && test \"\$(find '$DEST/pg' -mindepth 1 | wc -l)\" -eq 0"

echo "retention"
fresh
seed_old 90 80 70 60 50 2
run pg-backup.sh
check "old backups beyond the newest three are deleted" test "$(objects)" -eq 3
NEW=$(sed -n 's/.* ok name=\([^ ]*\) .*/\1/p' <<<"$OUT")
check "the new backup survived" test -f "$DEST/pg/$NEW"
check "the 2-day-old backup (inside the window) survived" test "$(objects)" -eq 3
check "sidecars of deleted backups are gone too" test "$(sidecars)" -eq 3
fresh
seed_old 90
run pg-backup.sh
check "with fewer than three newer backups nothing is deleted" test "$(objects)" -eq 2
fresh
seed_old 90 80 70 60
EXTRA_ENV=(BACKUP_RETENTION_DAYS=0)
run pg-backup.sh
NEW=$(sed -n 's/.* ok name=\([^ ]*\) .*/\1/p' <<<"$OUT")
check "retention 0 days keeps the newest three" test "$(objects)" -eq 3
check "... and the new backup is one of them, with its sidecar" test -f "$DEST/pg/$NEW" -a -f "$DEST/pg/$NEW.sha256"

echo "guard: only restore_drill_* databases"
fresh
run pg-backup.sh
before=$(sql "$SRC" "select count(*) from users")
EXTRA_ENV=(RESTORE_DRILL_DB="$SRC")
run pg-restore-drill.sh
check "a target that is not restore_drill_* is refused" test "$RC" -ne 0
check "... with a message" has "restore_drill_"
check "... and the source database is untouched" test "$(sql "$SRC" "select count(*) from users")" = "$before"
NOTDRILL=backup_test_notdrill_$SUFFIX
EXTRA_ENV=(RESTORE_DRILL_DB="$NOTDRILL")
run pg-restore-drill.sh
check "a fresh name without the prefix is refused and never created" bash -c "test $RC -ne 0 && test -z \"\$(psql -Atqc \"select 1 from pg_database where datname='$NOTDRILL'\" postgres)\""
EXTRA_ENV=(RESTORE_DRILL_DB="restore_drill_x; drop database postgres")
run pg-restore-drill.sh
check "a name with SQL metacharacters is refused" test "$RC" -ne 0
EXTRA_ENV=(PGDATABASE=restore_drill_same RESTORE_DRILL_DB=restore_drill_same)
run pg-restore-drill.sh
check "a drill database equal to PGDATABASE is refused" test "$RC" -ne 0

echo "s3 destination through the aws CLI (stubbed): endpoint, key mapping, no secret in arguments"
mkdir -p "$T/bin" "$T/s3"
cat >"$T/bin/aws" <<'STUB'
#!/usr/bin/env bash
# Test double for `aws`: s3://bucket/key -> $FAKE_S3/bucket/key; records its arguments and credentials env.
echo "$*" >>"$FAKE_S3/calls.log"
echo "KEY=$AWS_ACCESS_KEY_ID REGION=$AWS_DEFAULT_REGION" >>"$FAKE_S3/env.log"
[ "$1" = --endpoint-url ] && shift 2
[ "$1" = s3 ] || exit 2
shift
cmd=$1
shift
map() { echo "$FAKE_S3/${1#s3://}"; }
args=()
for a in "$@"; do [[ "$a" == --* ]] || args+=("$a"); done
case "$cmd" in
  cp) if [[ "${args[1]}" == s3://* ]]; then mkdir -p "$(dirname "$(map "${args[1]}")")" && cp "${args[0]}" "$(map "${args[1]}")"; else cp "$(map "${args[0]}")" "${args[1]}"; fi ;;
  ls) for f in "$(map "${args[0]}")"*; do [ -e "$f" ] && echo "2026-01-01 00:00:00 1 $(basename "$f")"; done; exit 0 ;;
  rm) rm -f "$(map "${args[0]}")" ;;
esac
STUB
chmod +x "$T/bin/aws"
fresh
S3_ENV=(PATH="$T/bin:$PATH" FAKE_S3="$T/s3" R2_ENDPOINT=https://acct.r2.example R2_ACCESS_KEY_ID=AKIATESTKEY R2_SECRET_ACCESS_KEY=SECRETVALUE123)
EXTRA_ENV=("${S3_ENV[@]}")
set +e
OUT=$(env BACKUP_DEST=s3://bkt/pfx PGDATABASE="$SRC" BACKUP_PASSPHRASE="$PASS" BACKUP_TMPDIR="$WORKDIR" "${S3_ENV[@]}" bash "$SCRIPTS/pg-backup.sh" 2>&1)
RC=$?
set -e
check "s3 backup exits 0" test "$RC" -eq 0
check "object and sidecar landed under bucket/prefix/pg/" test "$(find "$T/s3/bkt/pfx/pg" -type f | wc -l)" -eq 2
check "every aws call carried --endpoint-url" test "$(grep -vc '^--endpoint-url https://acct.r2.example ' "$T/s3/calls.log")" -eq 0
check "the secret never appears in aws arguments or output" bash -c "! grep -q SECRETVALUE123 '$T/s3/calls.log' && ! grep -q SECRETVALUE123 <<<\"\$1\"" _ "$OUT"
check "R2_* credentials were mapped to AWS_* with region auto" grep -q 'KEY=AKIATESTKEY REGION=auto' "$T/s3/env.log"
set +e
OUT=$(env BACKUP_DEST=s3://bkt/pfx PGDATABASE="restore_drill_unused" RESTORE_DRILL_DB="restore_drill_s3_$SUFFIX" BACKUP_PASSPHRASE="$PASS" BACKUP_TMPDIR="$WORKDIR" "${S3_ENV[@]}" bash "$SCRIPTS/pg-restore-drill.sh" 2>&1)
RC=$?
set -e
check "the drill restores from the s3 destination" bash -c "test $RC -eq 0 && grep -q 'users=7' <<<\"\$1\"" _ "$OUT"
env BACKUP_DEST=s3://bkt/pfx PGDATABASE=x BACKUP_PASSPHRASE=x R2_ENDPOINT= bash "$SCRIPTS/pg-backup.sh" >/dev/null 2>&1 && S3_NOEP=0 || S3_NOEP=1
check "an s3 destination without R2_ENDPOINT fails early" test "$S3_NOEP" -eq 1
check "no drill database is left" test "$(drill_dbs)" = "$BASELINE_DRILLS"

echo
if [ "$FAILED" -eq 0 ]; then echo "PASS: $CASES checks"; else echo "FAILED: $FAILED of $CASES checks"; exit 1; fi
