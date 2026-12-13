# Ghi chú cơ sở dữ liệu (PostgreSQL / Supabase)

## Nhóm bảng chính

- **Tuyển dụng**: `jobs`, `job_skills`, `candidates`, `interviews`.
- **Nhân sự & Onboarding**: `employees`, `onboarding_templates`, `onboarding_tasks`.
- **Phản hồi & KPI**: `feedback`, `kpi_records`, `courses`, `activity_logs`.

## Quy ước mã định danh

- Danh mục dùng mã 3 chữ số: `JOB-001`, `CRS-001`, `TPL-001`.
- Bản ghi nghiệp vụ dùng mã 4 chữ số: `CAN-0001`, `EMP-0001`, `OB-0001`, `FB-0001`.

## Quy tắc bảo mật RLS

- Mọi bảng đều bật Row Level Security (RLS).
- Tài khoản đăng nhập chỉ được đọc dữ liệu khi email thuộc `app_settings.hr_accounts`.
- Thao tác ghi đơn giản đi qua hàm RPC `hr_*` để kiểm tra quyền và tính hợp lệ.

## Dữ liệu mẫu (`is_sample`)

- Các bản ghi mẫu dùng để demo/kiểm thử được đánh dấu `is_sample = true`.
- Có thể lọc hoặc dọn dẹp dữ liệu mẫu trước khi đưa hệ thống vào vận hành chính thức.
