#!/usr/bin/env bash
# Tạo tài khoản HR mới hoặc đổi mật khẩu. Dùng: ./dat-mat-khau-hr.sh email. Mật khẩu gõ vào không hiện trên màn hình.
set -euo pipefail
cd "$(dirname "$0")"
EMAIL="${1:?Dùng: ./dat-mat-khau-hr.sh email}"
read -rsp "Mật khẩu mới cho $EMAIL (ít nhất 8 ký tự): " M; echo
read -rsp "Gõ lại lần nữa: " M2; echo
[ "$M" = "$M2" ] || { echo "Hai lần gõ khác nhau, chưa đổi gì."; exit 1; }
[ "${#M}" -ge 8 ] || { echo "Mật khẩu ngắn quá, chưa đổi gì."; exit 1; }
# Mật khẩu đi qua đường ống dạng base64, không nằm trong lệnh; đổi xong thì mọi phiên cũ phải đăng nhập lại
{ echo "\\set email '${EMAIL//\'/}'"; echo "\\set m '$(printf %s "$M" | base64 -w0)'"; cat <<'SQL'
begin;
insert into public.hr_users (email, password_hash) values (lower(btrim(:'email')), crypt(convert_from(decode(:'m', 'base64'), 'utf8'), gen_salt('bf', 10)))
  on conflict (email) do update set password_hash = excluded.password_hash, active = true;
delete from public.hr_sessions where email = lower(btrim(:'email'));
commit;
SQL
} | docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q
echo "Xong. Đăng nhập lại trên web bằng mật khẩu mới."
