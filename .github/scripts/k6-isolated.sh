#!/usr/bin/env bash
set -euo pipefail
tag="apro-k6-${GITHUB_RUN_ID:-$$}-${GITHUB_RUN_ATTEMPT:-1}"
tool=grafana/k6@sha256:3656673de3f30424e8ebcfa46acd9558d83b6a43612d0f668ffeac953950c6c7
network=$(docker network create --internal "$tag")
cleanup() {
  for id in "${api_id:-}" "${db_id:-}"; do
    if [[ -n $id ]]; then docker rm -fv "$id" >/dev/null; fi
  done
  docker network rm "$network" >/dev/null
}
trap cleanup EXIT
export POSTGRES_PASSWORD DATABASE_URL PASSWORD_RESET_OTP_SECRET
POSTGRES_PASSWORD=$(openssl rand -hex 24)
DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@db:5432/postgres"
PASSWORD_RESET_OTP_SECRET=$(openssl rand -hex 32)
db_id=$(docker run -d --network "$network" --network-alias db -e POSTGRES_PASSWORD postgres:17-alpine)
for i in {1..40}; do
  if docker exec "$db_id" pg_isready -h 127.0.0.1 -U postgres -q; then break; fi
  sleep 1
done
api_id=$(docker run -d --network "$network" --network-alias api -e DATABASE_URL -e PASSWORD_RESET_OTP_SECRET "${1:?runtime image required}")
ready=false
for i in {1..30}; do
  if docker exec "$api_id" node -e 'fetch("http://127.0.0.1:3002/health/db").then(async r=>process.exit((await r.json()).status==="ok"?0:1)).catch(()=>process.exit(1))'; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]]
docker run --rm -i --network "$network" -e K6_NO_USAGE_REPORT=true "$tool" run --quiet - <.github/scripts/k6-check.js | tee k6-report.txt
