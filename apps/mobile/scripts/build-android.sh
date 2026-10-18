#!/usr/bin/env bash
# One-command Android dev-client build: `pnpm --filter=@serendeva/mobile build:android`
# Profile defaults to "development" (installable dev client, APK). Pass another
# eas.json profile as $1, e.g. `build:android preview`.
set -euo pipefail

PROFILE="${1:-development}"

export NODE_OPTIONS="${NODE_OPTIONS:-} --dns-result-order=ipv4first"

exec npx eas-cli build --profile "$PROFILE" --platform android --non-interactive
