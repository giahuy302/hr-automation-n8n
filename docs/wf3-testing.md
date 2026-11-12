# Nhật ký kiểm thử WF3 — Phản hồi & Hiệu suất

Tài liệu ghi nhận các kịch bản kiểm thử cho workflow `wf3-phan-hoi-hieu-suat.json` và trang Phản hồi & KPI trên HR Portal.

## Điều kiện chuẩn bị

- Bảng `employees` có sẵn hồ sơ nhân viên đang làm việc (`employment_status` khác `resigned`).
- Bảng `kpi_records` có ít nhất 1 tuần dữ liệu mẫu (`YYYY-Www`) để kiểm tra đối chiếu khi phân tích.
- Credential Postgres, OpenAI và Gmail trên n8n đã được kết nối.
