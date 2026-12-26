# Cổng HR ABC Tech (giao diện)

Một trang web, hai nhóm người dùng:

- **Phòng Nhân sự**: cổng HR, phải đăng nhập, mở ở `#/tong-quan` (hoặc bấm "Cổng Nhân sự" ở cuối trang giới thiệu).
- **Ứng viên và nhân viên**: không cần tài khoản. Địa chỉ gốc là trang giới thiệu cho ứng viên, vị trí tuyển dụng lấy từ hệ thống. Các trang mở từ đường dẫn: `#/ung-tuyen` (nộp hồ sơ), `#/chon-lich` (chọn giờ phỏng vấn), `#/bao-cao` (báo cáo đầu việc), `#/phan-hoi-tuan` (phản hồi hằng tuần). Ba trang sau chỉ mở được bằng link có chữ ký trong email.

## Chạy trên máy

Chỉ xem thì chạy cả hệ thống bằng Docker, web nằm sẵn ở http://localhost:5173 (xem [hướng dẫn cài đặt](../docs/cai-dat.md)). Muốn sửa giao diện và thấy ngay thì để Docker chạy, mở thêm bản phát triển:

```bash
cd frontend && cp .env.example .env.local && npm install && npm run dev -- --port 5174
```

| Biến trong `.env.local` | Ý nghĩa |
|---|---|
| `VITE_API_URL` | Địa chỉ backend. Bỏ trống thì gọi `/api` trên chính tên miền của web |
| `VITE_HR_EMAIL` | Email phòng Nhân sự: hiện trên các trang công khai, là tài khoản khi gõ `admin`, và là lịch Google ở trang Lịch phỏng vấn |
| `VITE_CHAT_URL`, `VITE_ASSISTANT_URL` | Địa chỉ luồng HD2 và PH4 trên n8n |

Đổi `.env.local` thì phải tắt và chạy lại `npm run dev`. Tệp này không đưa lên git.

## Đăng nhập

- Tài khoản của phòng Nhân sự nằm trong bảng `hr_users` (ba HR dùng chung một tài khoản). Không có trang đăng ký; trên máy cá nhân, tài khoản lấy từ `HR_EMAIL`, `HR_PASSWORD` trong `.env` ở gốc repo; trên máy chủ, tạo hoặc đổi mật khẩu bằng `deploy/dat-mat-khau-hr.sh`.
- Ô "Tài khoản" nhận `admin` hoặc email.
- Phiên đăng nhập kéo dài 7 ngày. Hết hạn hoặc đổi mật khẩu thì web tự quay về trang đăng nhập.

## Dữ liệu đi đâu

Mọi thao tác đọc và ghi đều qua backend (`backend/`). Web không đọc hay ghi thẳng vào database. Web chỉ gọi thẳng n8n ở hai khung chat (Hỏi đáp, Trợ lý HR) vì cần câu trả lời ngay. Việc cần gửi email, đụng lịch hay gọi AI thì backend xếp vào hàng đợi `outbox_events`, n8n nhận và làm. n8n tắt thì HR vẫn xem và duyệt hồ sơ bình thường. Chi tiết: `docs/kien-truc.md`.

Trang hỏi backend 3 giây một lần xem dữ liệu có đổi không, đổi thì tự tải lại; quay lại tab cũng tải lại. Mọi giờ hiển thị theo giờ Việt Nam.

## Mã nguồn

| File | Vai trò |
|---|---|
| `src/lib/session.js` | Giữ phiên đăng nhập trong trình duyệt |
| `src/lib/api.js` | Mọi lời gọi tới backend: phần cổng HR kèm phiên đăng nhập, phần công khai không cần |
| `src/pages/TrangChu.jsx`, `src/trang-chu.css` | Trang giới thiệu cho ứng viên. Không đưa quy trình nội bộ (chấm CV, thời hạn duyệt) lên đây |
| `src/pages/CongKhai.jsx` | Bốn trang cho ứng viên và nhân viên |
| `src/auth.jsx` | Trang đăng nhập, kiểm tra quyền HR, đăng xuất |
| `src/store.jsx` | Tải và chuyển dữ liệu DB sang dạng các trang dùng, tự cập nhật, danh sách thao tác trên hồ sơ (`ACTIONS`), luật kéo thả |
| `src/constants.js` | Trạng thái hồ sơ, cột kanban, nhãn chủ đề, người phụ trách, nhóm đầu việc |
| `src/derive.js` | Số liệu tổng hợp: phễu tuyển dụng, hồ sơ theo tuần, tiến độ onboarding, KPI, mức hài lòng |
| `src/components/MoveFlow.jsx` | Hộp xác nhận dùng chung cho mọi thao tác trên hồ sơ |
| `src/pages/*` | Các trang của cổng HR, xem bảng dưới |

