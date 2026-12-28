#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export STAGING_EVIDENCE="$tmp/check.txt"
curl() {
  local file
  while [[ "$1" != --output ]]; do shift; done
  file=$2
  case "${!#}" in
    */db)
      case "$scenario" in
        offline) return 28 ;;
        unhealthy) echo '{"status":"fail"}' >"$file" ;;
        invalid) echo 'invalid' >"$file" ;;
        empty) : >"$file" ;;
        *) echo '{"status":"ok"}' >"$file" ;;
      esac
      [[ "$scenario" == unavailable ]] && echo 503 || echo 200 ;;
    */login)
      if [[ "$scenario" == blank ]]; then : >"$file"; else echo '<html lang="vi">private</html>' >"$file"; fi
      [[ "$scenario" == redirect ]] && echo 302 || echo 200 ;;
    *) return 1 ;;
  esac
}
export -f curl
for scenario in ok offline unavailable unhealthy invalid empty blank redirect; do
  export scenario
  : >"$STAGING_EVIDENCE"
  if bash .github/scripts/check-staging.sh >"$tmp/log" 2>&1; then
    [[ "$scenario" == ok ]]
    [[ $(grep -c 'body validated' "$STAGING_EVIDENCE") == 2 ]]
  else
    [[ "$scenario" != ok ]]
    case "$scenario" in
      offline) grep -q 'curl_exit=28' "$STAGING_EVIDENCE" ;;
      unavailable) grep -q 'HTTP 503' "$STAGING_EVIDENCE" ;;
      redirect) grep -q 'HTTP 302' "$STAGING_EVIDENCE" ;;
      *) grep -q 'body validation failed' "$STAGING_EVIDENCE" ;;
    esac
  fi
  if grep -q private "$STAGING_EVIDENCE"; then exit 1; fi
  echo "PASS $scenario"
done
