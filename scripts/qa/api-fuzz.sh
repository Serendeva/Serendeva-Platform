#!/usr/bin/env bash
# Fuzzes the API of the local rig from its own OpenAPI document with Schemathesis (MIT licence, free, Docker).
# It sends invalid and unexpected input to every route and reports what makes the API answer 5xx.
#
#   pnpm rig:up           # once; the target is always the rig, never a URL you pass in
#   pnpm qa:api-fuzz      # 30 generated cases per route
#   pnpm qa:api-fuzz 100  # more cases (slower)
#   QA_FUZZ_SEED=7 pnpm qa:api-fuzz   # another random sequence; a failure prints the seed that reproduces it
#
# Why only the rig: a fuzzer is an attack tool. There is no way to point this at another host, and the rig is
# a throwaway stack on this machine (see docs/DEPLOYMENT.md, "Local rig"). It creates one throwaway account
# and fuzzes as that user; `pnpm rig:down -v` wipes everything it made. Needs Docker, curl, openssl and Node.
# See docs/QA_TOOLS.md.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
compose=(docker compose --env-file "${repo_root}/docker/rig/rig.env" -f "${repo_root}/docker/rig/docker-compose.rig.yml")

# Pinned: a new release brings new checks, and a result must not change because the tool did.
readonly SCHEMATHESIS_IMAGE="schemathesis/schemathesis:v4.35.2"
readonly API_HOST_URL="http://127.0.0.1:3001"
readonly SPEC_PATH="/docs-json"

fail() {
  echo "qa:api-fuzz: $*" >&2
  exit 1
}

max_examples="${1:-30}"
[[ "${max_examples}" =~ ^[0-9]+$ ]] || fail "the number of cases must be a whole number, got '${max_examples}'"
seed="${QA_FUZZ_SEED:-20261208}"

for tool in docker curl node openssl; do
  command -v "${tool}" >/dev/null || fail "${tool} is not installed"
done
docker info >/dev/null 2>&1 || fail "the docker daemon is not running"
[[ -f "${repo_root}/docker/rig/rig.env" ]] || fail "the rig has never been started: run 'pnpm rig:up' first"
curl -fsS --max-time 5 "${API_HOST_URL}/health/ready" >/dev/null 2>&1 ||
  fail "the rig API does not answer on ${API_HOST_URL}: run 'pnpm rig:up' first"

# The fuzzer joins the rig's own Docker network and talks to the API by its service name.
api_container="$("${compose[@]}" ps -q api)"
[[ -n "${api_container}" ]] || fail "the rig has no running api service: run 'pnpm rig:up'"
network="$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}}{{end}}' "${api_container}")"

# A throwaway account (the register route is throttled to 5 a minute, so this is one call). The password
# is random and never printed; the account lives only in the rig database.
email="qa-fuzz-$(openssl rand -hex 4)@example.test"
password="Qa-$(openssl rand -hex 12)-aA1"
body="$(printf '{"email":"%s","password":"%s","firstName":"Qa","lastName":"Fuzz"}' "${email}" "${password}")"
token="$(curl -fsS --max-time 15 -X POST "${API_HOST_URL}/api/v1/auth/register" \
  -H 'content-type: application/json' -d "${body}" |
  node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{const t=JSON.parse(s).data?.accessToken;if(!t)process.exit(1);process.stdout.write(t)})')" ||
  fail "could not create the throwaway account on the rig"

echo "qa:api-fuzz: fuzzing ${API_HOST_URL}${SPEC_PATH} on network ${network} (${max_examples} cases per route, seed ${seed})"

# Left out on purpose:
#  - delete the account, sign out, change the password: each would end the run's own session or account,
#    and every route after it would only answer 401;
#  - start a Google Calendar sync: the rig has no Google credentials, so it always answers its documented
#    `503 SERVICE_UNAVAILABLE`, which the 5xx check cannot tell from a crash.
docker run --rm --network "${network}" "${SCHEMATHESIS_IMAGE}" run \
  "http://api:3001${SPEC_PATH}" \
  --url "http://api:3001" \
  --header "Authorization: Bearer ${token}" \
  --checks not_a_server_error \
  --max-examples "${max_examples}" \
  --workers 1 \
  --request-timeout 15 \
  --seed "${seed}" \
  --exclude-operation-id UserController_deleteAccount \
  --exclude-operation-id AuthController_logout \
  --exclude-operation-id AuthController_changePassword \
  --exclude-operation-id CalendarController_googleSyncNow
