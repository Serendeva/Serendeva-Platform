#!/usr/bin/env bash
# Measures the API of the local rig against the p95 latency budgets with k6 (AGPL-3.0, free, Docker).
# See scripts/qa/k6/api-latency.js for what it measures and what it cannot say.
#
#   pnpm rig:up       # once; the target is always the rig, never a URL you pass in
#   pnpm qa:load      # about two minutes; exits 1 when a budget is missed or any request is not a 200
#
# Run it alone: other load on the machine (a build, the test suites) slows the answers and shows up as a miss.
# Needs Docker, curl, node and openssl. Seeds one account with 100 READY garments in the rig database first.
# See docs/QA_TOOLS.md.
set -euo pipefail

QA_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
QA_SCRIPT="qa:load"
# shellcheck source=scripts/qa/rig-lib.sh
source "${QA_REPO_ROOT}/scripts/qa/rig-lib.sh"

# Pinned: k6's thresholds and metrics must not change under a run that is compared with an older one.
readonly K6_IMAGE="grafana/k6:2.4.0"

qa_require_rig node openssl
network="$(qa_rig_network)"

# How many READY garments the throwaway account gets, so the wardrobe list has a full page to answer.
readonly SEEDED_GARMENTS=100

# A throwaway account (registration is throttled to 5 a minute; this is one call). The password is random and
# never printed; `pnpm rig:down -v` wipes the account and everything it owns.
email="qa-load-$(openssl rand -hex 4)@example.test"
password="Qa-$(openssl rand -hex 12)-aA1"
body="$(printf '{"email":"%s","password":"%s","firstName":"Qa","lastName":"Load"}' "${email}" "${password}")"
registered="$(curl -fsS --max-time 15 -X POST "${RIG_API_HOST_URL}/api/v1/auth/register" \
  -H 'content-type: application/json' -d "${body}" |
  node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{const d=JSON.parse(s).data;if(!d?.accessToken||!d?.user?.id)process.exit(1);process.stdout.write(d.accessToken+" "+d.user.id)})')" ||
  qa_fail "could not create the throwaway account on the rig"
read -r access_token user_id <<<"${registered}"
# The id is spliced into the SQL below, so it must be a plain identifier.
[[ "${user_id}" =~ ^[A-Za-z0-9_-]+$ ]] || qa_fail "the API answered a user id that is not a plain identifier"

# READY garments, written straight into the rig database: the upload route is throttled to 10 a minute, so
# uploading a wardrobe would take as long as the test. The rows look like finished `garment:process` results
# (keys under the user's prefix, a category, colours); no object exists behind the keys, and the list only
# signs them, which is local crypto.
seed_wardrobe() {
  qa_rig_compose exec -T postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<SQL
INSERT INTO garments (id, "userId", status, name, category, season, "primaryColor", "colorPalette",
                      "originalImageKey", "processedImageKey", "thumbnailKey", tags, "createdAt", "updatedAt")
SELECT 'qa-load-${user_id}-' || n, '${user_id}', 'READY', 'QA garment ' || n,
       (ARRAY['TOP','BOTTOM','DRESS','OUTERWEAR','FOOTWEAR','ACCESSORY'])[1 + n % 6]::"GarmentCategory",
       ARRAY['ALL_SEASON']::"Season"[], '#334455', ARRAY['#334455'],
       'users/${user_id}/garments/qa-' || n || '/original.png',
       'users/${user_id}/garments/qa-' || n || '/processed.png',
       'users/${user_id}/garments/qa-' || n || '/thumb.webp',
       ARRAY[]::text[], now() - (n || ' minutes')::interval, now()
FROM generate_series(1, ${SEEDED_GARMENTS}) AS n;
SQL
}
seed_wardrobe || qa_fail "could not seed the wardrobe in the rig database"
seeded="$(echo "SELECT count(*) FROM garments WHERE \"userId\" = '${user_id}';" |
  qa_rig_compose exec -T postgres sh -c 'psql -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"')"
[[ "${seeded}" -eq "${SEEDED_GARMENTS}" ]] || qa_fail "expected ${SEEDED_GARMENTS} seeded garments, the database has ${seeded}"

echo "qa:load: k6 against http://api:3001 on network ${network} (about two minutes), wardrobe of ${seeded} garments"

# K6_NO_USAGE_REPORT: k6 would otherwise tell Grafana that it ran. The scripts are mounted read-only.
docker run --rm --network "${network}" \
  -e API_URL="http://api:3001" \
  -e QA_EMAIL="${email}" \
  -e QA_PASSWORD="${password}" \
  -e QA_ACCESS_TOKEN="${access_token}" \
  -e K6_NO_USAGE_REPORT=true \
  -v "${QA_REPO_ROOT}/scripts/qa/k6:/scripts:ro" \
  "${K6_IMAGE}" run /scripts/api-latency.js
