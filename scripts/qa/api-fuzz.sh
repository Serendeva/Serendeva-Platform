#!/usr/bin/env bash
# Fuzzes the API of the local rig from its own OpenAPI document with Schemathesis (MIT licence, free, Docker).
# It sends invalid and unexpected input to every route and reports what makes the API answer 5xx.
#
#   pnpm rig:up           # once; the target is always the rig, never a URL you pass in
#   pnpm qa:api-fuzz      # 30 generated cases per route
#   pnpm qa:api-fuzz 100  # more cases (slower)
#   pnpm qa:api-fuzz 30 vendor   # as a vendor admin, which reaches the vendor routes a consumer is refused (403)
#   QA_FUZZ_SEED=7 pnpm qa:api-fuzz   # another random sequence; a failure prints the seed that reproduces it
#
# Why only the rig: a fuzzer is an attack tool. There is no way to point this at another host, and the rig is
# a throwaway stack on this machine (see docs/DEPLOYMENT.md, "Local rig"). It creates one throwaway account
# (a consumer, or with `vendor` a vendor admin) and fuzzes as that user; `pnpm rig:down -v` wipes everything
# it made. Needs Docker, curl, openssl and Node.
# See docs/QA_TOOLS.md.
set -euo pipefail

QA_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
QA_SCRIPT="qa:api-fuzz"
# shellcheck source=scripts/qa/rig-lib.sh
source "${QA_REPO_ROOT}/scripts/qa/rig-lib.sh"

# Pinned: a new release brings new checks, and a result must not change because the tool did.
readonly SCHEMATHESIS_IMAGE="schemathesis/schemathesis:v4.35.2"
readonly SPEC_PATH="/docs-json"

max_examples="${1:-30}"
[[ "${max_examples}" =~ ^[0-9]+$ ]] || qa_fail "the number of cases must be a whole number, got '${max_examples}'"
seed="${QA_FUZZ_SEED:-20261208}"
account="${2:-consumer}"
[[ "${account}" == "consumer" || "${account}" == "vendor" ]] ||
  qa_fail "the account must be 'consumer' or 'vendor', got '${account}'"

qa_require_rig node openssl
# The fuzzer joins the rig's own Docker network and talks to the API by its service name.
network="$(qa_rig_network)"

# A throwaway account (the register route is throttled to 5 a minute, so this is one call). The password
# is random and never printed; the account lives only in the rig database.
email="qa-fuzz-$(openssl rand -hex 4)@example.test"
password="Qa-$(openssl rand -hex 12)-aA1"
body="$(printf '{"email":"%s","password":"%s","firstName":"Qa","lastName":"Fuzz"}' "${email}" "${password}")"
token="$(curl -fsS --max-time 15 -X POST "${RIG_API_HOST_URL}/api/v1/auth/register" \
  -H 'content-type: application/json' -d "${body}" |
  node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{const t=JSON.parse(s).data?.accessToken;if(!t)process.exit(1);process.stdout.write(t)})')" ||
  qa_fail "could not create the throwaway account on the rig"

if [[ "${account}" == "vendor" ]]; then
  # Registering a vendor needs a verified email, and the rig sends no mail. The e2e tests mark the account
  # verified the same way: a direct update in the rig database. The address was generated above from hex
  # digits only, so it is safe inside the SQL text.
  printf "UPDATE users SET \"isVerified\" = true WHERE email = '%s';\n" "${email}" |
    qa_rig_compose exec -T postgres sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null ||
    qa_fail "could not mark the throwaway account as verified in the rig database"
  # The role is read from the account on every request, so the token above becomes a vendor admin's token.
  curl -fsS --max-time 15 -X POST "${RIG_API_HOST_URL}/api/v1/vendors/register" \
    -H "Authorization: Bearer ${token}" -H 'content-type: application/json' \
    -d "{\"name\":\"Qa Fuzz ${email%%@*}\",\"contactEmail\":\"${email}\"}" >/dev/null ||
    qa_fail "could not register the throwaway vendor on the rig"
fi

echo "qa:api-fuzz: fuzzing ${RIG_API_HOST_URL}${SPEC_PATH} as a ${account} on network ${network} (${max_examples} cases per route, seed ${seed})"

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
