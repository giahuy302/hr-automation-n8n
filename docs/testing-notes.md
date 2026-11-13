# Nhật ký kiểm thử hệ thống

Ghi nhận các đợt kiểm thử luồng n8n, Supabase RLS và giao diện HR Portal.

## Đợt 1 — Kiểm thử webhook cổng HR

- Xác nhận CORS cho phép `http://localhost:5173` và `http://127.0.0.1:5173`.
- Kiểm tra phản hồi JSON `{ ok, message }` khi token hết hạn.

## Đợt 2 — Kiểm thử đồng bộ workflow

- Kiểm tra lại mapping credential sau khi đồng bộ 4 file JSON trong `workflows/`.
- Đảm bảo node gọi Supabase dùng đúng schema `public`.

## Đợt 3 — Kiểm thử luồng tuyển dụng (WF1)

- Nộp hồ sơ mẫu qua form n8n, kiểm tra AI chấm điểm kỹ năng theo `job_skills.weight`.
- Xác nhận trạng thái chuyển từ `received` sang `awaiting_hr` qua Realtime.
