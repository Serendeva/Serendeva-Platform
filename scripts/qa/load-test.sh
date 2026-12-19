#!/usr/bin/env bash
# Measures the API of the local rig against the p95 latency budgets with k6 (AGPL-3.0, free, Docker).
# See scripts/qa/k6/api-latency.js for what it measures and what it cannot say.
#
#   pnpm rig:up       # once; the target is always the rig, never a URL you pass in
#   pnpm qa:load      # about two minutes; exits 1 when a budget is missed or any request is not a 200
#
# Run it alone: other load on the machine (a build, the test suites) slows the answers and shows up as a miss.
# Needs only Docker and curl. See docs/QA_TOOLS.md.
set -euo pipefail

QA_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
QA_SCRIPT="qa:load"
# shellcheck source=scripts/qa/rig-lib.sh
source "${QA_REPO_ROOT}/scripts/qa/rig-lib.sh"

# Pinned: k6's thresholds and metrics must not change under a run that is compared with an older one.
readonly K6_IMAGE="grafana/k6:2.4.0"

qa_require_rig
network="$(qa_rig_network)"

echo "qa:load: k6 against http://api:3001 on network ${network} (about two minutes)"

# K6_NO_USAGE_REPORT: k6 would otherwise tell Grafana that it ran. The scripts are mounted read-only.
docker run --rm --network "${network}" \
  -e API_URL="http://api:3001" \
  -e K6_NO_USAGE_REPORT=true \
  -v "${QA_REPO_ROOT}/scripts/qa/k6:/scripts:ro" \
  "${K6_IMAGE}" run /scripts/api-latency.js
