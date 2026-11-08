# Nhật ký kiểm thử hệ thống

Ghi nhận các đợt kiểm thử luồng n8n, Supabase RLS và giao diện HR Portal.

## Đợt 1 — Kiểm thử webhook cổng HR

- Xác nhận CORS cho phép `http://localhost:5173` và `http://127.0.0.1:5173`.
- Kiểm tra phản hồi JSON `{ ok, message }` khi token hết hạn.
