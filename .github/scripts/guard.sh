#!/usr/bin/env bash
# Called only after the candidate SSH release has returned successfully.
set -euo pipefail
verify() {
  bash .github/scripts/check-staging.sh &&
    python3 .github/scripts/smoke.py | tee -a "${STAGING_EVIDENCE:-/dev/null}"
}
if verify; then exit 0; fi
# Avoid reverting a good deployment because one probe was transient.
sleep 10
if verify; then exit 0; fi
[[ "${AUTO_RESTORE:-}" == staging && "$GITHUB_REF" == refs/heads/staging ]]
[[ "$GITHUB_EVENT_NAME" == push && "$GITHUB_SHA" == "$RELEASE_SHA" ]]
source .github/scripts/approved-release.sh
[[ "$revision" != "$GITHUB_SHA" ]]
[[ "$(GH_TOKEN="$REGISTRY_TOKEN" gh api "repos/$GITHUB_REPOSITORY/commits/staging" --jq .sha)" == "$GITHUB_SHA" ]]
echo "Post-deploy checks failed. Restoring approved $version" | tee -a "$STAGING_EVIDENCE"
# No recursive fallback on failure of the recovery itself.
AUTO_RESTORE='' RELEASE_SHA="$revision" API_IMAGE="$api" WEB_IMAGE="$web" \
  bash .github/scripts/deploy-pinned.sh
echo "Recovered $version. Candidate failed." | tee -a "$STAGING_EVIDENCE" "$GITHUB_STEP_SUMMARY"
exit 1
