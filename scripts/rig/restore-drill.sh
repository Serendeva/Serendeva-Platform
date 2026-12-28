#!/usr/bin/env bash
# Restore drill on the local rig (BL-068; docs/DEPLOYMENT.md "Restore drill"). Run it as `pnpm rig:restore-drill`
# after `pnpm rig:up` (or at least `postgres`, `s3` and `migrate`).
#
# It does what the card asks, with the rig's own pieces instead of a server and Cloudflare R2:
#   1. counts what is in the rig database (the live counts the restore is compared with);
#   2. makes a real backup with the production image and script (`pg-backup.sh`: pg_dump, AES-256 encryption,
#      upload with a checksum sidecar) into a bucket of the rig's S3 server;
#   3. starts a brand-new, empty Postgres (it stands for "the database is gone") and restores the newest backup
#      into it with the production drill (`pg-restore-drill.sh`: download, checksum, decrypt, pg_restore, migration
#      check, counts), timing every phase;
#   4. compares the restored counts with the live ones and prints one summary.
#
# Size: with `DRILL_SEED_USERS=2000 DRILL_SEED_GARMENTS=50 pnpm rig:restore-drill` the script first adds that many
# synthetic users and garments per user (ids start with `drill-`, emails end in `.invalid`), measures with them in the
# database, and deletes them again on exit, so the rig database ends as it began. Without it the drill runs on
# whatever the rig holds, which is very little.
#
# What this does NOT prove: Cloudflare R2 (the rig's S3 server stands in for it), a separate server (everything runs
# on this one machine), or anything about a real network. Say so wherever a number from this script is quoted.
# Nothing the script prints contains the passphrase, a password or a row; the passphrase is generated for each run
# and kept in a mode-600 temporary file.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
rig_dir="${repo_root}/docker/rig"
shared_env="${rig_dir}/rig.env"
project="serendeva-rig"
network="${project}_default"
bucket="serendeva-backup"
image="serendeva-backup:rig"
scratch="serendeva-restore-drill-pg"
compose=(docker compose -f "${rig_dir}/docker-compose.rig.yml" --env-file "${shared_env}" -p "${project}")

fail() { echo "restore-drill: $*" >&2; exit 1; }
step() { echo "- $*"; }
ms_now() { date +%s%3N; }

command -v docker >/dev/null || fail "docker is not installed"
[ -f "${shared_env}" ] || fail "docker/rig/rig.env is missing: run pnpm rig:up once first"
env_value() { grep -E "^$1=" "${shared_env}" | head -n 1 | cut -d= -f2-; }
pg_password="$(env_value POSTGRES_PASSWORD)"
s3_user="$(env_value S3_ROOT_USER)"
s3_password="$(env_value S3_ROOT_PASSWORD)"
[ -n "${pg_password}" ] && [ -n "${s3_user}" ] && [ -n "${s3_password}" ] || fail "rig.env lacks the postgres or S3 root settings"
for service in postgres s3; do
  [ "$("${compose[@]}" ps "${service}" --format '{{.Health}}' 2>/dev/null)" = healthy ] ||
    fail "the rig's ${service} is not running: run pnpm rig:up first"
done

# The container runs as an unprivileged user (uid 10001), so the key file must be readable by it. The passphrase is
# made for this run only, lives in a directory only this user can enter, and is removed on exit.
key_dir="$(mktemp -d)"
key_file="${key_dir}/key"
openssl rand -hex 32 >"${key_file}"
chmod 644 "${key_file}"
seed_users="${DRILL_SEED_USERS:-0}"
seed_garments="${DRILL_SEED_GARMENTS:-50}"
[[ "${seed_users}" =~ ^[0-9]+$ && "${seed_garments}" =~ ^[0-9]+$ ]] || fail "DRILL_SEED_USERS and DRILL_SEED_GARMENTS must be whole numbers"

