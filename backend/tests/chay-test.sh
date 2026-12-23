#!/usr/bin/env bash
# Chạy kiểm thử backend trên Postgres tạm trong Docker, không đụng tới database thật.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=hr-test-db; API=hr-test-api; PG='pgvector/pgvector:pg17'; DENO='denoland/deno:alpine-2.9.10'
trap 'docker rm -f $DB $API >/dev/null 2>&1 || true' EXIT
docker rm -f $DB $API >/dev/null 2>&1 || true
docker build -q -t hr-api:test backend >/dev/null
docker run -d --name $DB -e POSTGRES_HOST_AUTH_METHOD=trust $PG >/dev/null
until docker exec $DB psql -h 127.0.0.1 -U postgres -c 'select 1' >/dev/null 2>&1; do sleep 0.5; done
bam() { printf %s "$1" | sha256sum | cut -d' ' -f1; }
{ cat database/schema.sql database/seed.sql
  echo "update public.app_settings set value = '\"bi-mat-thu-nghiem\"' where key = 'link_secret';"
  echo "insert into public.api_clients (client_id, name, scope, key_hash) values ('n8n', 'Kiểm thử', 'n8n', '$(bam khoa-thu-nghiem-chi-dung-khi-test)'), ('gemini', 'Kiểm thử', 'gemini', '$(bam khoa-gemini-chi-dung-khi-test)');"
  echo "insert into public.hr_users (email, password_hash, active) values ('hr@example.com', crypt('mat-khau-thu', gen_salt('bf', 4)), true), ('nghi@example.com', crypt('mat-khau-thu', gen_salt('bf', 4)), false);"
} | docker exec -i $DB psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q >/dev/null
docker run -d --name $API --network container:$DB -e DATABASE_URL=postgres://hr_api@127.0.0.1:5432/postgres \
  -e SIGN_SECRET=khoa-ky-noi-bo-chi-dung-khi-kiem-thu -e GEMINI_BASE=http://127.0.0.1:9999 -e GEMINI_KEY_1=het-luot -e GEMINI_KEY_2=con-luot hr-api:test >/dev/null
for _ in $(seq 100); do docker exec $API wget -qO- http://127.0.0.1:8000/api/health >/dev/null 2>&1 && break; sleep 0.2; done
deno() { docker run --rm --network container:$DB -v "$PWD/backend:/app:ro" -v hr-deno-cache:/deno-dir --entrypoint deno $DENO "$@"; }
deno check /app/src/index.ts & check=$!
deno test -A --no-check /app/tests/api_test.ts || { docker logs $API 2>&1 | tail -40; exit 1; }
wait $check
