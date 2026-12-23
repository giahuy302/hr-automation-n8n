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

## Đợt 4 — Kiểm thử đặt lịch phỏng vấn (WF1)

- Gửi 6 khung giờ trống từ Google Calendar cho ứng viên mẫu.
- Kiểm tra trạng thái `awaiting_candidate` và nhắc lịch khi quá hạn chọn giờ.

## Đợt 5 — Kiểm thử nhận việc & Onboarding (WF2)

- Chuyển ứng viên sang `hired`, xác nhận WF2 tự tạo hồ sơ `employees` và danh sách `onboarding_tasks`.
- Thử nghiệm luồng duyệt báo cáo và trả lại kèm ghi chú.

## Đợt 6 — Kiểm thử phản hồi & KPI (WF3)

- Gửi phản hồi thử nghiệm, kiểm tra nhánh `approve_support` và `decline_support`.
- Xác nhận cập nhật, chỉnh sửa và xóa bản ghi KPI trên giao diện HR Portal.

## Đợt 7 — Rà soát phân quyền HR

- Thử đăng nhập bằng tài khoản không nằm trong `app_settings.hr_accounts`: hệ thống tự đăng xuất và báo không có quyền.

## Đợt 8 — Tổng kiểm tra cuối kỳ

- Kiểm tra lại toàn bộ tài liệu hướng dẫn cài đặt, biến môi trường và build frontend.

- Chi tiết các kịch bản kiểm thử WF3 được tách riêng tại [wf3-testing.md](wf3-testing.md).
