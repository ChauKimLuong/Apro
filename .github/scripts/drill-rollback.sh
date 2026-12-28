#!/usr/bin/env bash
# Disposable GitHub runner only. Never touch the staging host or its volumes.
set -euo pipefail
source .github/scripts/approved-release.sh
[[ "$API_IMAGE" =~ ^sha256:[0-9a-f]{64}$ && "$WEB_IMAGE" =~ ^sha256:[0-9a-f]{64}$ ]]
[[ "$revision" != "$GITHUB_SHA" ]]
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
net="apro-drill-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
db="$net-db"
be="$net-api"
fe="$net-web"
cleanup() {
  docker rm -fv "$fe" "$be" "$db" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  rm -rf "$DOCKER_CONFIG"
}
docker network create --internal "$net" >/dev/null
trap cleanup EXIT
printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
unset GH_TOKEN
repo=ghcr.io/chaukimluong/apro
pull() {
  local ref="$repo-$1@$2"
  docker pull "$ref" >/dev/null
  [[ $(docker image inspect -f '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$ref") == "$3" ]]
}
pull backend "$api" "$revision"
pull frontend "$web" "$revision"
pull backend "$API_IMAGE" "$GITHUB_SHA"
pull frontend "$WEB_IMAGE" "$GITHUB_SHA"
echo 'Both image pairs pulled by digest and revision checked'
export POSTGRES_PASSWORD PASSWORD_RESET_OTP_SECRET DATABASE_URL
POSTGRES_PASSWORD=$(openssl rand -hex 24)
PASSWORD_RESET_OTP_SECRET=$(openssl rand -hex 32)
DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@db:5432/postgres"
dbid=$(docker run -d --name "$db" --network "$net" --network-alias db -e POSTGRES_PASSWORD postgres:17-alpine)
sql() { docker exec "$db" psql -U postgres -At -v ON_ERROR_STOP=1 -c "$1"; }
for i in {1..30}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
sql "CREATE TABLE marker (id bigint primary key); INSERT INTO marker VALUES ($GITHUB_RUN_ID);"
# A health query alone cannot catch an older Prisma client rejecting a new enum value.
sql "CREATE TYPE permission_code AS ENUM ('REQUEST_LOOKUP');
     CREATE TABLE permissions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code permission_code, name text);
     INSERT INTO permissions (code, name) VALUES ('REQUEST_LOOKUP', 'Lookup');"
check_catalog() {
  docker exec -i "$be" node <<'NODE'
const { DatabaseService } = require('./dist/database/database.service');
const db = new DatabaseService({ getOrThrow: () => process.env.DATABASE_URL });
db.permission.findMany({select: {code: true}}).then(rows => {
  require('node:assert/strict').equal(rows[0]?.code, 'REQUEST_LOOKUP');
  console.log('Catalog read passed for REQUEST_LOOKUP');
}).finally(() => db.onModuleDestroy());
NODE
}
start_pair() {
  docker run -d --name "$be" --network "$net" --network-alias backend -e DATABASE_URL \
    -e PASSWORD_RESET_OTP_SECRET "$repo-backend@$1" >/dev/null
  docker run -d --name "$fe" --network "$net" -e APRO_API_URL="$3" "$repo-frontend@$2" >/dev/null
}
probe() {
  docker exec "$fe" node -e 'fetch("http://127.0.0.1:3000/"+process.argv[1],{redirect:"manual",signal:AbortSignal.timeout(4000)}).then(async r=>console.log(r.ok && process.argv[1]==="api/health/db" && (await r.json()).status!=="ok" ? 0 : r.status)).catch(()=>console.log(0))' "$1"
}
ready() {
  for i in {1..30}; do
    if [[ $(probe login) == 200 && $(probe api/health/db) == 200 ]]; then return 0; fi
    sleep 1
  done
  return 1
}
restore_pair() {
  docker rm -f "$fe" "$be" >/dev/null
  start_pair "$api" "$web" http://backend:3002
  ready
}
start_pair "$api" "$web" http://backend:3002
ready
check_catalog
echo "Baseline $version login=200 db=200"
docker rm -f "$fe" "$be" >/dev/null
# Inject a bad upstream only in the disposable frontend.
start_pair "$API_IMAGE" "$WEB_IMAGE" http://127.0.0.1:31999
for i in {1..30}; do
  if [[ $(probe login) == 200 ]]; then break; fi
  sleep 1
done
[[ $(probe login) == 200 ]]
check_catalog
status=$(probe api/health/db)
echo "Candidate $GITHUB_SHA login=200 db=$status"
if [[ "$status" == 503 ]]; then
  start=$SECONDS
  restore_pair
  check_catalog
else
  echo 'Expected the controlled 503, drill is inconclusive' >&2
  exit 1
fi
[[ $(docker inspect -f '{{.Config.Image}}' "$be") == "$repo-backend@$api" ]]
[[ $(docker inspect -f '{{.Config.Image}}' "$fe") == "$repo-frontend@$web" ]]
[[ $(docker inspect -f '{{.Id}}' "$db") == "$dbid" && $(sql 'SELECT id FROM marker') == "$GITHUB_RUN_ID" ]]
echo "Restored $version login=200 db=200 same_db=true marker=preserved elapsed=$((SECONDS-start))s" | tee -a "$GITHUB_STEP_SUMMARY"
