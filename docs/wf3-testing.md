# Nhật ký kiểm thử WF3 — Phản hồi & Hiệu suất

Tài liệu ghi nhận các kịch bản kiểm thử cho workflow `wf3-phan-hoi-hieu-suat.json` và trang Phản hồi & KPI trên HR Portal.

## Điều kiện chuẩn bị

- Bảng `employees` có sẵn hồ sơ nhân viên đang làm việc (`employment_status` khác `resigned`).
- Bảng `kpi_records` có ít nhất 1 tuần dữ liệu mẫu (`YYYY-Www`) để kiểm tra đối chiếu khi phân tích.
- Credential Postgres, OpenAI và Gmail trên n8n đã được kết nối.

## Case 1 — Dữ liệu đầu vào không hợp lệ & không tìm thấy nhân viên

- Gửi form thiếu `employee_id` hoặc sai định dạng `period`: nhánh `Kiểm tra tính hợp lệ dữ liệu` trả cảnh báo và ghi dòng lỗi vào `automation_logs`.
- Gửi `employee_id` không tồn tại: nhánh `Kiểm tra hồ sơ nhân viên` dừng xử lý an toàn và ghi nhận log `Không tìm thấy nhân viên`.

## Case 2 — Đối chiếu tỷ lệ hoàn thành KPI

- Nhập nhiều chỉ tiêu trong cùng một tuần cho cùng nhân viên trên `kpi_records`.
- Xác nhận công thức trung bình `actual / target * 100` trong node `Tính toán tỷ lệ hoàn thành KPI` khớp với hàm `kpiRate` ở `frontend/src/derive.js`.

## Case 3 — Chuẩn hóa kết quả phân tích AI

- Kiểm tra node `AI phân tích phản hồi & hiệu suất` trả về đầy đủ `ai_summary` và `suggested_action`.
- Xác nhận `Chuẩn hóa kết quả phân tích AI` xử lý đúng chuỗi JSON trước khi ghi vào bảng `feedback`.

## Case 4 — Phản hồi không yêu cầu hỗ trợ (`support_requested = false`)

- Gửi phản hồi thử nghiệm không tick yêu cầu hỗ trợ.
- Xác nhận bản ghi `feedback` lưu thành công với trạng thái `reviewed`, không gửi email chờ HR duyệt và không tạo dòng `support_actions`.

## Case 5 — HR duyệt và tạo việc hỗ trợ (`approve_support`)

- Gửi phản hồi có `support_requested = true`, kiểm tra bản ghi xuất hiện đầu danh sách Inbox với trạng thái `pending_hr`.
- Bấm `Duyệt và tạo việc hỗ trợ` trên HR Portal: xác nhận trạng thái chuyển sang `action_open`, tạo `ACT-xxxx` hạn 3 ngày và gửi email thông báo cho nhân viên.

## Case 6 — HR từ chối hỗ trợ hoặc quá hạn duyệt

- Chọn `Không cần hỗ trợ` trên HR Portal (hoặc để Wait node quá hạn): xác nhận WF3 cập nhật `feedback.status = 'declined'` và không sinh việc hỗ trợ mới.

## Case 7 — Thêm, sửa, xóa KPI qua Supabase RPC

- Thêm mới KPI bằng nút `Nhập KPI` (`hr_save_kpi`): bảng cập nhật ngay và biểu đồ `KpiLines` vẽ lại điểm tuần mới.
- Nhập lại cùng `(employee_id, period, metric)` xác nhận ghi đè giá trị cũ theo ràng buộc unique.
- Sửa hoặc xóa dòng KPI (`hr_delete_kpi`): số liệu và chênh lệch so với kỳ trước cập nhật chính xác.

## Case 8 — Cập nhật trạng thái việc hỗ trợ (`hr_set_action_status`)

- Thử đánh dấu `Xong` (`done`) và `Huỷ` (`cancelled`) kèm ghi chú trên mục việc hỗ trợ đang mở.
- Xác nhận trạng thái lưu xuống Postgres (không gửi email lại cho nhân viên) và tự động xếp xuống cuối danh sách.

## Case 9 — Biểu đồ mức hài lòng và thống kê chủ đề

- Kiểm tra `SatisfactionArea` tính trung bình thang 1–5 theo từng tuần ISO và bỏ qua phản hồi chưa có điểm.
- Kiểm tra thanh tiến độ chủ đề phản hồi sắp xếp giảm dần theo số lượng (`TOPIC` trong `constants.js`).

## Case 10 — Chuẩn hóa tuần ISO và ngày theo giờ Việt Nam (UTC+7)

- Đối chiếu `isoWeek`, `shortDate` và `today` trong `frontend/src/format.js` khi máy client đặt múi giờ khác UTC+7.
- Xác nhận nhãn tuần `YYYY-Www` và kiểm tra trễ hạn `due < today()` nhất quán với dữ liệu Postgres.

## Tổng kết smoke test cuối kỳ (WF3 & HR Portal)

- Xác nhận toàn bộ luồng gửi phản hồi -> AI phân tích -> HR duyệt -> tạo `support_actions` -> hoàn tất hoạt động ổn định.
- Kiểm tra các thao tác KPI và biểu đồ trên `frontend/src/pages/Feedback.jsx` hiển thị đúng dữ liệu từ Postgres.
