# Ghi chú API & Webhook n8n

Tài liệu tóm tắt các luồng tích hợp giữa HR Portal và n8n.

## Nguyên tắc xác thực

- Mọi yêu cầu từ frontend gửi kèm Supabase JWT qua header `Authorization: Bearer <token>`.
- API kiểm tra email người dùng có nằm trong `app_settings.hr_accounts` trước khi thực thi.
