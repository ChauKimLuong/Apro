#!/usr/bin/env bash
set -euo pipefail
umask 077
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
printf '%s\n' "$SSH_KEY" > "$dir/key"
printf '%s\n' "$HOST_KEY" > "$dir/known_hosts"
printf '%s\n' "$RELEASE_SHA" "$API_IMAGE" "$WEB_IMAGE" "$GITHUB_ACTOR" "$REGISTRY_TOKEN" |
  ssh -T -i "$dir/key" -p 26266 -o BatchMode=yes -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$dir/known_hosts" \
  -o ConnectTimeout=20 -o ServerAliveInterval=15 "aprodeploy@$HOST" release
curl --retry 4 --fail --silent --show-error https://staging.aproapro.cv/api/health/db | jq -e '.status == "ok"'
curl -fsS -o /dev/null https://staging.aproapro.cv/login
echo "Verified staging revision $RELEASE_SHA" >> "$GITHUB_STEP_SUMMARY"
