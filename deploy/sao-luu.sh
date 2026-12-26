#!/usr/bin/env bash
# Sao lưu database và tệp gốc vào ~/sao-luu/hang-ngay, giữ 14 bản gần nhất.
# Khôi phục: docker compose exec -T db pg_restore -U postgres -d postgres --clean --if-exists -1 < tệp.dump
set -euo pipefail
cd "$(dirname "$0")"; umask 077
D=~/sao-luu/hang-ngay; mkdir -p "$D"; N=$(date +%F-%H%M)
docker compose exec -T db pg_dump -U postgres -Fc postgres > "$D/$N.dump.tam" && mv "$D/$N.dump.tam" "$D/$N.dump"
docker compose exec -T api tar cf - -C /data files | gzip > "$D/$N-tep.tgz"
ls -1t "$D"/*.dump | tail -n +15 | xargs -r rm -f; ls -1t "$D"/*-tep.tgz | tail -n +15 | xargs -r rm -f
echo "Đã sao lưu: $D/$N.dump"
