# Cài đặt

## 1. Chạy lần đầu

Cài Docker rồi mở lên, sau đó ở thư mục gốc của repo:

```bash
docker compose up -d --build
```

Lần đầu tải khoảng 800 MB nên lâu hay mau tuỳ mạng. Tải xong thì khoảng một phút là sẵn sàng. Xem đã xong chưa:

```bash
docker compose ps
```

Khi `api`, `db`, `web`, `n8n` đều ghi `healthy` là dùng được. Địa chỉ và tài khoản nằm trong [README](../README.md).

Những việc tự làm ở lần đầu:

- Sinh mật khẩu database và khoá kết nối ngẫu nhiên, mỗi máy một bộ riêng, cất trong Docker.
- Tạo database, nạp danh mục, 110 ứng viên và 30 nhân viên mô phỏng.
- Tạo tài khoản HR, tạo tài khoản chủ của n8n, nạp 16 luồng.

## 2. Mức nào dùng được gì

| Bạn điền thêm | Dùng được thêm |
|---|---|
| Không gì cả | Web, cổng HR đầy đủ dữ liệu, xem các luồng trong n8n. Việc cần AI hay gửi thư thì n8n báo lỗi và ghi vào nhật ký |
| Key Gemini (miễn phí) | AI chấm CV, Trợ lý HR, AI viết nhận xét |
| `COMPOSE_PROFILES=ai` | Hỏi đáp, tra cứu sổ tay (cần cả key Gemini) |
| Tài khoản Google | Gửi thư, đọc và đặt lịch, tạo Google Meet, lưu Drive |

Mọi thứ điền ở tệp `.env`. Tạo tệp này bằng cách chép tệp mẫu:

```bash
cp .env.example .env
```

Trên Windows dùng `copy .env.example .env`. Sửa xong `.env` thì luôn chạy lại lệnh ở mục 1.

## 3. Bật AI bằng key Gemini

1. Mở https://aistudio.google.com/apikey, đăng nhập Google, bấm **Create API key**.
2. Dán key vào `GEMINI_KEY_1` trong `.env`. Có thêm key thì điền tiếp `GEMINI_KEY_2`, `GEMINI_KEY_3`: key này hết lượt, hệ thống tự chuyển sang key kia.
3. Chạy lại lệnh ở mục 1.

Thử: nộp một CV ở trang tuyển dụng, khoảng 10 đến 30 giây sau mở hồ sơ đó trong cổng HR sẽ thấy điểm.

## 4. Bật Hỏi đáp, tra cứu

Trong `.env`, bỏ dấu `#` trước dòng `COMPOSE_PROFILES=ai` rồi chạy lại lệnh ở mục 1. Phần này tải thêm gần 5 GB, chiếm khoảng 10 GB ổ đĩa; máy nên có ít nhất 8 GB RAM.

Sổ tay của công ty đã xử lý sẵn trong `database/so-tay.sql`, không cần Google. Xem tải xong chưa:

```bash
docker compose logs ollama-tai
```

Thấy `success` thì mở http://localhost:5173/#/hoi-dap và hỏi "Em được nghỉ phép mấy ngày?".

## 5. Nối Google để gửi thư và đặt lịch

Google bắt mỗi người tự đăng nhập nên bước này không tự động được.

