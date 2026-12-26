# Kiến trúc hệ thống

## Ai làm việc gì

| Phần | Chạy ở đâu | Nhiệm vụ | Không được làm |
|---|---|---|---|
| Web (`frontend/`) | Container `web` (máy chủ: `caddy`) | Trang ứng tuyển, chọn lịch, báo cáo, phản hồi; cổng HR | Đọc ghi database, gọi n8n |
| Backend (`backend/`) | Container `api` (Deno) | Đăng nhập, phân quyền, kiểm tra dữ liệu, quy tắc chuyển trạng thái, tính điểm CV | Gửi email, gọi AI |
| Database (`database/`) | Container `db` (Postgres 17 + pgvector) | Lưu dữ liệu và ràng buộc | |
| n8n (`workflows/`) | Container `n8n`, `runners` | Gửi email, gọi AI, đặt lịch Google, chép tệp sang Drive, chạy theo giờ | Nối vào database, quyết định thay HR |

Cách tự kiểm tra: tắt n8n đi, HR vẫn đăng nhập, xem và duyệt hồ sơ được. Bật lại, các email còn nợ tự gửi tiếp.

```mermaid
flowchart LR
  UV[Ứng viên, nhân viên] --> W[Web]
  HR[Phòng Nhân sự] --> W
  W -->|HTTPS| B[Backend]
  B --> DB[(Postgres)]
  B --> F[Kho tệp CV, bằng chứng]
  B --> Q[[Hàng đợi outbox_events]]
  N[n8n] -->|API key: nhận việc, báo kết quả| B
  N --> G[Gmail, Calendar, Drive, Gemini]
```

## Hai cách chạy

| | Máy cá nhân | Máy chủ của nhóm |
|---|---|---|
| Tệp | `docker-compose.yml` ở gốc repo | `deploy/compose.yml` |
| Dùng để | Kéo repo về là chạy, phát triển, chấm bài | Chạy thật, có tên miền và HTTPS |
| Khoá, database, luồng | Tự tạo và tự nạp (`docker/`) | Cài một lần theo `docs/cai-dat.md` |
| Ai vào được | Chỉ máy đang chạy (cổng mở ở `127.0.0.1`) | Internet, qua Caddy |

Hai cách dùng chung mã nguồn, database và luồng. Không dùng dịch vụ database, đăng nhập hay lưu tệp thuê ngoài. Các điểm dưới đây đúng cho cả hai, trừ chỗ ghi riêng:

- **Địa chỉ trên máy chủ:** web ở https://abctechofficial.duckdns.org (`PORTAL_DOMAIN`), n8n ở `https://n8n.<BASE_DOMAIN>`. Địa chỉ `https://hr.<BASE_DOMAIN>` là dự phòng, mở ra cùng một trang web. Đổi tên miền web thì sửa `PORTAL_DOMAIN` trong `.env` và `portal_url` trong `app_settings`, rồi nạp lại luồng bằng `nap-luong.sh`.
- **Chỉ Caddy mở ra ngoài.** Web gọi backend qua `/api` trên chính tên miền của nó. Từ ngoài vào `/api/n8n` và `/api/gemini` luôn nhận 404; n8n gọi backend qua mạng nội bộ `http://api:8000/api/n8n`.
- **Database nằm trong mạng riêng `du-lieu`**, chỉ backend vào được. n8n không tìm thấy địa chỉ của database, nên không thể nối thẳng dù có muốn.
- **Backend dùng tài khoản `hr_api`**: đọc, thêm, sửa, xoá dòng; không đổi được cấu trúc, không xoá được bảng, không sửa được mật khẩu HR.
- **Đăng nhập HR**: mật khẩu băm bcrypt trong `hr_users`. Đăng nhập đúng thì backend cấp mã phiên ngẫu nhiên hạn 7 ngày, database chỉ giữ bản băm của mã. Sai 10 lần liên tiếp thì chờ 5 phút.
- **Kho tệp**: CV và bằng chứng nằm trên ổ đĩa máy chủ, mở bằng link có chữ ký, hết hạn sau 5 phút. n8n tải tệp qua mạng nội bộ.
- **Giao diện tự cập nhật**: database báo mỗi khi dữ liệu đổi, web hỏi backend 3 giây một lần và chỉ tải lại khi có thay đổi.

| Lệnh trong `deploy/` | Việc |
|---|---|
| `sao-luu.sh` | Sao lưu database và tệp, tự chạy 23:30 mỗi ngày, giữ 14 bản |
| `dat-mat-khau-hr.sh email` | Tạo tài khoản HR hoặc đổi mật khẩu |
| `nhap-key-gemini.sh` | Nhập key Gemini vào máy chủ |
| `nap-luong.sh thu-muc` | Thay email, tên miền thật vào các luồng rồi nạp và bật trong n8n |

## Vì sao dùng hàng đợi

Backend ghi dữ liệu và ghi việc cần làm vào `outbox_events` trong cùng một lần lưu. Mỗi 10 giây n8n hỏi backend có việc mới không.

