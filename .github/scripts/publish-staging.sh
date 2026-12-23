#!/usr/bin/env bash
set -euo pipefail

# Retry only registry operations, never a broken build or an authorization error.
registry_copy() {
  local service=$1 phase=$2 attempt log
  shift 2
  log="$work/$service-$phase.log"
  for attempt in 1 2 3; do
    echo "$service $phase attempt $attempt/3"
    if skopeo copy --authfile "$work/auth.json" "$@" >"$log" 2>&1; then
      return 0
    fi
    cat "$log" >&2
    if (( attempt == 3 )) || ! grep -Eiq 'unknown blob|blob unknown|blob_unknown|manifest unknown|manifest_unknown|too many requests|status code: (429|50[0234])|timeout|connection reset|unexpected EOF|temporarily unavailable' "$log"; then
      return 1
    fi
    sleep "$((10 * attempt))"
  done
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
printf '%s' "$GH_TOKEN" | skopeo login --authfile "$work/auth.json" -u "$GITHUB_ACTOR" --password-stdin ghcr.io
unset GH_TOKEN
for service in backend frontend; do
  image="ghcr.io/chaukimluong/apro-$service"
  tag="$image:$GITHUB_SHA"
  archive="$work/$service.tar"
  docker buildx build --load --platform linux/amd64 --target runtime \
    --label "org.opencontainers.image.source=$GITHUB_SERVER_URL/$GITHUB_REPOSITORY" \
    --label "org.opencontainers.image.revision=$GITHUB_SHA" \
    -t "$tag" "$service"
  docker save -o "$archive" "$tag"
  if [[ -n "${SCAN_PATH:-}" ]]; then bash .github/scripts/scan-image.sh "$service" "$archive"; fi
  registry_copy "$service" upload --digestfile "$work/$service.digest" \
    "docker-archive:$archive" "docker://$tag"
  digest=$(<"$work/$service.digest")
  [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo "Invalid $service digest" >&2; exit 1; }

  # Read back the full image by immutable digest without using the Docker cache.
  registry_copy "$service" verify --preserve-digests \
    "docker://$image@$digest" "dir:$work/$service"
  printf '%s  %s\n' "${digest#sha256:}" "$work/$service/manifest.json" | sha256sum --check --status
  echo "Verified $image@$digest"
  echo "$service=$digest" >> "$work/outputs"
  echo "- Verified $image@$digest" >> "$GITHUB_STEP_SUMMARY"
done
cat "$work/outputs" >> "$GITHUB_OUTPUT"
