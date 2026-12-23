#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/.github/scripts"
cp .github/scripts/guard.sh "$tmp/.github/scripts"
cd "$tmp"
export GITHUB_REF=refs/heads/staging GITHUB_EVENT_NAME=push GITHUB_SHA=abc RELEASE_SHA=abc AUTO_RESTORE=staging
export GITHUB_REPOSITORY=example/repo REGISTRY_TOKEN=fake STAGING_EVIDENCE=events GITHUB_STEP_SUMMARY=summary
gh() { echo "$head"; }
sleep() { :; }
python3() { :; }
export -f gh sleep python3
echo 'echo probe >> probes; [[ "$scenario" == healthy || ( "$scenario" == transient && $(wc -l < probes) -gt 1 ) ]]' >.github/scripts/check-staging.sh
echo 'version=v1; revision=old; api=a; web=w; [[ "$scenario" != incompatible ]]' >.github/scripts/approved-release.sh
echo '[[ -z "$AUTO_RESTORE" && "$RELEASE_SHA" == old && "$API_IMAGE" == a && "$WEB_IMAGE" == w ]] || exit 5; echo recovery >>calls; [[ "$scenario" != failed_recovery ]]' >.github/scripts/deploy-pinned.sh
for scenario in healthy transient persistent stale incompatible failed_recovery; do
  export scenario head=abc
  if [[ $scenario == stale ]]; then head=next; fi
  : >calls; : >probes; : >events
  rc=0
  bash .github/scripts/guard.sh || rc=$?
  case "$scenario" in
    healthy|transient) [[ $rc == 0 && ! -s calls ]] ;;
    persistent) [[ $rc != 0 && $(wc -l < calls) == 1 ]]; grep -q Recovered events ;;
    failed_recovery) [[ $rc != 0 && $(wc -l < calls) == 1 ]]; ! grep -q Recovered events || exit 1 ;;
    *) [[ $rc != 0 && ! -s calls ]] ;;
  esac
  echo "PASS $scenario"
done