| Nhóm menu | Trang | Tệp |
|---|---|---|
| Chung | Tổng quan, Nhân viên, Trợ lý HR | `Overview.jsx`, `Employees.jsx`, `TroLy.jsx` |
| Tuyển dụng | Ứng viên, Vị trí tuyển dụng, Lịch phỏng vấn | `Candidates.jsx`, `Jobs.jsx`, `Interviews.jsx` |
| Onboarding | Duyệt báo cáo, Tiến độ, Đào tạo, Hỏi đáp | `OnboardingReview.jsx`, `OnboardingProgress.jsx`, `Training.jsx`, `HoiDap.jsx` |
| Phản hồi & KPI | Phản hồi, Việc hỗ trợ, KPI | `Feedback.jsx`, `SupportActions.jsx`, `Kpi.jsx` |

## Kết quả chạy thử

Ngày 25/12/2026, sau khi chuyển sang backend riêng, thử một ứng viên từ đầu tới cuối trên dữ liệu thật: nộp hồ sơ, AI chấm 84/100, mời phỏng vấn trong lúc n8n đang tắt (bật lại thì thư tự gửi), ứng viên chọn giờ, tạo Google Meet, đánh dấu đã phỏng vấn, nhận việc, tạo 14 đầu việc và 3 khoá học, nộp và duyệt báo cáo, gửi phản hồi, duyệt việc hỗ trợ. Tất cả đạt.

### Bản trước, dùng API trên n8n (22/10/2026)

Chạy trên `npm run dev`, đăng nhập bằng tài khoản HR thật, thao tác trên hồ sơ mẫu (`is_sample`); email chỉ gửi tới alias của hộp thư nhóm. Trong lúc thử các nút của WF2, `wf2_send_to_real_email` được tạm tắt để thư nhân viên về hộp thư HR.

| Trang | Đã thử | Kết quả |
|---|---|---|
| Đăng nhập | để trống, đăng nhập `admin`, đăng xuất | Đạt |
| Ứng viên | Tạm giữ, Mời phỏng vấn (WF1 gửi 6 khung giờ), Nhắc chọn giờ, Mở lại hồ sơ, Không phù hợp (thư cảm ơn), kéo thả sang Đã phỏng vấn, kéo thả bị chặn khi ứng viên chưa chọn giờ | Đạt; trạng thái do WF1 ghi hiện lên sau vài giây nhờ Realtime |
| Lịch phỏng vấn | Đạt, nhận việc (WF2 tạo nhân viên + 14 đầu việc + 4 khoá) | Đạt |
| Onboarding | Duyệt báo cáo, Trả lại kèm nhận xét, Nhắc việc (gửi ngay 4 đầu việc) | Đạt |
| Phản hồi & KPI | Không cần hỗ trợ (WF3 ghi `declined`, không gửi email), Xong / Huỷ việc hỗ trợ, nhập · sửa · xoá KPI | Đạt |
| Vị trí tuyển dụng | Tạo vị trí chép checklist, sửa số lượng và kỹ năng, tạm dừng; thêm · sửa · ngừng dùng đầu việc mẫu | Đạt |
| Cài đặt | Bật/tắt khung giờ, lưu và hoàn lại | Đạt |

Chưa thử trên giao diện: nhánh "Duyệt và tạo việc hỗ trợ" của phản hồi (gửi email cho nhân viên; đã thử trực tiếp qua API ở giai đoạn 2) và đường gửi quyết định vào form chờ của WF1/WF3 bằng nút trên giao diện (đã thử qua API).

Sau khi thử, dữ liệu được đưa về như trước: hồ sơ mẫu về trạng thái cũ, xoá nhân viên/vị trí/KPI/nhật ký thử, đặt lại các bộ đếm mã, bật lại `wf2_send_to_real_email`. Email thử vẫn nằm trong hộp thư HR.

## Lưu ý vận hành

- Checklist chép từ vị trí khác giữ nguyên tên đầu việc gốc (có chỗ nhắc mã vị trí cũ); nên sửa lại cho đúng vị trí mới.

- Email đã gửi thì không thu hồi được, nên không có nút hoàn tác. Hồ sơ đóng nhầm thì dùng "Mở lại hồ sơ" (không gửi gì cho ứng viên).
- Thêm vị trí mới trên giao diện thì trang ứng tuyển tự có vị trí đó. Tạm dừng vị trí thì trang ứng tuyển tự ẩn.
- Đổi kỹ năng của vị trí chỉ áp dụng cho hồ sơ nộp sau; điểm AI của hồ sơ cũ giữ nguyên.
- Sửa checklist mẫu chỉ áp dụng cho nhân viên nhận việc sau đó.
- Lịch Google trên trang "Lịch phỏng vấn" chỉ hiện khi trình duyệt đang đăng nhập Google bằng tài khoản tuyển dụng.
- Bấm nút xong, email được gửi sau khoảng 10 đến 30 giây (n8n hỏi việc mỗi 10 giây).
