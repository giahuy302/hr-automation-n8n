# Ghi chú WF3 — Phản hồi & Hiệu suất

Tài liệu tóm tắt luồng xử lý của `workflows/wf3-phan-hoi-hieu-suat.json` và màn hình Phản hồi & KPI trên HR Portal.

## 1. Tiếp nhận phản hồi (`Form Trigger`)

- Node `Biểu mẫu phản hồi nhân viên` nhận `employee_id`, kỳ báo cáo `period` (`YYYY-Www`), mức hài lòng `satisfaction` (1–5), chủ đề `topic`, nội dung `message` và cờ `support_requested`.
- Node `Chuẩn hóa dữ liệu tiếp nhận` cắt khoảng trắng thừa và chuẩn hóa mã định danh trước khi kiểm tra hợp lệ.

## 2. Kiểm tra dữ liệu đầu vào

- Node `Kiểm tra tính hợp lệ dữ liệu` kiểm tra đủ mã nhân viên, kỳ `YYYY-Www` và nội dung phản hồi.
- Nếu thiếu trường bắt buộc, luồng đi qua `Cảnh báo dữ liệu không hợp lệ` và ghi log vào `automation_logs` qua node `Ghi nhật ký · Dữ liệu không hợp lệ (PG)`.

## 3. Tra cứu nhân viên & KPI trong Postgres

- Node `Đọc hồ sơ nhân viên và KPI (PG)` đối chiếu `employee_id` trong `employees` và lấy dữ liệu `kpi_records` tương ứng.
- Trường hợp không tìm thấy hồ sơ, node `Kiểm tra hồ sơ nhân viên` rẽ nhánh sang `Ghi nhật ký · Không tìm thấy nhân viên (PG)`.

## 4. Tính tỷ lệ hoàn thành KPI

- Node `Tính toán tỷ lệ hoàn thành KPI` tổng hợp các chỉ tiêu có `target > 0` theo công thức trung bình `actual / target * 100`.
- Kết quả tỷ lệ KPI được đính kèm làm ngữ cảnh đầu vào cho bước phân tích AI.

## 5. Phân tích phản hồi bằng AI

- Node `AI phân tích phản hồi & hiệu suất` sử dụng `AI Model - GPT-5 mini` để tóm tắt nội dung (`ai_summary`) và gợi ý hướng xử lý (`suggested_action`).
- Node `Kiểm tra kết quả phân tích AI` và `Chuẩn hóa kết quả phân tích AI` đảm bảo dữ liệu đầu ra đúng định dạng trước khi lưu bảng `feedback`.

## 6. Rẽ nhánh theo `support_requested`

- Sau khi `Lưu phản hồi (PG)`, node `Kiểm tra nhu cầu hỗ trợ của nhân viên` kiểm tra cờ `support_requested`.
- Nếu nhân viên không yêu cầu hỗ trợ, hệ thống ghi log `Ghi nhật ký · Không cần hành động hỗ trợ (PG)` và giữ phản hồi ở trạng thái chỉ ghi nhận (`reviewed`).
- Nếu có yêu cầu hỗ trợ, phản hồi chờ HR duyệt (`pending_hr`).

## 7. Phê duyệt qua Wait Node & Cổng HR

- Luồng lưu resume URL qua `Lưu link chờ HR duyệt (PG)` và gửi email thông báo tới HR (`Gửi email HR duyệt`).
- HR có thể duyệt qua link chờ `HR duyệt hỗ trợ` hoặc thao tác trực tiếp trên HR Portal (gọi action `feedback.decide` qua `api-cong-hr`, đánh thức workflow qua trigger `Được cổng HR gọi`).

## 8. Tạo việc hỗ trợ & thông báo nhân viên

- Khi HR duyệt (`approve_support`), node `Tạo hành động hỗ trợ (PG)` sinh bản ghi `ACT-xxxx` trong `support_actions` với hạn mặc định 3 ngày và chuyển phản hồi sang `action_open`.
- Node `Soạn email thông báo nhân viên` và `Gửi thông báo hỗ trợ cho nhân viên` gửi email phản hồi bước tiếp theo, sau đó ghi `automation_logs`.
- Nếu HR từ chối (`decline_support`) hoặc quá hạn, node `Ghi nhận HR từ chối hoặc quá hạn (PG)` cập nhật trạng thái `declined`.

## 9. Ràng buộc dữ liệu trong Postgres

- `kpi_records`: `period` khớp biểu thức `^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$`, `target > 0`, `actual >= 0`, duy nhất theo `(employee_id, period, metric)`.
- `feedback`: `satisfaction` từ 1 đến 5, `topic` thuộc 6 nhóm chuẩn, `status` thuộc `pending_hr | reviewed | action_open | declined`.
- `support_actions`: trạng thái `done` bắt buộc có `completed_at`.

## 10. Theo dõi nhật ký tự động (`automation_logs`)

- Mọi bước lỗi hoặc hoàn tất của WF3 đều ghi vào `automation_logs` với `workflow = 'WF3'` kèm `n8n_execution_id`.
- Khi phản hồi không tự chuyển trạng thái sau khi HR duyệt, kiểm tra log `WF3` và execution tương ứng trên n8n.

## Tài liệu liên quan

- [Nhật ký kiểm thử WF3](wf3-testing.md)
- [Ghi chú API & Webhook](api-notes.md)

## 11. Checklist trước khi demo WF3

- Xác nhận workflow `wf3-phan-hoi-hieu-suat` đang ở trạng thái active trên n8n.
- Kiểm tra sẵn dữ liệu KPI ít nhất 2–3 tuần để biểu đồ `KpiLines` hiển thị rõ xu hướng so với kỳ trước.
