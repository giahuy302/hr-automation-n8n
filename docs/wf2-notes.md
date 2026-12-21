# Ghi chú WF2 — Onboarding & Đào tạo

Tài liệu tóm tắt luồng xử lý của `workflows/wf2-onboarding.json` và các màn hình Onboarding, Nhân viên trên HR Portal.

## 1. Nhánh A — Tiếp nhận nhân viên mới (`08:00` hằng ngày)

- Trigger `Lịch A — 08:00 hằng ngày` (hoặc `Chạy thủ công A`) đọc các ứng viên trạng thái `hired` chưa có bản ghi trong `employees`.
- Node `Dựng gói onboarding` tổng hợp checklist theo `onboarding_templates` của từng `job_id` trước khi lưu đồng bộ `employees`, `onboarding_tasks` và `trainings` trong một giao dịch.
- Khi bật cấu hình `training_ai`, node `AI: gợi ý lộ trình đào tạo` (kết nối `Google Gemini Chat Model`) đề xuất bổ sung khoá học từ danh mục `courses` hiện có.
- Node `Chuẩn hóa gợi ý AI` kiểm tra lại mã khoá học hợp lệ trước khi chèn vào bảng `trainings` với `source = 'ai_suggested'`.
- Sau khi tạo hồ sơ, node `Soạn mail chào mừng` và `Gmail: mail chào mừng` gửi thư hướng dẫn ngày đầu nhận việc cho nhân viên mới.
- Chế độ `wf2_dry_run` và `wf2_send_to_real_email` trong `app_settings` kiểm soát việc gửi mail thật hay chuyển về `demo_email` khi thử nghiệm.

## 2. Nhánh B — Quét tiến độ & nhắc việc (`08:30` thứ 2–6)

- Node `B · Đọc tiến độ onboarding (PG)` và `Quét tiến độ onboarding` rà soát các đầu việc chưa hoàn thành, quá hạn hoặc đang bị vướng (`blocked`).
- Hệ thống tôn trọng ngưỡng `reminder_warn_days`, `reminder_cooldown_days` và `blocked_cooldown_days` để tránh gửi email lặp quá dày.
- Nhánh B đồng bộ trạng thái cấp công cụ làm việc (`employees.tools_access`) từ kết quả đầu việc IT (`access`) và cập nhật tiến độ khoá học liên kết (`onboarding_tasks.course_id` -> `trainings`).
- Email nhắc việc (`Gmail: nhắc việc`) đính kèm liên kết ký tên hợp lệ để nhân viên bấm nộp báo cáo trực tiếp.

## 3. Nhánh C — Xét hết thử việc (`09:00` hằng ngày)

- Node `C · Đọc nhân viên thử việc (PG)` và `Quét hết thử việc` kiểm tra nhân viên có `employment_status = 'probation'` đã đủ `probation_days` (mặc định 90 ngày).
- Khi hoàn tất toàn bộ `onboarding_tasks` và `trainings`, node `C · Chuyển chính thức (PG)` cập nhật trạng thái sang `official` và gửi mail thông báo (`Gmail: hết thử việc`).

## 4. Nhánh G — Nhân viên nộp báo cáo (`/webhook/bao-cao-task-pg`)

- Nhân viên mở liên kết từ email nhắc việc để gửi ghi chú, đường dẫn hoặc tệp minh chứng qua `Webhook nhân viên`.
- Node `Kiểm tra báo cáo` xác thực chữ ký liên kết (`link_secret`) và kiểm tra điều kiện `require_proof` trước khi chuyển trạng thái đầu việc sang `submitted`.
- Nếu có tệp đính kèm, node `Tách tệp đính kèm` và `Drive: tải tệp lên` lưu minh chứng vào thư mục `proof_drive_folder_id` rồi gom link vào `proof_url`.
- Sau khi `G · Lưu báo cáo (PG)` ghi nhận `submitted_at`, node `Gmail: mời HR duyệt` thông báo cho HR kiểm tra và phê duyệt.

## 5. Nhánh H — HR duyệt báo cáo (`/webhook/hr-duyet-pg` & Cổng HR)

- HR có thể duyệt qua link trong email (`Webhook HR`) hoặc thao tác trên màn hình Onboarding của HR Portal (qua trigger `Được cổng HR gọi` -> `Yêu cầu từ cổng HR`).
- Chọn duyệt (`approve`) đặt `status = 'done'`, `hr_review = 'approved'` và ghi `completed_on`; chọn trả lại (`return`) đưa đầu việc về `in_progress` kèm `hr_note` và gửi mail cho nhân viên.

## 6. Ràng buộc dữ liệu Onboarding trong Postgres

- `employees`: `probation_end` là cột sinh tự động (`start_date + 90`), `employment_status` thuộc `probation | official | resigned`, `tools_access` thuộc `pending | confirmed`.
- `onboarding_tasks`: khi `status = 'done'` bắt buộc có `completed_on`; `hr_review` nhận `approved` hoặc `returned`.
- `trainings`: duy nhất theo `(employee_id, course_id)` và khi `status = 'completed'` bắt buộc có `completed_on`.

## 7. Cấu hình vận hành qua `app_settings`

- Các tham số `webhook_base`, `link_secret`, `hr_notify_email`, `wf2_dry_run`, `wf2_send_to_real_email`, `demo_email` điều chỉnh trực tiếp trong `app_settings`.
- Các ngưỡng nghiệp vụ gồm `probation_days`, `reminder_warn_days`, `reminder_cooldown_days`, `blocked_cooldown_days`, `proof_drive_folder_id`, `require_proof` và `training_ai`.

## 8. Theo dõi nhật ký tự động (`automation_logs`)

- Cả 5 nhánh chính (`A`, `B`, `C`, `G`, `H`) đều ghi trạng thái chạy và lỗi về `automation_logs` với `workflow = 'WF2'`.
- Khi kiểm tra lỗi không gửi email hoặc không duyệt được đầu việc, đối chiếu cột `action`, `detail` và `n8n_execution_id` tương ứng.

## Tài liệu liên quan

- [Nhật ký kiểm thử WF2](wf2-testing.md)
- [Checklist vận hành WF2](wf2-checklist.md)
- [Ghi chú API & Webhook](api-notes.md)

## 9. Lưu ý khi vận hành & demo WF2

- Nếu thử nghiệm nhiều lần trên cùng một địa chỉ email, bật `wf2_send_to_real_email = false` để toàn bộ thông báo chuyển về `demo_email`.
- Sau khi chỉnh sửa `app_settings` hoặc `onboarding_templates`, không cần sửa lại JSON workflow mà chỉ cần chạy lại nhánh tương ứng.
