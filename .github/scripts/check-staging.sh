#!/usr/bin/env bash
set -euo pipefail
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
record() {
  printf '%s\n' "$1"
  if [[ -n "${STAGING_EVIDENCE:-}" ]]; then
    printf '%s\n' "$1" >> "$STAGING_EVIDENCE"
  fi
}
for route in api/health/db login; do
  code=$(curl --retry 4 --retry-max-time 60 --connect-timeout 5 --max-time 10 \
    --silent --show-error --output "$work/body" --write-out '%{http_code}' \
    "https://staging.aproapro.cv/$route") || {
      rc=$?
      record "$(date -u +%FT%TZ) /$route curl_exit=$rc"
      exit "$rc"
    }
  record "$(date -u +%FT%TZ) /$route HTTP $code"
  [[ "$code" == 200 ]] || exit 1
  if ! {
    if [[ "$route" == api/health/db ]]; then
      jq -es 'length == 1 and .[0].status == "ok"' "$work/body" >/dev/null 2>&1
    else
      grep -Eiq '<html([[:space:]]|>)' "$work/body"
    fi
  }; then
    record "/$route body validation failed"
    exit 1
  fi
  record "/$route body validated"
done