psql_live() { "${compose[@]}" exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atq -v ON_ERROR_STOP=1' <<<"$1"; }
remove_seed() {
  psql_live "delete from garments where id like 'drill-g-%'; delete from users where id like 'drill-u-%';" >/dev/null 2>&1 ||
    echo "restore-drill: WARNING could not remove the synthetic rows: delete users/garments whose id starts with drill- by hand" >&2
}
cleanup() {
  docker rm -f "${scratch}" >/dev/null 2>&1 || true
  rm -rf "${key_dir}"
  [ "${seed_users}" = 0 ] || remove_seed
}
trap cleanup EXIT

if [ "${seed_users}" != 0 ]; then
  step "adding ${seed_users} synthetic users with ${seed_garments} garments each (removed again at the end)"
  psql_live "insert into users (id, email, \"firstName\", \"lastName\", \"updatedAt\")
    select 'drill-u-' || n, 'drill-u-' || n || '@drill.invalid', 'Drill', 'User ' || n, now() from generate_series(1, ${seed_users}) n;
  insert into garments (id, \"userId\", status, name, category, season, \"primaryColor\", \"colorPalette\", \"originalImageKey\",
                        \"processedImageKey\", \"thumbnailKey\", tags, \"createdAt\", \"updatedAt\")
    select 'drill-g-' || u || '-' || g, 'drill-u-' || u, 'READY', 'Drill garment ' || g,
           (array['TOP','BOTTOM','DRESS','OUTERWEAR','FOOTWEAR','ACCESSORY'])[1 + g % 6]::\"GarmentCategory\",
           array['ALL_SEASON']::\"Season\"[], '#334455', array['#334455'],
           'users/drill-u-' || u || '/garments/g' || g || '/original.png', 'users/drill-u-' || u || '/garments/g' || g || '/processed.png',
           'users/drill-u-' || u || '/garments/g' || g || '/thumb.webp', array[]::text[], now(), now()
    from generate_series(1, ${seed_users}) u, generate_series(1, ${seed_garments}) g;" >/dev/null
fi

step "counting what is in the rig database now"
IFS='|' read -r live_users live_garments live_size <<<"$(psql_live "select (select count(*) from users), (select count(*) from garments), pg_size_pretty(pg_database_size(current_database()))")"
live_migration="$(psql_live "select migration_name from _prisma_migrations order by migration_name desc limit 1")"
newest_migration="$(ls -1 "${repo_root}/packages/database/prisma/migrations" | grep -E '^[0-9]{14}_[a-z0-9_]+$' | sort | tail -n 1)"
[ "${live_migration}" = "${newest_migration}" ] ||
  fail "the rig database is at ${live_migration} but this checkout is at ${newest_migration}: run the migrate service (docker compose ... up --build migrate)"
echo "  live: users=${live_users} garments=${live_garments} size=${live_size} migration=${live_migration}"

step "building the production backup image (docker/backup.Dockerfile)"
docker build -q -f "${repo_root}/docker/backup.Dockerfile" -t "${image}" "${repo_root}" >/dev/null

backup_run() { # extra docker args..., then the command to run in the image
  docker run --rm --network "${network}" \
    -e R2_ENDPOINT=http://s3:9000 -e R2_ACCESS_KEY_ID="${s3_user}" -e R2_SECRET_ACCESS_KEY="${s3_password}" \
    -e BACKUP_DEST="s3://${bucket}" -v "${key_file}:/key:ro" -e BACKUP_PASSPHRASE_FILE=/key "$@"
}

step "making sure the backup bucket exists on the rig's S3 server"
docker run --rm --network "${network}" --entrypoint sh \
  -e AWS_ACCESS_KEY_ID="${s3_user}" -e AWS_SECRET_ACCESS_KEY="${s3_password}" -e AWS_DEFAULT_REGION=us-east-1 \
  -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required "${image}" \
  -c 'aws --endpoint-url http://s3:9000 s3 ls "s3://'"${bucket}"'" >/dev/null 2>&1 || aws --endpoint-url http://s3:9000 s3 mb "s3://'"${bucket}"'" >/dev/null'

step "backing up the rig database with pg-backup.sh (dump, encrypt, upload)"
t0="$(ms_now)"
backup_out="$(backup_run -e PGHOST=postgres -e PGUSER=serendeva -e PGPASSWORD="${pg_password}" -e PGDATABASE=serendeva \
  -e BACKUP_MIN_BYTES=1024 "${image}" pg-backup.sh 2>&1)" || true
t_backup_ms=$(($(ms_now) - t0))
backup_line="$(grep -E ' ok name=' <<<"${backup_out}" | tail -n 1 || true)"
[ -n "${backup_line}" ] || { tail -n 6 <<<"${backup_out}" >&2; fail "the backup did not report success"; }
backup_name="$(sed -E 's/.* name=([^ ]+) .*/\1/' <<<"${backup_line}")"
backup_bytes="$(sed -E 's/.* bytes=([0-9]+) .*/\1/' <<<"${backup_line}")"
echo "  ${backup_name}: ${backup_bytes} bytes (encrypted), $((t_backup_ms / 1000)).$(printf '%03d' $((t_backup_ms % 1000))) s"

step "starting a brand-new empty Postgres: the stand-in for 'the database is gone'"
docker rm -f "${scratch}" >/dev/null 2>&1 || true
docker run -d --name "${scratch}" --network "${network}" -e POSTGRES_PASSWORD=drill postgres:17-alpine >/dev/null
for _ in $(seq 1 30); do
  docker exec "${scratch}" pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 1
done
docker exec "${scratch}" pg_isready -U postgres >/dev/null 2>&1 || fail "the scratch Postgres did not start"

step "restoring the newest backup into it with pg-restore-drill.sh"
drill_out="$(backup_run -e PGHOST="${scratch}" -e PGUSER=postgres -e PGPASSWORD=drill -e PGDATABASE=postgres \
  -v "${repo_root}/packages/database/prisma/migrations:/migrations:ro" "${image}" \
  pg-restore-drill.sh --backup "${backup_name}" --migrations-dir /migrations 2>&1)" ||
  { echo "${drill_out}" | tail -n 12 >&2; fail "the restore drill failed"; }
echo "${drill_out}" | sed -n '/===== restore drill/,/=========================/p' | sed 's/^/  /'

restored="$(sed -n 's/^row counts *users=\([0-9]*\) garments=\([0-9]*\).*/\1 \2/p' <<<"${drill_out}")"
restored_users="${restored%% *}"
restored_garments="${restored##* }"
if [ "${restored_users}" = "${live_users}" ] && [ "${restored_garments}" = "${live_garments}" ]; then
  match="yes"
else
  match="NO"
fi

echo
echo "===== summary ====="
echo "data            users=${live_users} garments=${live_garments}, database ${live_size}$([ "${seed_users}" = 0 ] || echo " (includes ${seed_users} synthetic users and $((seed_users * seed_garments)) synthetic garments)")"
echo "backup          ${backup_bytes} bytes encrypted, $((t_backup_ms / 1000)).$(printf '%03d' $((t_backup_ms % 1000))) s"
echo "restore         $(sed -n 's/^total *\([0-9]*s\).*/\1/p' <<<"${drill_out}") in total (download, checksum, decrypt, pg_restore)"
echo "counts match    ${match} (restored users=${restored_users} garments=${restored_garments})"
echo "migrations      $(sed -n 's/^migrations *//p' <<<"${drill_out}")"
echo "ran on          one machine; S3 is the rig's server, not Cloudflare R2"
echo "==================="
[ "${match}" = yes ] || fail "the restored counts differ from the live ones"
echo "rig restore drill: PASS"
