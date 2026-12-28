#!/usr/bin/env bash
set -euo pipefail
service=$1
[[ $service == backend || $service == frontend ]]
archive=$(realpath "$2")
dir=${SCAN_PATH:?}
mkdir -p "$dir"
# Give the scanner only an archive, not the Docker socket or GHCR credentials.
scanner=aquasec/trivy@sha256:bcc376de8d77cfe086a917230e818dc9f8528e3c852f7b1aff648949b6258d1c
docker run --rm --network none -v "$archive:/input.tar:ro" \
  -v apro-scan-db:/root/.cache/trivy "$scanner" image --input /input.tar \
  --skip-db-update --offline-scan --scanners vuln --no-progress --format json \
  --severity HIGH,CRITICAL > "$dir/$service.json"
jq -e '.ArtifactType=="container_image" and (.Results|type=="array" and length>0)' "$dir/$service.json" >/dev/null
for sev in HIGH CRITICAL; do
  n=$(jq --arg sev "$sev" '[.Results[].Vulnerabilities[]? | select(.Severity==$sev)] | length' "$dir/$service.json")
  echo "$service $sev=$n" | tee -a "$GITHUB_STEP_SUMMARY"
  if (( n > 0 )); then echo "::warning title=Trivy $service::$n $sev findings. Review scan artifact."; fi
done
