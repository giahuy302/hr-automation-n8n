# Nhật ký kiểm thử WF2 — Onboarding & Đào tạo

Tài liệu ghi nhận các kịch bản kiểm thử cho workflow `wf2-onboarding.json` và các màn hình Onboarding, Nhân viên trên HR Portal.

## Điều kiện chuẩn bị

- Bảng `onboarding_templates` và `courses` đã có dữ liệu mẫu cho từng `job_id`.
- Bảng `app_settings` cấu hình đầy đủ `webhook_base`, `link_secret`, `hr_notify_email` và `proof_drive_folder_id`.
- Credential Postgres, Google Gemini, Google Drive và Gmail trên n8n đã được kết nối.

## Case 1 — Tiếp nhận ứng viên `hired` và bỏ qua khi không có ứng viên mới

- Chạy nhánh A khi chưa có ứng viên `hired` mới: nhánh `Log: không có ứng viên mới` ghi nhận bản ghi bỏ qua vào `automation_logs` và không tạo trùng hồ sơ.
- Chuyển một ứng viên sang `hired`: nhánh A tạo đồng bộ `employees` (`EMP-xxxx`), `onboarding_tasks` (`OB-xxxx`) và `trainings` (`TRN-xxxx`) trong cùng giao dịch.
