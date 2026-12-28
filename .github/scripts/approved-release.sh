#!/usr/bin/env bash
# Source this file from a checkout with tags and complete history.
set -euo pipefail
record=.github/rollback.json
version=$(jq -er .version "$record")
revision=$(jq -er .commit "$record")
api=$(jq -er .backend "$record")
web=$(jq -er .frontend "$record")
[[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+-rc\.[0-9]+$ ]]
[[ "$revision" =~ ^[0-9a-f]{40}$ && "$api" =~ ^sha256:[0-9a-f]{64}$ && "$web" =~ ^sha256:[0-9a-f]{64}$ ]]
[[ $(git rev-parse "refs/tags/$version^{commit}") == "$revision" ]]
git merge-base --is-ancestor "$revision" HEAD
if ! git diff --quiet "$revision" HEAD -- backend/prisma backend/prisma.config.ts; then
  echo 'Rollback blocked: review database compatibility and refresh the approved release.' >&2
  exit 1
fi
python3 .github/scripts/compatibility.py
echo "Approved rollback $version $revision"
