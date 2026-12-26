# Nhật ký kiểm thử WF2 — Onboarding & Đào tạo

Tài liệu ghi nhận các kịch bản kiểm thử cho workflow `wf2-onboarding.json` và các màn hình Onboarding, Nhân viên trên HR Portal.

## Điều kiện chuẩn bị

- Bảng `onboarding_templates` và `courses` đã có dữ liệu mẫu cho từng `job_id`.
- Bảng `app_settings` cấu hình đầy đủ `webhook_base`, `link_secret`, `hr_notify_email` và `proof_drive_folder_id`.
- Credential Postgres, Google Gemini, Google Drive và Gmail trên n8n đã được kết nối.

## Case 1 — Tiếp nhận ứng viên `hired` và bỏ qua khi không có ứng viên mới

- Chạy nhánh A khi chưa có ứng viên `hired` mới: nhánh `Log: không có ứng viên mới` ghi nhận bản ghi bỏ qua vào `automation_logs` và không tạo trùng hồ sơ.
- Chuyển một ứng viên sang `hired`: nhánh A tạo đồng bộ `employees` (`EMP-xxxx`), `onboarding_tasks` (`OB-xxxx`) và `trainings` (`TRN-xxxx`) trong cùng giao dịch.

## Case 2 — Chuẩn hóa gợi ý khoá học bằng AI

- Kiểm tra `AI: gợi ý lộ trình đào tạo` chỉ giữ lại các `course_id` hợp lệ tồn tại trong `courses` và không trùng với khoá đã gán từ template.
- Xác nhận bản ghi tạo thêm lưu `source = 'ai_suggested'` trong bảng `trainings`.

## Case 3 — Nhắc việc định kỳ và đồng bộ quyền công cụ (Nhánh B)

- Tạo đầu việc sắp đến hạn và quá hạn: chạy `Quét tiến độ onboarding` xác nhận cập nhật `last_reminded_on` và không gửi lại trong thời gian `reminder_cooldown_days`.
- Hoàn tất đầu việc nhóm `access`: xác nhận `employees.tools_access` chuyển từ `pending` sang `confirmed`.

## Case 4 — Nhân viên nộp báo cáo và tệp minh chứng (Nhánh G)

- Gửi báo cáo qua `/webhook/bao-cao-task-pg` kèm tệp đính kèm: xác nhận tệp được tải lên Drive và lưu `proof_name`, `proof_url`.
- Xác nhận đầu việc chuyển sang `submitted`, hiện trong mục `Báo cáo chờ duyệt` trên HR Portal và gửi mail mời HR duyệt.

## Case 5 — Từ chối chữ ký sai hoặc thiếu minh chứng bắt buộc

- Thay đổi tham số chữ ký trên URL báo cáo: node `Kiểm tra báo cáo` trả trang lỗi và không cập nhật Postgres.
- Khi `require_proof = true` mà không đính kèm tệp/link: hệ thống yêu cầu bổ sung minh chứng thay vì chuyển sang `submitted`.

## Case 6 — HR duyệt hoặc trả lại báo cáo đầu việc (Nhánh H)

- Bấm `Duyệt` trên màn hình Onboarding: kiểm tra action `task.review` (`decision = 'approve'`) chuyển đầu việc sang `done` và ghi `completed_on`.
- Bấm `Trả lại` kèm nhận xét: đầu việc quay về `in_progress`, lưu `hr_review = 'returned'`, `hr_note` và gửi email thông báo để nhân viên nộp lại.

## Case 7 — Tự động chuyển chính thức khi hết thử việc (Nhánh C)

- Đặt nhân viên thử việc đủ 90 ngày nhưng còn đầu việc chưa `done`: nhánh C giữ nguyên `probation`.
- Hoàn tất đủ checklist và khoá học bắt buộc: chạy nhánh C xác nhận `employment_status` chuyển sang `official` và gửi mail chúc mừng.

## Case 8 — Giao diện duyệt báo cáo & trả lại trên trang Onboarding

- Kiểm tra danh sách `Báo cáo chờ duyệt` sắp xếp theo `submitted_at` và hiển thị liên kết tệp minh chứng (`proofUrl`).
- Mở hộp thoại `Trả lại`: nút `Gửi nhận xét` chỉ bật khi đã nhập nội dung nhận xét cho nhân viên.

## Case 9 — Nhắc việc thủ công từ trang Onboarding và Nhân viên

- Bấm nút `Nhắc` trên thẻ `Việc quá hạn` hoặc trong ngăn kéo hồ sơ nhân viên (`useRemindEmployee`).
- Xác nhận `employee.remind` kích hoạt nhánh nhắc việc của WF2 và hiển thị toast kết quả trên giao diện.

## Case 10 — Lọc phòng ban, tìm kiếm và theo dõi thử việc trên trang Nhân viên

- Thử lọc theo phòng ban và tìm theo tên trên `frontend/src/pages/Employees.jsx`: thẻ nhân viên cập nhật đúng trạng thái trễ/vướng/đúng tiến độ.
- Đối chiếu số ngày thử việc còn lại (`daysBetween`) và tiến độ checklist với dữ liệu trong Postgres.

## Tổng kết smoke test cuối kỳ (WF2 & Onboarding)

- Xác nhận luồng khép kín: ứng viên `hired` -> tạo `employees`/`onboarding_tasks`/`trainings` -> nhắc việc -> nộp báo cáo -> HR duyệt -> đủ điều kiện chuyển `official` hoạt động ổn định.
- Kiểm tra giao diện `frontend/src/pages/Onboarding.jsx` và `frontend/src/pages/Employees.jsx` đồng bộ đúng dữ liệu với Postgres.

## Tài liệu tham chiếu

- [Ghi chú WF2 — Onboarding & Đào tạo](wf2-notes.md)
- [Checklist vận hành WF2](wf2-checklist.md)
