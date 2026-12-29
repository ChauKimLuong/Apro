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
if [[ "${AUTO_RESTORE:-}" == staging ]]; then
  bash .github/scripts/guard.sh
else
  bash .github/scripts/check-staging.sh
  python3 .github/scripts/smoke.py | tee -a "${STAGING_EVIDENCE:-/dev/null}"
fi
echo "Verified staging revision $RELEASE_SHA" >> "$GITHUB_STEP_SUMMARY"
