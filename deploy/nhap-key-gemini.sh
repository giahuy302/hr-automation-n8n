#!/usr/bin/env bash
# Máy chủ: nhập key Gemini cho cổng Gemini của backend. Trên máy cá nhân thì điền thẳng vào .env ở gốc repo.
# Key gõ vào không hiện trên màn hình, chỉ lưu ở .env.gemini (chỉ tài khoản này đọc được).
set -euo pipefail
cd "$(dirname "$0")"; umask 077
KEYS=()
# Hỏi Google xem key có gọi được đúng mô hình đang dùng không. In "mã|lý do", không in key.
thu() {
  printf 'header = "x-goog-api-key: %s"\n' "$1" | curl -s -m 20 -K - -H 'content-type: application/json' -w '\n%{http_code}' \
    -d '{"contents":[{"parts":[{"text":"xin chào"}]}]}' 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:countTokens' |
    python3 -I -c 'import sys,json
body,_,ma=sys.stdin.read().rpartition("\n")
try: e=json.loads(body).get("error",{}); ly=(e.get("status","")+" "+e.get("message","")[:160]).strip()
except Exception: ly=""
print(ma+"|"+ly)' || echo '000|không gọi được Google'
}
for n in 1 2 3; do
  while :; do
    read -rsp "Dán key Gemini $n rồi Enter (để trống nếu hết): " K; echo
    [ -z "$K" ] && break 2
    K="${K##*=}"; K=$(printf %s "$K" | sed 's/\x1b\[20[01]~//g' | tr -cd 'A-Za-z0-9._-')   # bỏ dấu cách, ngoặc kép, phần "TÊN=" lỡ dán kèm
    [ "${#K}" -ge 30 ] || { echo "  chỉ nhận được ${#K} ký tự, chưa đủ một key. Chép lại cả key rồi dán."; continue; }
    trung=0; for x in "${KEYS[@]:-}"; do [ "$x" = "$K" ] && trung=1; done
    [ $trung = 1 ] && { echo "  key này vừa nhập rồi, dán key khác."; continue; }
    kq=$(thu "$K"); ma="${kq%%|*}"
    case "$ma" in
      200|429) echo "  key $n dùng được (${#K} ký tự)"; KEYS+=("$K"); break;;
      *) echo "  Google không nhận key này (${#K} ký tự, mã $ma): ${kq#*|}"; echo "  Dán key khác, hoặc để trống rồi Enter để dừng ở đây.";;
    esac
  done
done
[ ${#KEYS[@]} -gt 0 ] || { echo "Chưa có key nào, không đổi gì."; exit 1; }
for i in "${!KEYS[@]}"; do echo "GEMINI_KEY_$((i+1))=${KEYS[$i]}"; done > .env.gemini
docker compose up -d api 2>/dev/null
echo "Xong: ${#KEYS[@]} key nằm trên máy chủ. Thay key thì chạy lại lệnh này, không cần sửa n8n."
