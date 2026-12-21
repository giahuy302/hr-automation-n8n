#!/usr/bin/env bash
# Máy chủ: nạp mọi luồng trong một thư mục vào n8n, bật đúng các luồng của đồ án rồi khởi động lại n8n. Dùng: ./nap-luong.sh thu-muc
# Email và địa chỉ web trong tệp luồng là giá trị mẫu, lệnh này thay bằng giá trị thật của máy chủ.
set -euo pipefail
cd "$(dirname "$0")"; . ./.env
LUONG='hrTD1NhanHoSoAI1 hrTD2MoiChonGio1 hrTD4ThuKetQua01 hrOB1TaoChecklst hrOB2NhacViec001 hrOB3XuLyBaoCao1 hrOB4HetThuViec1 hrPH1NhacPhanHoi hrPH2AiPhanTich1 hrPH3ViecHoTro01 hrPH4TroLyHR0001 hrHD1NapSoTay001 hrHD2HoiDapSoTay hrHD3TraSoTay001 hrChungDieuPhoi1 hrChungLoi000001'
EMAIL=$(docker compose exec -T db psql -U postgres -Atc "select value #>> '{}' from public.app_settings where key = 'hr_notify_email'" </dev/null)
[[ "$EMAIL" == *@*.* ]] || { echo "Chưa đọc được email HR trong app_settings, chưa nạp gì."; exit 1; }
TAM=$(mktemp -d); trap 'rm -rf "$TAM"' EXIT
find "$1" -name '*.json' -not -path '*/ban-cu/*' -exec cp {} "$TAM/" \;
sed -i "s|hr@abctech\.example|$EMAIL|g; s|http://localhost:5173|https://$PORTAL_DOMAIN,https://hr.$BASE_DOMAIN|g" "$TAM"/*.json
chmod -R a+rX "$TAM"
docker compose exec -T -u root n8n rm -rf /tmp/luong </dev/null
docker compose cp "$TAM" n8n:/tmp/luong >/dev/null 2>&1
docker compose exec -T n8n sh -c "n8n import:workflow --separate --input=/tmp/luong 2>&1 | tail -1; for id in $LUONG; do n8n publish:workflow --id=\$id >/dev/null 2>&1 || echo \"chưa bật được \$id\"; done" </dev/null
docker compose restart -t 5 n8n runners 2>/dev/null
echo "Đã nạp luồng, n8n đang khởi động lại."
