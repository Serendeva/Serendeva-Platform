#!/usr/bin/env bash
# Measures, on the local rig, how long an `outfit:recommend` job waits in the queue and how long the AI worker
# takes to answer it, and compares both with the budgets of AGENTS/OPERATIONS_AND_RELIABILITY.md section 1.
#
#   pnpm rig:up                  # once
#   pnpm qa:queue-wait           # 3 bursts of 3 jobs (about 3 minutes)
#   pnpm qa:queue-wait 5 2       # 5 bursts of 2 jobs
#
# Each job comes from one `pnpm rig:smoke` run (a new account, two garments, one daily-suggestions request),
# so nothing here needs a seeded database. The jobs of a burst start together, so the later ones really wait
# behind the earlier ones. The times are read back from the rig database (`queuedAt`, `startedAt`,
# `completedAt` of `processing_jobs`), not from the client, so polling does not add to them.
#
# The same runs also time two requests that the budgets name, as the smoke client saw them: each garment
# upload (answered 202, budget 1.5 s) and the daily-suggestions request that queues the job (answered 202,
# budget 300 ms). Both are the API's own answer time, so they do not need a worker for `garment:process`
# (the upload leaves that job queued; nobody consumes it, and that is not measured here).
#
# The rig sees one client, and the API throttles one client: registration to 5 a minute and photo uploads to
# 10 a minute (a smoke run uploads 3). The throttles are a security control and are not relaxed for tests, so
# a burst holds at most 3 jobs and a new burst starts a minute after the previous one. Like the other QA
# tools it only ever targets the rig. See docs/QA_TOOLS.md for what the numbers can and cannot say.
set -euo pipefail

QA_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
QA_SCRIPT="qa:queue-wait"
# shellcheck source=scripts/qa/rig-lib.sh
source "${QA_REPO_ROOT}/scripts/qa/rig-lib.sh"

# AGENTS/OPERATIONS_AND_RELIABILITY.md section 1: a job waits less than 30 s in the queue, and an
# `outfit:recommend` that runs longer than 30 s is an alert.
readonly QUEUE_WAIT_BUDGET_S=30
readonly PROCESSING_BUDGET_S=30
# Same section: an upload of a garment photo (up to 10 MB) 1.5 s, a job enqueue endpoint 300 ms.
readonly UPLOAD_BUDGET_S=1.5
readonly ENQUEUE_BUDGET_S=0.3
readonly MAX_BURST_SIZE=3
readonly BURST_PERIOD_S=61

bursts="${1:-3}"
burst_size="${2:-3}"
[[ "${bursts}" =~ ^[1-9][0-9]*$ ]] || qa_fail "the number of bursts must be a whole number, got '${bursts}'"
[[ "${burst_size}" =~ ^[1-9]$ && "${burst_size}" -le "${MAX_BURST_SIZE}" ]] ||
  qa_fail "a burst holds 1 to ${MAX_BURST_SIZE} jobs (the API throttles uploads to 10 a minute), got '${burst_size}'"

qa_require_rig node

# One line per smoke run, `{"upload":[ms...],"enqueue":[ms...]}`, appended by the runs of a burst side by side.
timings_file="$(mktemp)"
trap 'rm -f "${timings_file}"' EXIT

psql_rig() {
  qa_rig_compose exec -T postgres sh -c 'psql -q -At -F " " -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
}

# One smoke run is one account and one `outfit:recommend` job. Prints nothing when it passes.
run_smoke() {
  local number="$1" output timings
  if ! output="$(cd "${QA_REPO_ROOT}" && RIG_SMOKE_TIMINGS=1 pnpm --silent rig:smoke 2>&1)"; then
    echo "qa:queue-wait: smoke run ${number} failed:" >&2
    echo "${output}" | tail -4 >&2
    return 1
  fi
  timings="$(grep '^smoke-timings ' <<<"${output}" | sed 's/^smoke-timings //')" || true
  [[ -n "${timings}" ]] || {
    echo "qa:queue-wait: smoke run ${number} printed no timings" >&2
    return 1
  }
  echo "${timings}" >>"${timings_file}"
}

started_at="$(echo 'SELECT now();' | psql_rig)"
total=$((bursts * burst_size))
echo "qa:queue-wait: ${total} jobs in ${bursts} burst(s) of ${burst_size} on the rig"

failed=0
for ((burst = 1; burst <= bursts; burst++)); do
  burst_started="$(date +%s)"
  pids=()
  for ((job = 1; job <= burst_size; job++)); do
    run_smoke "${burst}.${job}" &
    pids+=($!)
  done
  for pid in "${pids[@]}"; do wait "${pid}" || failed=1; done
  echo "  burst ${burst}/${bursts} done"
  if ((burst < bursts)); then
    elapsed=$(($(date +%s) - burst_started))
    ((elapsed >= BURST_PERIOD_S)) || sleep $((BURST_PERIOD_S - elapsed))
  fi
