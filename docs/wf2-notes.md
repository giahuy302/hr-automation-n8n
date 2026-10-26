# Ghi chú WF2 — Onboarding & Đào tạo

Tài liệu tóm tắt luồng xử lý của `workflows/wf2-onboarding.json` và các màn hình Onboarding, Nhân viên trên HR Portal.

## 1. Nhánh A — Tiếp nhận nhân viên mới (`08:00` hằng ngày)

- Trigger `Lịch A — 08:00 hằng ngày` (hoặc `Chạy thủ công A`) đọc các ứng viên trạng thái `hired` chưa có bản ghi trong `employees`.
- Node `Dựng gói onboarding` tổng hợp checklist theo `onboarding_templates` của từng `job_id` trước khi lưu đồng bộ `employees`, `onboarding_tasks` và `trainings` trong một giao dịch.
