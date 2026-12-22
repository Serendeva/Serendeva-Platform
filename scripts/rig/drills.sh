#!/usr/bin/env bash
# Failure drills on the local rig (BL-122, docs/DEPLOYMENT.md "Failure drills"). Run `pnpm rig:drills` after `pnpm rig:up`.
#
#  1. A job with a contract version the worker does not speak ends as a coded failure, after one attempt.
#  2. A callback signed with the wrong key, or replayed with an old timestamp, is refused by the real API, and a
#     correctly signed one is not (so the refusal is the signature check, not a broken route).
#  3. A job that fails on every attempt (the S3 server is stopped for the drill and started again afterwards) ends
#     in BullMQ's `failed` state after the configured attempts, not in a retry loop and not silently completed.
#
# It uses raw jobs and a made-up job id, so it creates nothing in the database. Output never contains the secret.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
compose=(docker compose -f "${repo_root}/docker/rig/docker-compose.rig.yml" --env-file "${repo_root}/docker/rig/rig.env" -p serendeva-rig)
api_url="${RIG_API_URL:-http://127.0.0.1:3001}"
failures=0

fail() { echo "  FAIL: $*" >&2; failures=$((failures + 1)); }
pass() { echo "  ok: $*"; }
# shellcheck disable=SC1090
secret="$(grep -E '^INTERNAL_SERVICE_SECRET=' "${repo_root}/docker/rig/rig.env" | cut -d= -f2-)"
[ -n "${secret}" ] || { echo "rig: INTERNAL_SERVICE_SECRET is not in rig.env (run pnpm rig:up first)" >&2; exit 1; }
worker="$("${compose[@]}" ps -q worker)"
[ -n "${worker}" ] || { echo "rig: the worker is not running (pnpm rig:up)" >&2; exit 1; }

json_field() { python3 -c "import json,sys; d=json.loads(sys.stdin.read()); print(eval(sys.argv[1], {'d': d}))" "$1"; }

echo "drill 1: a contract version the worker does not speak"
out="$(docker exec -i "${worker}" python - mismatch <"${repo_root}/scripts/rig/drills.py" | tail -1)"
[ "$(echo "${out}" | json_field "d['state']")" = "completed" ] && pass "the job was answered, not retried to death" || fail "state: ${out}"
[ "$(echo "${out}" | json_field "d['result']['error']['code']")" = "CONTRACT_VERSION_MISMATCH" ] && pass "coded CONTRACT_VERSION_MISMATCH" || fail "code: ${out}"
[ "$(echo "${out}" | json_field "d['result']['error']['retryable']")" = "False" ] && pass "not retryable" || fail "retryable: ${out}"
[ "$(echo "${out}" | json_field "d['attemptsMade']")" = "1" ] && pass "one attempt" || fail "attempts: ${out}"

echo "drill 2: callback signatures against the real API"
job="drill_unknown_job"
body='{"contractVersion":"1.3.0","jobId":"'${job}'","type":"avatar:generate","status":"FAILED","entityId":"avatar_drill","result":null,"error":{"code":"INPUT_ASSET_MISSING","message":"drill","retryable":false},"startedAt":"2026-12-21T00:00:00.000Z","finishedAt":"2026-12-21T00:00:01.000Z","workerVersion":"drill"}'
sign() { printf '%s.%s' "$1" "${body}" | openssl dgst -sha256 -hmac "$2" -hex | sed 's/^.* //'; }
post() { curl -s -o /dev/null -w '%{http_code}' -X POST "${api_url}/internal/jobs/${job}/callback" -H 'content-type: application/json' -H "x-serendeva-timestamp: $1" -H "x-serendeva-signature: $2" --data "${body}"; }
now="$(date +%s)"
wrong="$(post "${now}" "$(sign "${now}" "not-the-secret")")"
case "${wrong}" in 401|403) pass "a wrong signature is refused (HTTP ${wrong})" ;; *) fail "a wrong signature got HTTP ${wrong}" ;; esac
old=$((now - 3600))
stale="$(post "${old}" "$(sign "${old}" "${secret}")")"
case "${stale}" in 401|403) pass "a correctly signed but hour-old callback is refused (HTTP ${stale})" ;; *) fail "a replayed callback got HTTP ${stale}" ;; esac
right="$(post "${now}" "$(sign "${now}" "${secret}")")"
case "${right}" in 401|403) fail "a correctly signed callback was refused (HTTP ${right})" ;; *) pass "a correctly signed callback gets past the guard (HTTP ${right}, an unknown job)" ;; esac

echo "drill 3: a job that fails on every attempt (S3 stopped for the drill)"
restore() { "${compose[@]}" start s3 >/dev/null 2>&1 || true; }
trap restore EXIT
"${compose[@]}" stop s3 >/dev/null 2>&1
out="$(docker exec -i "${worker}" python - failing <"${repo_root}/scripts/rig/drills.py" | tail -1)"
restore
[ "$(echo "${out}" | json_field "d['state']")" = "failed" ] && pass "the job ended in BullMQ's failed state" || fail "state: ${out}"
[ "$(echo "${out}" | json_field "d['attemptsMade']")" = "3" ] && pass "after exactly 3 attempts" || fail "attempts: ${out}"
echo "${out}" | json_field "d['failedReason']" | grep -q "garment:process" && pass "the reason names the job type and no key or file" || fail "reason: ${out}"
echo "  (took $(echo "${out}" | json_field "d['seconds']") s)"

if [ "${failures}" -gt 0 ]; then echo "rig drills: FAIL (${failures})" >&2; exit 1; fi
echo "rig drills: PASS"
