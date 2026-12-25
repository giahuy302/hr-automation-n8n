# hr-automation-n8n

Low-code/No-code & Automation — Hệ thống tự động hóa nhân sự cho ABC Tech.

## Kiến trúc tổng quan

- **Workflows (n8n)**: Tự động hóa tuyển dụng (WF1), onboarding (WF2), phản hồi & KPI (WF3).
- **Database (PostgreSQL / Supabase)**: Lưu trữ ứng viên, nhân viên, đầu việc onboarding, phản hồi và log hệ thống.
- **Frontend (React + Vite)**: Cổng nội bộ dành cho phòng Nhân sự (HR Portal).

## Danh sách workflow

| Mã | Tên workflow | Mô tả ngắn |
|---|---|---|
| WF1 | Tuyển dụng (`wf1-tuyen-dung.json`) | Tiếp nhận CV, chấm điểm AI, mời phỏng vấn |
| WF2 | Onboarding (`wf2-onboarding.json`) | Tạo checklist, nhắc việc và duyệt báo cáo |
| WF3 | Phản hồi & Hiệu suất (`wf3-phan-hoi-hieu-suat.json`) | Thu nhận phản hồi và tổng hợp KPI |
| API | Cổng HR (`api-cong-hr.json`) | Webhook cầu nối cho giao diện HR Portal |

## Tài liệu liên quan

- [Phân công & quy ước commit](docs/phan-cong.md)
- [Ghi chú API & Webhook](docs/api-notes.md)
- [Ghi chú Database](docs/database-notes.md)
- [Hướng dẫn triển khai](docs/deployment.md)

- [Ghi chú WF3 — Phản hồi & Hiệu suất](docs/wf3-notes.md)
- [Kiểm thử WF3 — Phản hồi & Hiệu suất](docs/wf3-testing.md)