done
((failed == 0)) || qa_fail "a smoke run failed, so the numbers would be incomplete"

# `queuedAt` is when the API created the job, `startedAt` when the worker picked it up, `completedAt` when
# the result was stored. The timestamp of the first run is a literal produced by the database itself above.
stats="$(
  psql_rig <<SQL
SELECT count(*),
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM ("startedAt" - "queuedAt"))))::numeric, 2),
  round((percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch FROM ("startedAt" - "queuedAt"))))::numeric, 2),
  round(max(extract(epoch FROM ("startedAt" - "queuedAt")))::numeric, 2),
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM ("completedAt" - "startedAt"))))::numeric, 2),
  round((percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch FROM ("completedAt" - "startedAt"))))::numeric, 2),
  round(max(extract(epoch FROM ("completedAt" - "startedAt")))::numeric, 2)
FROM processing_jobs
WHERE type = 'outfit:recommend' AND status = 'COMPLETED' AND "startedAt" IS NOT NULL
  AND "queuedAt" >= '${started_at}';
SQL
)"
read -r count wait_p50 wait_p95 wait_max proc_p50 proc_p95 proc_max <<<"${stats}"

[[ "${count}" -eq "${total}" ]] ||
  qa_fail "expected ${total} completed outfit:recommend jobs since the start, the database has ${count}"

printf '\n%-18s %8s %8s %8s   %s\n' "outfit:recommend" "p50 (s)" "p95 (s)" "max (s)" "budget (p95)"
printf '%-18s %8s %8s %8s   < %s s\n' "queue wait" "${wait_p50}" "${wait_p95}" "${wait_max}" "${QUEUE_WAIT_BUDGET_S}"
printf '%-18s %8s %8s %8s   < %s s\n' "worker processing" "${proc_p50}" "${proc_p95}" "${proc_max}" "${PROCESSING_BUDGET_S}"
printf '%s jobs; with so few samples the p95 is close to the maximum.\n' "${count}"

# The request times the smoke runs collected: the pooled samples of every run, as seconds, nearest-rank percentiles.
request_stats() { # <upload|enqueue>
  node -e '
    const fs = require("node:fs");
    const key = process.argv[1];
    const samples = fs.readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean)
      .flatMap((line) => JSON.parse(line)[key]).sort((a, b) => a - b);
    if (samples.length === 0) process.exit(1);
    const at = (p) => (samples[Math.ceil(p * samples.length) - 1] / 1000).toFixed(3);
    console.log(samples.length, at(0.5), at(0.95), at(1));
  ' "$1" "${timings_file}"
}
upload_line="$(request_stats upload)" || qa_fail "no upload timings were collected"
enqueue_line="$(request_stats enqueue)" || qa_fail "no enqueue timings were collected"
read -r upload_n upload_p50 upload_p95 upload_max <<<"${upload_line}"
read -r enqueue_n enqueue_p50 enqueue_p95 enqueue_max <<<"${enqueue_line}"

printf '\n%-18s %4s %8s %8s %8s   %s\n' "request (client)" "n" "p50 (s)" "p95 (s)" "max (s)" "budget (p95)"
printf '%-18s %4s %8s %8s %8s   < %s s\n' "garment upload" "${upload_n}" "${upload_p50}" "${upload_p95}" "${upload_max}" "${UPLOAD_BUDGET_S}"
printf '%-18s %4s %8s %8s %8s   < %s s\n' "job enqueue" "${enqueue_n}" "${enqueue_p50}" "${enqueue_p95}" "${enqueue_max}" "${ENQUEUE_BUDGET_S}"
printf 'Uploads are small solid-colour PNGs (300 px), not a photo of several MB; see docs/QA_TOOLS.md.\n'

over_budget() { awk -v value="$1" -v budget="$2" 'BEGIN { exit !(value >= budget) }'; }
if over_budget "${upload_p95}" "${UPLOAD_BUDGET_S}"; then
  qa_fail "garment upload p95 ${upload_p95} s is not under the ${UPLOAD_BUDGET_S} s budget"
fi
if over_budget "${enqueue_p95}" "${ENQUEUE_BUDGET_S}"; then
  qa_fail "job enqueue p95 ${enqueue_p95} s is not under the ${ENQUEUE_BUDGET_S} s budget"
fi
if over_budget "${wait_p95}" "${QUEUE_WAIT_BUDGET_S}"; then
  qa_fail "queue wait p95 ${wait_p95} s is not under the ${QUEUE_WAIT_BUDGET_S} s budget"
fi
if over_budget "${proc_p95}" "${PROCESSING_BUDGET_S}"; then
  qa_fail "worker processing p95 ${proc_p95} s is not under the ${PROCESSING_BUDGET_S} s alert level"
fi
echo "qa:queue-wait: within all four budgets"