**Trên Google Cloud** (https://console.cloud.google.com), dùng tài khoản Gmail của bạn:

1. Tạo một project mới.
2. Vào **APIs & Services → Library**, bật ba mục: Gmail API, Google Calendar API, Google Drive API.
3. Vào **Google Auth Platform** (tên cũ: OAuth consent screen), điền tên ứng dụng, chọn **External**, rồi thêm chính Gmail của bạn vào **Test users**.
4. Vào **Clients → Create client**, chọn **Web application**. Ở **Authorized redirect URIs** dán đúng dòng này:

   ```
   http://localhost:5678/rest/oauth2-credential/callback
   ```

5. Chép lại Client ID và Client secret.

**Trong `.env`**: đổi `HR_EMAIL` thành Gmail đó rồi chạy lại lệnh ở mục 1. Từ đây đăng nhập n8n bằng email mới.

**Trong n8n** (http://localhost:5678), mở **Credentials**. Có sẵn ba ô `Gmail account`, `Google Calendar account`, `Google Drive account`. Với từng ô: dán Client ID và Client secret, bấm **Sign in with Google**, tích hết các quyền. Google báo ứng dụng chưa được xác minh thì chọn **Advanced → Go to …**, vì đó là ứng dụng của chính bạn.

Lưu ý:

- Client secret và tệp `client_secret….json` tải từ Google không được đưa lên GitHub.
- Ứng dụng ở chế độ Testing thì sau 7 ngày Google bắt đăng nhập lại: mở từng ô và bấm Sign in with Google lần nữa.
- Thư cho **ứng viên** gửi tới đúng email họ khai khi nộp hồ sơ. Khi thử, hãy nộp bằng email của bạn.
- Thư cho **nhân viên** mặc định dồn về `HR_EMAIL`, không gửi ra ngoài (cài đặt `wf2_send_to_real_email`).

### Dùng sổ tay của riêng bạn

Tạo một Google Docs từ nội dung `docs/so-tay-nhan-vien.md`, mỗi mục một tiêu đề Heading 2. Điền mã tệp vào `SO_TAY_FILE_ID` trong `.env`, chạy lại lệnh ở mục 1. Luồng HD1 sẽ tự bật và đọc tệp lúc 6:00 mỗi ngày; muốn nạp ngay thì mở HD1 trong n8n và bấm chạy.

## 6. Lệnh hay dùng

| Việc | Lệnh |
|---|---|
| Dừng, giữ dữ liệu | `docker compose stop` |
| Chạy lại | `docker compose up -d` |
| Xem một phần đang báo gì | `docker compose logs -f n8n` (hoặc `api`, `db`, `web`) |
| Xem dữ liệu trong database | `docker compose exec db psql -U postgres` |
| Lấy bản mới của nhóm | `git pull`, rồi `docker compose up -d --build` |
| Xoá sạch, làm lại từ đầu | `docker compose down -v` (mất hết dữ liệu và kết nối Google trên máy) |

## 7. Lỗi thường gặp

| Thấy | Làm |
|---|---|
| `port is already allocated` | Cổng đang có chương trình khác dùng. Đổi `WEB_PORT` hoặc `N8N_PORT` trong `.env`. Đổi `N8N_PORT` thì sửa cả địa chỉ ở bước 4 của mục 5 |
| `Cannot connect to the Docker daemon` | Docker chưa mở |
| n8n chưa vào được | Lần đầu n8n nạp luồng khoảng nửa phút. Chờ `docker compose ps` báo `healthy` |
| Đăng nhập sai mật khẩu | Dùng đúng `HR_EMAIL`, `HR_PASSWORD` trong `.env`. Sai 10 lần thì chờ 5 phút |
| Hồ sơ mới không có điểm | Chưa có key Gemini hoặc hết lượt. Xem mục 3 |
| Luồng báo `Unable to sign without access token` | Chưa nối Google. Xem mục 5 |
| Trợ lý hỏi đáp báo chưa trả lời được | Gói AI chưa tải xong hoặc chưa bật. Xem mục 4 |
| Sửa `schema.sql`, `seed.sql` mà không thấy đổi | Các tệp này chỉ chạy khi database còn trống. Chạy `docker compose down -v` rồi chạy lại |

## 8. Sửa code

**Web:** để hệ thống Docker chạy, mở thêm bản phát triển, sửa là thấy ngay:

```bash
cd frontend && cp .env.example .env.local && npm install && npm run dev -- --port 5174
```

**Backend:** sửa trong `backend/src/`, chạy `backend/tests/chay-test.sh`, rồi `docker compose up -d --build api`.

**Luồng n8n:** sửa trong n8n, xong thì tải về bằng **⋯ → Download** và chép đè lên đúng tệp trong `workflows/`. Trước khi commit, đổi email của bạn trong tệp về `hr@abctech.example` và lịch về "primary".

Khi tệp trong `workflows/` thay đổi, lần khởi động n8n kế tiếp nạp lại tất cả và ghi đè phần bạn sửa dở trong n8n. Vì vậy hãy tải về trước khi `git pull`.

## 9. Đưa lên máy chủ

Thư mục `deploy/` dùng cho máy chủ có tên miền: tự có HTTPS, chỉ mở cổng web ra Internet.

1. Chép `deploy/*` vào một thư mục trên máy chủ, chép thêm `backend/` và `database/` vào cùng chỗ.
2. Tạo bốn tệp cấu hình, không đưa lên git:

   | Tệp | Nội dung |
   |---|---|
   | `.env` | `BASE_DOMAIN`, `PORTAL_DOMAIN`, `N8N_VERSION=2.45.5` |
   | `.env.db` | `POSTGRES_PASSWORD` |
   | `.env.api` | `DATABASE_URL=postgres://hr_api:…@db:5432/postgres`, `SIGN_SECRET` (ít nhất 32 ký tự ngẫu nhiên) |
   | `.env.n8n` | `N8N_RUNNERS_AUTH_TOKEN` |

3. Bật `db`, chạy lần lượt `schema.sql`, `seed.sql`, `so-tay.sql` bằng tài khoản `postgres`, đặt mật khẩu cho `hr_api`. Trong `app_settings` sửa `hr_notify_email`, `demo_email`, `portal_url`.
4. Bật các dịch vụ còn lại, tạo tài khoản HR bằng `dat-mat-khau-hr.sh`, nhập key bằng `nhap-key-gemini.sh`.
5. Tạo hai chuỗi ngẫu nhiên làm khoá cho n8n, lưu bản băm SHA-256 vào `api_clients` (scope `n8n` và `gemini`), chuỗi gốc chỉ nhập vào credential trong n8n.
6. Nạp luồng bằng `nap-luong.sh`, gắn credential Google.
7. Dựng web bằng `npm run build` với `VITE_API_URL=/api`, chép `frontend/dist` vào thư mục `portal/`.
