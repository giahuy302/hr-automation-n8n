#!/bin/sh
# Áp dụng .env vào database: mật khẩu của backend, khoá của n8n, tài khoản HR, email, địa chỉ web. Chạy lại bao nhiêu lần cũng được.
set -eu
. /khoa/api.env; . /khoa/bam.env
PGPASSWORD=$(cat /khoa/postgres); export PGPASSWORD HR_API_PASSWORD BAM_BACKEND BAM_GEMINI
case "$HR_EMAIL" in *@*.*) ;; *) echo "HR_EMAIL trong .env chưa đúng dạng email: $HR_EMAIL"; exit 1;; esac
[ "${#HR_PASSWORD}" -ge 8 ] || { echo "HR_PASSWORD trong .env cần ít nhất 8 ký tự."; exit 1; }
# Chỉ ghi đè email và địa chỉ khi .env đổi, để không xoá thứ HR đã sửa ở trang Cài đặt
MOI="$HR_EMAIL|$PORTAL_URL|$SO_TAY_FILE_ID"; CU=$(cat /khoa/da-ap-dung 2>/dev/null || true); DOI=$([ "$MOI" = "$CU" ] && echo false || echo true)
EMAIL_CU=${CU%%|*}; export EMAIL_CU="${EMAIL_CU:-hr@abctech.example}"

psql -h db -U postgres -v ON_ERROR_STOP=1 -v doi="$DOI" -q -o /dev/null <<'SQL'
\getenv api_pw HR_API_PASSWORD
\getenv bam_backend BAM_BACKEND
\getenv bam_gemini BAM_GEMINI
\getenv email HR_EMAIL
\getenv email_cu EMAIL_CU
\getenv mat_khau HR_PASSWORD
\getenv web PORTAL_URL
\getenv so_tay SO_TAY_FILE_ID
begin;
alter role hr_api password :'api_pw';
insert into public.api_clients (client_id, name, scope, key_hash) values
  ('n8n', 'n8n trên máy này', 'n8n', :'bam_backend'), ('gemini', 'n8n gọi cổng Gemini', 'gemini', :'bam_gemini')
  on conflict (client_id) do update set key_hash = excluded.key_hash, active = true;
insert into public.hr_users (email, password_hash) values (lower(:'email'), crypt(:'mat_khau', gen_salt('bf', 10)))
  on conflict (email) do update set password_hash = excluded.password_hash, active = true
  where hr_users.password_hash <> crypt(:'mat_khau', hr_users.password_hash) or not hr_users.active;
\if :doi
  update public.hr_users set active = false where email = lower(:'email_cu') and email <> lower(:'email'); -- đổi email thì tài khoản cũ hết dùng
  update public.app_settings set value = to_jsonb(:'email'::text) where key in ('hr_notify_email', 'demo_email');
  update public.app_settings set value = to_jsonb(:'web'::text) where key = 'portal_url';
  update public.app_settings set value = to_jsonb(:'so_tay'::text) where key = 'handbook_file_id';
  update public.handbook_chunks set content = replace(content, :'email_cu', :'email') where content like '%' || :'email_cu' || '%';
\endif
commit;
SQL
printf %s "$MOI" > /khoa/da-ap-dung

if [ "$DU_LIEU_MO_PHONG" = co ]; then
  psql -h db -U postgres -v ON_ERROR_STOP=1 -Atq <<'SQL'
select to_regnamespace('mo_phong') is not null as can_nap \gset
\if :can_nap
  begin;
  select 'Đã nạp dữ liệu mô phỏng: ' || (kq ->> 'ung_vien') || ' ứng viên.' from (select mo_phong.nap() as kq) x;
  set client_min_messages = warning;
  drop schema mo_phong cascade;
  commit;
\endif
SQL
fi
echo "Database sẵn sàng. Đăng nhập cổng HR bằng $HR_EMAIL."