- Không mất việc: n8n tắt thì việc nằm chờ.
- Có thử lại: lỗi thì thử lại sau 1 và 2 phút. Lỗi đủ 3 lần thì hồ sơ được trả về cho HR xử lý tay và HR nhận email báo.
- Có quét bù: ứng viên đã nhận việc mà chưa có hồ sơ nhân viên thì mỗi ngày backend giao lại việc đó một lần.
- n8n không cần địa chỉ công khai, nên chạy ở máy cá nhân hay máy chủ đều được.
- Không có luồng nào đứng chờ con người. Ứng viên trả lời sau hai ngày thì một luồng khác chạy tiếp.

## Các luồng n8n

| Luồng | Phụ trách | Chạy khi | Việc chính | Bước |
|---|---|---|---|---|
| TD1 Nhận hồ sơ và AI chấm | Gia Huy | `application.received` | Tải CV, lưu Drive, AI đọc CV; hồ sơ đạt ngưỡng ưu tiên thì đặt lịch nhắc HR duyệt (có công tắc); báo ứng viên và HR | 14 |
| TD2 Xếp lịch phỏng vấn | Gia Huy | `candidate.invited`, `interview.slot_chosen` | Lần 1: đọc lịch HR, gửi thư mời kèm khung giờ trống. Lần 2: kiểm tra lại giờ, tạo Google Meet, gửi thư xác nhận | 15 |
| TD3 Thư kết quả | Gia Huy | `candidate.notice` | Huỷ lịch nếu có, gửi đúng mẫu thư | 6 |
| OB1 Tạo checklist | Văn An | `candidate.hired` | AI gợi ý khoá học, tạo nhân viên; thư mục Drive có checklist, lịch đón ngày đầu; thư chào mừng và thư giao việc từng bộ phận | 11 |
| OB2 Nhắc việc | Văn An | 8:30 thứ Hai đến thứ Sáu, `onboarding.remind` | Mỗi người một thư nhắc; việc trễ quá 3 ngày gom thành bảng gửi HR | 12 |
| OB3 Xử lý báo cáo | Văn An | `task.submitted`, `task.reviewed` | Chép bằng chứng sang Drive, báo HR hoặc nhân viên | 13 |
| OB4 Hết thử việc | Văn An | 9:00 mỗi ngày | AI viết nhận xét, chuyển chính thức | 11 |
| PH1 Mời phản hồi, báo cáo tuần | Vĩnh Thịnh | 15:00 thứ Sáu | Mỗi người một link riêng; báo cáo tuần trước cho HR, AI viết nhận xét | 11 |
| PH2 AI phân tích | Vĩnh Thịnh | `feedback.submitted` | AI xếp chủ đề, đề xuất; phản hồi nghiêm trọng thì giữ lịch gặp riêng và gửi thư trấn an; báo HR | 11 |
| PH3 Việc hỗ trợ | Vĩnh Thịnh | `feedback.approved` | Đặt lịch nhắc HR; AI chia việc thành các bước, lưu phiếu lên Drive; hẹn hỏi lại sau một tuần; AI viết lời nhắn | 12 |
| PH4 Trợ lý HR | Vĩnh Thịnh | HR gõ yêu cầu trên cổng | AI Agent tra cứu và soạn sẵn việc nhập KPI, nhắc onboarding; HR bấm nút mới ghi | 10 |
| HD1 Nạp sổ tay | Văn An | 6:00 mỗi ngày, HR bấm chạy | Đọc sổ tay trên Google Docs, cắt thành từng mục, đổi thành dãy số ý nghĩa, gửi backend lưu; không đổi thì dừng | 11 |
| HD2 Hỏi đáp, tra cứu | Văn An | Nhân viên hỏi trên web | AI Agent gọi công cụ tra sổ tay rồi trả lời kèm nguồn; câu sổ tay chưa ghi thì lưu lại cho HR | 8 |
| HD3 Công cụ tra sổ tay | Văn An | AI Agent của HD2 gọi | Đổi câu hỏi thành dãy số, nhờ backend tìm mục gần nghĩa nhất | 4 |
| CHUNG 1 Điều phối | Cả nhóm | Mỗi 10 giây | Nhận việc, gọi đúng luồng, báo kết quả | 17 |
| CHUNG 2 Xử lý lỗi | Cả nhóm | Có luồng lỗi | Ghi nhật ký, báo HR một lần | 6 |

Số bước tính cả bước kích hoạt, không tính ô trống cuối nhánh và các ô phụ của AI (mô hình, trí nhớ, công cụ, khuôn kết quả).

Quy tắc của các bước thêm vào (đặt lịch, lưu Drive, thư phụ): lỗi thì bỏ qua, việc chính vẫn chạy tiếp. Lịch nhắc để ở chế độ "rảnh" nên không chiếm khung giờ phỏng vấn. Phản hồi nghiêm trọng, việc trễ, ngày hẹn đều do backend tính; n8n chỉ làm theo.

`workflows/ban-cu/` là bản giữa kỳ, n8n nối thẳng vào Postgres. Giữ để đối chiếu với bản mới, không nạp khi chạy.

