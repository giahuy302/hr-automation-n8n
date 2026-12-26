#!/bin/sh
# Chuẩn bị rồi mở n8n: nạp khoá, nạp 16 luồng (chỉ khi luồng hoặc .env đổi), tạo tài khoản chủ từ .env.
set -eu
. /khoa/n8n.env
KHOA_BACKEND="$KHOA_BACKEND" KHOA_GEMINI="$KHOA_GEMINI" node /cai-dat/n8n-nap-luong.mjs
N8N_INSTANCE_OWNER_PASSWORD_HASH=$(cd /usr/local/lib/node_modules/n8n && node -e 'process.stdout.write(require("bcryptjs").hashSync(process.env.HR_PASSWORD, 10))')
export N8N_RUNNERS_AUTH_TOKEN N8N_INSTANCE_OWNER_PASSWORD_HASH
export N8N_INSTANCE_OWNER_MANAGED_BY_ENV=true N8N_INSTANCE_OWNER_EMAIL="$HR_EMAIL" N8N_INSTANCE_OWNER_FIRST_NAME=HR N8N_INSTANCE_OWNER_LAST_NAME='ABC Tech'
unset HR_PASSWORD
exec /docker-entrypoint.sh
