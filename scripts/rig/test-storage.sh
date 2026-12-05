#!/usr/bin/env bash
# Runs the worker-bucket spec against the rig's S3 server. Run it as `pnpm rig:test-storage` after
# `pnpm rig:up`. The spec proves the bucket policies and the ownership check on a real server; see
# apps/api/src/infrastructure/storage/__tests__/worker-bucket.rig.spec.ts and docs/decisions/worker-bucket.md.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
shared_env="${repo_root}/docker/rig/rig.env"

[[ -f "${shared_env}" ]] || { echo "rig: ${shared_env#"${repo_root}"/} is missing; run 'pnpm rig:up' first" >&2; exit 1; }

# rig.env holds plain NAME=value lines (hex secrets), so it is safe to source.
set -a
# shellcheck disable=SC1090
source "${shared_env}"
set +a
export RIG_S3_TEST=1
export RIG_S3_ENDPOINT="${RIG_S3_ENDPOINT:-http://127.0.0.1:9000}"

cd "${repo_root}/apps/api"
exec pnpm exec vitest run src/infrastructure/storage/__tests__/worker-bucket.rig.spec.ts
