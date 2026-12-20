#!/bin/sh
# Sinh mật khẩu và khoá ngẫu nhiên cho riêng máy này. Chỉ làm một lần, chạy lại thì giữ nguyên.
# Hai kho tách nhau: n8n chỉ thấy khoá gọi backend, không thấy mật khẩu database.
set -eu
[ -f /khoa-backend/postgres ] && [ -f /khoa-backend/api.env ] && [ -f /khoa-n8n/n8n.env ] && exit 0
ngau() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
bam() { printf %s "$1" | sha256sum | cut -d' ' -f1; }

[ -f /khoa-backend/postgres ] || ngau > /khoa-backend/postgres
chown postgres:postgres /khoa-backend/postgres && chmod 400 /khoa-backend/postgres

KHOA_BACKEND=$(ngau) KHOA_GEMINI=$(ngau)
printf 'HR_API_PASSWORD=%s\nSIGN_SECRET=%s\n' "$(ngau)" "$(ngau)" > /khoa-backend/api.env
printf 'BAM_BACKEND=%s\nBAM_GEMINI=%s\n' "$(bam "$KHOA_BACKEND")" "$(bam "$KHOA_GEMINI")" > /khoa-backend/bam.env
printf 'KHOA_BACKEND=%s\nKHOA_GEMINI=%s\nN8N_RUNNERS_AUTH_TOKEN=%s\n' "$KHOA_BACKEND" "$KHOA_GEMINI" "$(ngau)" > /khoa-n8n/n8n.env
chmod 444 /khoa-backend/*.env /khoa-n8n/n8n.env
echo "Đã tạo khoá riêng cho máy này."
