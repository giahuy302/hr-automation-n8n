# Ghi chú API & Webhook n8n

Tài liệu tóm tắt các luồng tích hợp giữa HR Portal và n8n.

## Nguyên tắc xác thực

- Mọi yêu cầu từ frontend gửi kèm Supabase JWT qua header `Authorization: Bearer <token>`.
- API kiểm tra email người dùng có nằm trong `app_settings.hr_accounts` trước khi thực thi.

## Nhóm action chính

- **Tuyển dụng (WF1)**: `invite_interview`, `hold_candidate`, `reject_candidate`, `remind_candidate`, `hire_candidate`.
- **Onboarding (WF2)**: `approve_onboarding`, `reject_onboarding`, `remind_onboarding`.
- **Phản hồi (WF3)**: `approve_support`, `decline_support`.

## Biến môi trường & Credential cần thiết

- Supabase Project URL & Publishable Key (frontend)
- Postgres connection string cho n8n
- Google Calendar & Gmail OAuth2 cho lịch phỏng vấn và gửi mail

## Lưu ý xử lý lỗi phía client

- Khi webhook n8n trả về `ok: false`, `callApi` hiển thị trực tiếp `body.message` lên giao diện.
- Nếu mất kết nối mạng, hiển thị thông báo kiểm tra lại đường truyền tới n8n.

## Kiểm tra phiên bản workflow

- Giao diện HR Portal gọi trực tiếp webhook đang active trên n8n cloud; cần lưu và publish sau khi chỉnh sửa node.
