# Ghi chú WF2 — Onboarding & Đào tạo

Tài liệu tóm tắt luồng xử lý của `workflows/wf2-onboarding.json` và các màn hình Onboarding, Nhân viên trên HR Portal.

## 1. Nhánh A — Tiếp nhận nhân viên mới (`08:00` hằng ngày)

- Trigger `Lịch A — 08:00 hằng ngày` (hoặc `Chạy thủ công A`) đọc các ứng viên trạng thái `hired` chưa có bản ghi trong `employees`.
- Node `Dựng gói onboarding` tổng hợp checklist theo `onboarding_templates` của từng `job_id` trước khi lưu đồng bộ `employees`, `onboarding_tasks` và `trainings` trong một giao dịch.
- Khi bật cấu hình `training_ai`, node `AI: gợi ý lộ trình đào tạo` (kết nối `Google Gemini Chat Model`) đề xuất bổ sung khoá học từ danh mục `courses` hiện có.
- Node `Chuẩn hóa gợi ý AI` kiểm tra lại mã khoá học hợp lệ trước khi chèn vào bảng `trainings` với `source = 'ai_suggested'`.
- Sau khi tạo hồ sơ, node `Soạn mail chào mừng` và `Gmail: mail chào mừng` gửi thư hướng dẫn ngày đầu nhận việc cho nhân viên mới.
- Chế độ `wf2_dry_run` và `wf2_send_to_real_email` trong `app_settings` kiểm soát việc gửi mail thật hay chuyển về `demo_email` khi thử nghiệm.
