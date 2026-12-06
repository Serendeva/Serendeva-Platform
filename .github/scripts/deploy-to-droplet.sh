#!/usr/bin/env bash
# Rolls Droplet A forward to images that are already pushed to GHCR (docs/DEPLOYMENT.md "Deploying").
#
# What it does, in order:
#   1. copies docker-compose.prod.yml and the nginx templates of THIS revision to the server, so the compose
#      file never runs stale against new images;
#   2. logs the server in to GHCR with the job's token for the duration of the deploy, then logs out;
#   3. pulls the images, recreates only the requested services and waits for their health checks
#      (the one-shot `migrate` service runs first and gates `api`, see docker-compose.prod.yml);
#   4. reloads nginx, because it resolves the `api` and `web` upstreams once at start and a recreated
#      container gets a new address.
#
# Images are pinned through the environment of the remote `docker compose` call, so /opt/serendeva/.env.prod is
# never edited by a deploy. Rolling back is running the workflow again on the previous tag (its images stay in
# GHCR). A migration is never rolled back: destructive ones ship in two releases (OPERATIONS_AND_RELIABILITY.md
# section 10).
#
# Environment (all required unless a default is shown):
#   DEPLOY_HOST, DEPLOY_USER   where to connect
#   DEPLOY_SSH_KEY             private key (PEM text)
#   DEPLOY_KNOWN_HOSTS         the server's host key line(s); the connection fails if the key differs
#   DEPLOY_PATH                directory holding .env.prod and docker-compose.prod.yml (default /opt/serendeva)
#   DEPLOY_PULL                space-separated services to pull, for example "migrate api"
#   DEPLOY_UP                  space-separated services to recreate, for example "api"
#   DEPLOY_IMAGE_ENV           space-separated KEY=VALUE pairs for the compose call, for example
#                              "API_IMAGE=ghcr.io/serendeva/serendeva-api:<sha> MIGRATE_IMAGE=... SENTRY_RELEASE=<sha>"
#   GHCR_USER, GHCR_TOKEN      credentials the server uses to pull (the workflow's actor and GITHUB_TOKEN)
set -euo pipefail

: "${DEPLOY_HOST:?DEPLOY_HOST is not set}"
: "${DEPLOY_USER:?DEPLOY_USER is not set}"
: "${DEPLOY_SSH_KEY:?DEPLOY_SSH_KEY is not set}"
: "${DEPLOY_KNOWN_HOSTS:?DEPLOY_KNOWN_HOSTS is not set}"
: "${DEPLOY_PULL:?DEPLOY_PULL is not set}"
: "${DEPLOY_UP:?DEPLOY_UP is not set}"
: "${DEPLOY_IMAGE_ENV:?DEPLOY_IMAGE_ENV is not set}"
: "${GHCR_USER:?GHCR_USER is not set}"
: "${GHCR_TOKEN:?GHCR_TOKEN is not set}"
DEPLOY_PATH=${DEPLOY_PATH:-/opt/serendeva}

# These values end up inside a remote shell command line, so only plain characters are accepted.
readonly SAFE_WORDS='^[A-Za-z0-9_./:@=-]+( [A-Za-z0-9_./:@=-]+)*$'
for name in DEPLOY_PATH DEPLOY_PULL DEPLOY_UP DEPLOY_IMAGE_ENV; do
  if ! [[ ${!name} =~ $SAFE_WORDS ]]; then
    echo "::error::$name contains characters that are not allowed in a remote command"
    exit 1
  fi
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077
printf '%s\n' "$DEPLOY_SSH_KEY" >"$work/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" >"$work/known_hosts"

ssh_options=(
  -i "$work/key"
  -o BatchMode=yes
  -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=yes
  -o UserKnownHostsFile="$work/known_hosts"
  -o ConnectTimeout=20
)
remote=("$DEPLOY_USER@$DEPLOY_HOST")

run_remote() {
  ssh "${ssh_options[@]}" "${remote[@]}" "$@"
}

logout_remote() {
  run_remote 'docker logout ghcr.io' >/dev/null 2>&1 || true
}

echo "Syncing the compose file and nginx templates"
tar -cf - docker-compose.prod.yml docker/nginx/templates |
  run_remote "mkdir -p '$DEPLOY_PATH' && cd '$DEPLOY_PATH' && rm -rf docker/nginx/templates && tar -xf -"

echo "Signing the server in to GHCR"
trap 'logout_remote; rm -rf "$work"' EXIT
printf '%s' "$GHCR_TOKEN" | run_remote "docker login ghcr.io -u '$GHCR_USER' --password-stdin" >/dev/null

echo "Pulling images and recreating: $DEPLOY_UP"
run_remote "DEPLOY_PATH='$DEPLOY_PATH' DEPLOY_PULL='$DEPLOY_PULL' DEPLOY_UP='$DEPLOY_UP' DEPLOY_IMAGE_ENV='$DEPLOY_IMAGE_ENV' bash -s" <<'REMOTE'
set -euo pipefail
cd "$DEPLOY_PATH"

# Word splitting is intended: these hold space-separated lists that were checked against a strict pattern.
# shellcheck disable=SC2086
compose() { env $DEPLOY_IMAGE_ENV docker compose --env-file "$DEPLOY_PATH/.env.prod" -f docker-compose.prod.yml "$@"; }

# shellcheck disable=SC2086
compose pull $DEPLOY_PULL
# --no-build: a missing image must fail the deploy, never trigger a build on the production host.
# shellcheck disable=SC2086
compose up -d --no-build --wait --wait-timeout 300 $DEPLOY_UP

# nginx is not running on the very first deploy (docs/DEPLOYMENT.md "First TLS certificate").
if compose ps --status running --services | grep -qx nginx; then
  compose exec -T nginx nginx -s reload
fi
compose ps
REMOTE
echo "Deploy finished"
