#!/usr/bin/env bash
# Wraps `eas` forcing IPv4 DNS resolution — on networks where the host has no
# working IPv6 route, eas-cli's GraphQL client tries IPv6 first and fails hard
# with "GraphQL request failed" instead of falling back to IPv4.
set -euo pipefail

export NODE_OPTIONS="${NODE_OPTIONS:-} --dns-result-order=ipv4first"

exec npx eas-cli "$@"
