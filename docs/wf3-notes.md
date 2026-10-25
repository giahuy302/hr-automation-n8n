# Ghi chú WF3 — Phản hồi & Hiệu suất

Tài liệu tóm tắt luồng xử lý của `workflows/wf3-phan-hoi-hieu-suat.json` và màn hình Phản hồi & KPI trên HR Portal.

## 1. Tiếp nhận phản hồi (`Form Trigger`)

- Node `Biểu mẫu phản hồi nhân viên` nhận `employee_id`, kỳ báo cáo `period` (`YYYY-Www`), mức hài lòng `satisfaction` (1–5), chủ đề `topic`, nội dung `message` và cờ `support_requested`.
- Node `Chuẩn hóa dữ liệu tiếp nhận` cắt khoảng trắng thừa và chuẩn hóa mã định danh trước khi kiểm tra hợp lệ.
