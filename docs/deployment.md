# Hướng dẫn triển khai & vận hành

## 1. Thiết lập Supabase

1. Chạy `database/schema.sql` trên schema `public` trống.
2. Chạy `database/seed.sql` để nạp dữ liệu mẫu và danh mục ban đầu.
3. Thêm email HR vào `app_settings.hr_accounts` và tạo tài khoản trong Supabase Auth.

## 2. Import workflows lên n8n

1. Import lần lượt 4 file JSON trong thư mục `workflows/`.
2. Gán lại credential Postgres, Gmail và Google Calendar trên từng node.
3. Kích hoạt webhook `api-cong-hr` và cập nhật `VITE_HR_API_URL` cho frontend.

## 3. Build & chạy frontend HR Portal

```bash
cd frontend
npm install
npm run build
```

Kiểm tra thư mục `frontend/dist` sau khi build trước khi đưa lên hosting tĩnh.

## 4. Checklist trước khi bàn giao

- Đảm bảo `wf2_send_to_real_email` bật đúng chế độ mong muốn.
- Kiểm tra lịch Google tuyển dụng đã chia sẻ quyền đọc/ghi cho credential n8n.
