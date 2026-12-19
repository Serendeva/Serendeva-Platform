#!/usr/bin/env bash
# Shared by the QA scripts that need the running local rig (api-fuzz.sh, load-test.sh). Source it, do not run it.
#
# Why these tools only ever target the rig: a fuzzer and a load generator are attack tools. There is no way to
# pass them another host, and the rig is a throwaway stack on this machine (docs/DEPLOYMENT.md, "Local rig").

# The rig publishes its API on the loopback address only.
readonly RIG_API_HOST_URL="http://127.0.0.1:3001"

# Prints "<script name>: <message>" to stderr and stops. `QA_SCRIPT` is set by the caller.
qa_fail() {
  echo "${QA_SCRIPT}: $*" >&2
  exit 1
}

# Checks the tools, the Docker daemon and that the rig answers. `$@` lists extra tools the caller needs.
qa_require_rig() {
  local tool
  for tool in docker curl "$@"; do
    command -v "${tool}" >/dev/null || qa_fail "${tool} is not installed"
  done
  docker info >/dev/null 2>&1 || qa_fail "the docker daemon is not running"
  [[ -f "${QA_REPO_ROOT}/docker/rig/rig.env" ]] || qa_fail "the rig has never been started: run 'pnpm rig:up' first"
  curl -fsS --max-time 5 "${RIG_API_HOST_URL}/health/ready" >/dev/null 2>&1 ||
    qa_fail "the rig API does not answer on ${RIG_API_HOST_URL}: run 'pnpm rig:up' first"
}

# Runs `docker compose` against the rig's stack. `$@` is the compose command, for example `ps -q api`.
qa_rig_compose() {
  docker compose --env-file "${QA_REPO_ROOT}/docker/rig/rig.env" \
    -f "${QA_REPO_ROOT}/docker/rig/docker-compose.rig.yml" "$@"
}

# Prints the name of the Docker network the rig's API is on. A tool that joins it reaches the API as
# http://api:3001, the way the rig's own worker does.
qa_rig_network() {
  local api_container
  api_container="$(qa_rig_compose ps -q api)"
  [[ -n "${api_container}" ]] || qa_fail "the rig has no running api service: run 'pnpm rig:up'"
  docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}}{{end}}' "${api_container}"
}
