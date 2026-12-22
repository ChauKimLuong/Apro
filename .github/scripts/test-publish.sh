#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GITHUB_OUTPUT="$tmp/outputs" GITHUB_STEP_SUMMARY="$tmp/summary"
export GITHUB_ACTOR=test GITHUB_SHA=abc GITHUB_SERVER_URL=https://example.org GITHUB_REPOSITORY=demo/test
export GH_TOKEN=dummy
docker(){ echo "$1" >> "$tmp/builds"; }
sleep(){ echo "$1" >> "$tmp/delay"; }
skopeo(){
  if [[ "$1" == login ]]; then cat >/dev/null; return; fi
  shift 3
  if [[ "$1" == --digestfile ]]; then
    if [[ "$4" == *frontend* ]]; then
      case "$scenario" in
        retry) if [[ ! -s "$tmp/delay" ]]; then echo 'unknown blob'; return 1; fi ;;
        denied) echo 'unauthorized'; return 1 ;;
        exhausted) echo 'BLOB_UNKNOWN'; return 1 ;;
        invalid) echo 'bad' >"$2"; return ;;
      esac
    fi
    printf 'sha256:%s' "$(printf manifest | sha256sum | cut -d' ' -f1)" >"$2"
  else
    [[ "$1" == --preserve-digests && "$2" == docker://*@sha256:* ]] || return 1
    mkdir -p "${3#dir:}"
    if [[ "$scenario" == missing ]]; then echo 'blob unknown'; return 1; fi
    printf manifest >"${3#dir:}/manifest.json"
    if [[ "$scenario" == mismatch ]]; then echo bad >"${3#dir:}/manifest.json"; fi
  fi
}
export tmp
export -f docker sleep skopeo
for scenario in ok retry exhausted denied invalid mismatch missing; do
  export scenario
  : >"$tmp/delay"; : >"$tmp/builds"; : >"$GITHUB_OUTPUT"
  if bash .github/scripts/publish-staging.sh >"$tmp/log" 2>&1; then
    [[ "$scenario" == ok || "$scenario" == retry ]]
    [[ $(wc -l <"$GITHUB_OUTPUT") == 2 && $(grep -c buildx "$tmp/builds") == 2 ]]
  else
    [[ "$scenario" != ok && "$scenario" != retry && ! -s "$GITHUB_OUTPUT" ]] || { cat "$tmp/log"; exit 1; }
  fi
  case "$scenario" in
    retry) [[ $(cat "$tmp/delay") == 10 ]] ;;
    missing|exhausted) [[ $(wc -l <"$tmp/delay") == 2 ]] ;;
    *) [[ ! -s "$tmp/delay" ]] ;;
  esac
  echo "PASS $scenario"
done
