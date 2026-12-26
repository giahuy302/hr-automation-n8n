# HR Automation

Hệ thống tự động hoá nhân sự cho công ty giả định ABC Tech. Môn No-code/Low-code & Automation, nhóm 20.

Mục đích: phòng Nhân sự chỉ còn việc **quyết định**. Đọc CV, hẹn giờ phỏng vấn, nhắc việc nhân viên mới, tổng hợp phản hồi do hệ thống làm.

- **Tuyển dụng**: ứng viên nộp hồ sơ trên web, AI đọc CV theo tiêu chí của vị trí, HR duyệt, ứng viên tự chọn giờ, hệ thống tạo Google Meet.
- **Onboarding**: nhận việc là có checklist và khoá học, tự nhắc hạn, HR duyệt kết quả, tự rà soát hết thử việc.
- **Phản hồi và KPI**: hỏi thăm hằng tuần, AI tóm tắt và đề xuất, HR duyệt thì tạo việc hỗ trợ.
- **Trợ lý AI**: nhân viên hỏi quy định công ty và nhận câu trả lời kèm nguồn; HR nhờ trợ lý soạn sẵn việc rồi bấm nút xác nhận.

## Chạy trên máy của bạn

Cần [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, Mac) hoặc Docker Engine (Linux), và khoảng 5 GB ổ đĩa trống.

```bash
git clone https://github.com/hiuliuxiu/hr-automation-n8n.git
```

```bash
cd hr-automation-n8n
```

```bash
docker compose up -d --build
```

| Mở | Để xem |
|---|---|
| http://localhost:5173 | Trang tuyển dụng cho ứng viên |
| http://localhost:5173/#/tong-quan | Cổng HR, tài khoản `admin`, mật khẩu ở dòng `HR_PASSWORD` trong [.env.example](.env.example) |
| http://localhost:5678 | n8n với 16 luồng đã nạp sẵn, đăng nhập bằng `HR_EMAIL` và `HR_PASSWORD` |

Database, dữ liệu mô phỏng, khoá kết nối và các luồng đều tự cài ở lần chạy đầu. Muốn AI chấm CV, gửi thư thật và đặt lịch thật thì điền thêm key: xem [hướng dẫn cài đặt](docs/cai-dat.md).

## Các phần nối với nhau thế nào

```mermaid
flowchart LR
  A[Ứng viên, nhân viên, HR] --> W[Web React]
  W --> B[Backend]
  B --> DB[(Postgres)]
  B --> Q[[Hàng đợi việc]]
  N[n8n: 16 luồng] -->|nhận việc, báo kết quả| B
  N --> G[Gmail, Calendar, Drive]
  N --> AI[Gemini, bge-m3]
```

Backend quyết định, n8n thực hiện, AI chỉ đề xuất, con người bấm nút. **n8n không nối vào database**: hai bên nằm ở hai mạng Docker khác nhau, n8n chỉ gọi được backend.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `frontend/` | Web: trang tuyển dụng, trang cho nhân viên, cổng HR (React) |
| `backend/` | Backend, nơi duy nhất nối vào database (TypeScript), kèm bài kiểm thử |
| `database/` | Cấu trúc database, dữ liệu ban đầu, dữ liệu mô phỏng, sổ tay đã xử lý sẵn cho AI |
| `workflows/` | 16 luồng n8n chia theo mảng; `ban-cu/` là bản giữa kỳ, chỉ để đối chiếu |
| `docker/` | Phần tự cài đặt khi chạy trên máy cá nhân |
| `deploy/` | Chạy trên máy chủ có tên miền và HTTPS, sao lưu, vận hành |
| `docs/` | [Cài đặt](docs/cai-dat.md), [kiến trúc](docs/kien-truc.md), [phân công nhóm](docs/phan-cong.md) |

## Kiểm thử

```bash
backend/tests/chay-test.sh
```

Lệnh này dựng một database tạm, chạy 21 bài thử rồi tự xoá, không đụng tới dữ liệu đang dùng.
