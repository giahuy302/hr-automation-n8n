#!/bin/sh
# Chạy bằng docker-compose.yml ở gốc repo thì mật khẩu nằm trong /khoa/api.env. Trên máy chủ thì đã có sẵn trong biến môi trường.
set -e
if [ -f /khoa/api.env ]; then
  . /khoa/api.env
  export SIGN_SECRET DATABASE_URL="postgres://hr_api:$HR_API_PASSWORD@db:5432/postgres"
fi
exec deno run --cached-only --allow-net --allow-env --allow-read=/data/files --allow-write=/data/files src/index.ts
