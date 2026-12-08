#!/usr/bin/env bash
# Scans git history for committed secrets with gitleaks (MIT licence, free, runs in Docker).
#
#   pnpm qa:secrets                       # the whole history (about 20 seconds for 700 commits)
#   pnpm qa:secrets origin/develop..HEAD  # only the commits a branch adds (what CI runs on a pull request)
#
# Findings are printed with the secret redacted. A finding that was read and is not a secret goes into
# .gitleaksignore by fingerprint, one line each; never as a path or rule wide allowance, which would hide a
# real secret in the same file. Needs only Docker. See docs/QA_TOOLS.md.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# Pinned: a scanner that changes rules between two runs makes a green run mean nothing.
readonly GITLEAKS_IMAGE="zricethezav/gitleaks:v8.30.1"

fail() {
  echo "qa:secrets: $*" >&2
  exit 1
}

command -v docker >/dev/null || fail "docker is not installed"
docker info >/dev/null 2>&1 || fail "the docker daemon is not running"

# `--all` is every branch and tag; a range such as origin/develop..HEAD is passed to `git log` as it is.
range="${1:---all}"

# The repository is mounted read-only: the scan cannot change it.
docker run --rm -v "${repo_root}:/repo:ro" "${GITLEAKS_IMAGE}" \
  git /repo --redact --no-banner --log-opts="${range}"
