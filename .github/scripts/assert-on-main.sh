#!/usr/bin/env bash
# Fails unless the commit being deployed is already on `main`.
#
# The deploy workflows trigger on any `v*` tag, and a tag can be pushed on any commit. Production must only ever
# run code that went through the `develop` -> `main` promotion (AGENTS/REPOSITORY_MANAGEMENT.md section 2), so the
# workflows call this before building anything. The checkout must be full (`fetch-depth: 0`).
set -euo pipefail

: "${GITHUB_SHA:?GITHUB_SHA is not set}"

git fetch --quiet origin main
if ! git merge-base --is-ancestor "$GITHUB_SHA" origin/main; then
  echo "::error::$GITHUB_SHA is not on main. Deploy only commits that were promoted to main."
  exit 1
fi
echo "$GITHUB_SHA is on main"
