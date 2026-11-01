#!/usr/bin/env bash
# Prints `name=true|false` lines for the CI `changes` job. Usage: classify-changes.sh <event> <file-list>
#
#   code      anything that is not documentation: runs lint, typecheck, build
#   backend   anything outside apps/mobile and apps/web: runs the API tests (packages/ feed the API)
#   frontend  mobile, web, shared packages, workspace config: runs the mobile/web/package tests
#   mobile    mobile, shared packages, workspace config: runs the Metro bundle check
#   docker    the images, compose files, the lockfile, package manifests, migrations, this workflow
#
# A push (not a pull request) runs everything. A path that matches nothing below counts as code and
# backend, so a new directory errs on the side of running the checks.
set -euo pipefail

event="${1:?event}"
list="${2:-/dev/null}"

emit() { echo "$1=$2"; }

if [ "$event" != pull_request ]; then
  for name in code backend frontend mobile docker; do emit "$name" true; done
  exit 0
fi

docs='^(docs/|AGENTS/|graphify-out/|\.vibe-wise/|[^/]+\.md$)'
workspace='pnpm-lock\.yaml|package\.json|pnpm-workspace\.yaml|turbo\.json|\.npmrc|\.nvmrc|tsconfig[^/]*\.json'

has() { grep -Eq "$1" <<<"$2"; }

code=$(grep -Ev "$docs" "$list" || true)

yes_if() { if [ -n "$2" ] && has "$1" "$2"; then emit "$3" true; else emit "$3" false; fi; }

if [ -n "$code" ]; then emit code true; else emit code false; fi
yes_if '^' "$(grep -Ev '^(apps/mobile/|apps/web/)' <<<"$code" || true)" backend
yes_if "^(apps/mobile/|apps/web/|packages/(types|ui|api-client|utils|config)/|\.github/|$workspace)" "$code" frontend
yes_if "^(apps/mobile/|packages/(types|ui|api-client|utils|config)/|\.github/|$workspace)" "$code" mobile
yes_if "^(docker/|docker-compose[^/]*\.yml|\.dockerignore|packages/database/prisma/|apps/(api|web)/package\.json|\.github/(workflows/ci\.yml|actions/)|pnpm-lock\.yaml|package\.json)" "$code" docker
