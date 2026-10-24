#!/usr/bin/env bash
# Shared helpers for the backup scripts (sourced, never run). The caller sets `set -euo pipefail` and a
# `trap`. Runs on the Alpine backup image (bash + busybox tools) and on a developer machine.
# Nothing here prints a secret: the passphrase is handed to openssl through `-pass env:` / `-pass file:`,
# the database password through PGPASSWORD, the R2 keys through AWS_* variables.

log() { printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${LOG_TAG:-backup}" "$*"; }
fail() { log "ERROR $*" >&2; exit "${2:-1}"; }

# Every backup object lives under this key prefix inside BACKUP_DEST.
BACKUP_PREFIX=pg
BACKUP_NAME_RE='^serendeva-[0-9]{8}T[0-9]{6}Z\.dump\.enc$'

# Private scratch directory (mode 700), removed by the caller's trap through `cleanup_tmp`.
make_work_dir() {
  umask 077
  base=${BACKUP_TMPDIR:-${TMPDIR:-/tmp}}
  [ -d "$base" ] || fail "BACKUP_TMPDIR $base is not a directory"
  WORK=$(mktemp -d "$base/pg-backup.XXXXXX") || fail "cannot create a scratch directory in $base"
}
cleanup_tmp() { [ -z "${WORK:-}" ] || rm -rf "$WORK"; }

# Chooses how openssl reads the passphrase (sets PASS_ARG for the caller); fails when neither source is set.
# shellcheck disable=SC2034
passphrase_args() {
  if [ -n "${BACKUP_PASSPHRASE_FILE:-}" ]; then
    [ -r "$BACKUP_PASSPHRASE_FILE" ] || fail "BACKUP_PASSPHRASE_FILE is not a readable file"
    [ -s "$BACKUP_PASSPHRASE_FILE" ] || fail "BACKUP_PASSPHRASE_FILE is empty"
    PASS_ARG="file:$BACKUP_PASSPHRASE_FILE"
  elif [ -n "${BACKUP_PASSPHRASE:-}" ]; then
    export BACKUP_PASSPHRASE
    PASS_ARG="env:BACKUP_PASSPHRASE"
  else
    fail "set BACKUP_PASSPHRASE_FILE (a file path) or BACKUP_PASSPHRASE"
  fi
}

# --- destination: file:///dir (tests, local runs) or s3://bucket/prefix (Cloudflare R2) -----------
dest_init() {
  [ -n "${BACKUP_DEST:-}" ] || fail "BACKUP_DEST is not set (file:///dir or s3://bucket/prefix)"
  case "$BACKUP_DEST" in
    file://*)
      DEST_KIND="file"
      DEST_DIR=${BACKUP_DEST#file://}/$BACKUP_PREFIX
      mkdir -p "$DEST_DIR"
      ;;
    s3://*)
      DEST_KIND=s3
      DEST_URL=${BACKUP_DEST%/}/$BACKUP_PREFIX
      [ -n "${R2_ENDPOINT:-}" ] || fail "R2_ENDPOINT is not set"
      [ -n "${R2_ACCESS_KEY_ID:-}" ] && [ -n "${R2_SECRET_ACCESS_KEY:-}" ] ||
        fail "R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY must be set"
      export AWS_ACCESS_KEY_ID=$R2_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY=$R2_SECRET_ACCESS_KEY
      export AWS_DEFAULT_REGION=auto
      # R2 rejects the optional checksum headers that newer AWS CLI versions add by default.
      export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
      ;;
    *) fail "BACKUP_DEST must start with file:// or s3://" ;;
  esac
}

aws_r2() { aws --endpoint-url "$R2_ENDPOINT" "$@"; }

dest_put() { # local-file object-name
  if [ "$DEST_KIND" = file ]; then
    cp "$1" "$DEST_DIR/$2.part" && mv "$DEST_DIR/$2.part" "$DEST_DIR/$2"
  else
    aws_r2 s3 cp --only-show-errors "$1" "$DEST_URL/$2"
  fi
}
dest_get() { # object-name local-file
  if [ "$DEST_KIND" = file ]; then cp "$DEST_DIR/$1" "$2"; else aws_r2 s3 cp --only-show-errors "$DEST_URL/$1" "$2"; fi
}
dest_rm() { # object-name
  if [ "$DEST_KIND" = file ]; then rm -f "$DEST_DIR/$1"; else aws_r2 s3 rm --only-show-errors "$DEST_URL/$1"; fi
}
# Names of complete backups (an object with a .sha256 sidecar), newest first.
dest_list() {
  local listing
  if [ "$DEST_KIND" = file ]; then
    listing=$(ls -1 "$DEST_DIR") || fail "cannot list $DEST_DIR"
  else
    listing=$(aws_r2 s3 ls "$DEST_URL/" | awk '{print $NF}') || fail "cannot list the backup bucket"
  fi
  printf '%s\n' "$listing" | sed -n 's/\.sha256$//p' | { grep -E "$BACKUP_NAME_RE" || true; } | sort -r
}
