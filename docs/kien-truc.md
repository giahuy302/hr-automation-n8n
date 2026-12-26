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

## Backend

Địa chỉ gốc: `https://<PORTAL_DOMAIN>/api`. Mã nguồn: `backend/src/`.

| Nhóm đường dẫn | Ai gọi | Xác thực bằng |
|---|---|---|
| `/auth/*` | Trang đăng nhập | Email và mật khẩu HR |
| `/public/*` | Ứng viên, nhân viên | Trang ứng tuyển mở tự do; các trang còn lại cần link có chữ ký HMAC trong email |
| `/hr/*` | Cổng HR | Mã phiên còn hạn và tài khoản trong `hr_users` còn hoạt động |
| `/files/*` | Người mở tệp | Link có chữ ký và hạn dùng |
| `/n8n/*` | n8n | Header `x-api-key`; database chỉ lưu bản băm SHA-256 trong `api_clients`. Không mở ra Internet |
| `/gemini/*` | n8n | Khoá riêng, cũng nằm trong `api_clients`. Không mở ra Internet |

| Tệp | Nội dung |
|---|---|
| `index.ts` | Khai báo đường dẫn, đổi lỗi thành câu trả lời dễ hiểu |
| `core.ts` | Kết nối database, kiểm tra API key, hàng đợi việc, link có chữ ký |
| `dang-nhap.ts` | Đăng nhập, đăng xuất, kiểm tra phiên HR |
| `kho-tep.ts` | Nhận, lưu và mở tệp |
| `gemini.ts` | Gọi Gemini, tự đổi key |
| `events.ts` | Hàng đợi việc, thử lại, rà các hạn đã quá |
| `tuyen-dung.ts`, `cham-diem.ts` | Hồ sơ, lời mời, lịch phỏng vấn; tính điểm từ câu trả lời của AI |
| `onboarding.ts` | Nhân viên, checklist, nhắc việc, hết thử việc |
| `phan-hoi.ts` | Phản hồi, KPI, việc hỗ trợ |
| `so-tay.ts` | Lưu sổ tay và tìm mục gần nghĩa với câu hỏi |
| `tro-ly.ts` | Vé cho trợ lý HR, tra cứu nhân viên, kiểm tra bản nháp KPI và nhắc việc |
| `cong-hr.ts` | Dữ liệu cho cổng HR, thao tác chỉ đổi dữ liệu |

### Cài đặt chỉ sửa trong database

Bảng `app_settings`, có tác dụng ngay ở lần chạy kế tiếp:

| Khoá | Ý nghĩa |
|---|---|
| `wf2_dry_run` | `true`: các luồng onboarding làm đủ bước nhưng không gửi thư |
| `wf2_send_to_real_email` | `false`: thư cho nhân viên dồn về `demo_email` |
| `proof_drive_folder_id` | Mã thư mục Google Drive chứa bằng chứng onboarding, `root` là My Drive |
| `portal_url` | Địa chỉ web dùng để tạo link trong email |
| `handbook_file_id` | Mã tệp Google Docs của sổ tay nhân viên |

### AI được làm tới đâu

AI chỉ xếp mức từng kỹ năng và phải kèm trích dẫn. Backend đối chiếu trích dẫn với nội dung CV, trích dẫn không có thật thì tính 0 điểm, rồi mới nhân trọng số. AI lỗi thì hồ sơ vẫn sang HR kèm ghi chú "cần đọc CV". Quyết định luôn là của HR.

TD1 gọi Gemini bằng node HTTP ở chế độ JSON (`responseMimeType: application/json`), vì node Gemini có sẵn của n8n không bật được chế độ này. Khi thử trên cùng một CV, node có sẵn làm vỡ dấu tiếng Việt ở 5 trên 8 lượt, chế độ JSON không vỡ lượt nào trong 4 lượt và nhanh hơn.

Công tắc "Tự đặt lịch duyệt hồ sơ ưu tiên" nằm ở trang Cài đặt của cổng HR (khoá `auto_review_calendar`).

## Hỏi đáp, tra cứu (RAG và AI Agent)

```
Google Docs → HD1 cắt mục, đổi thành dãy số → backend lưu vào handbook_chunks
Nhân viên mở link trong thư chào mừng hoặc thư nhắc việc, hỏi trên web → HD2 AI Agent → HD3 tra sổ tay → backend tìm 4 mục gần nghĩa nhất → AI trả lời kèm nguồn
```

- **RAG** là cho AI đọc đúng đoạn sổ tay trước khi trả lời. Dãy số ý nghĩa do `bge-m3` tạo, chạy trong container `ollama`.
- **AI Agent** tự quyết định có cần tra sổ tay hay không: chào hỏi thì không tra, hỏi quy định thì bắt buộc tra.
- **Backend tìm trong database** bằng pgvector (`so-tay.ts`). Không dùng node Vector Store của n8n, vì node đó nối thẳng vào database.
- **Mô hình:** Gemini 3.5 Flash-Lite. Trên máy chủ, hết lượt thì tự chuyển sang Gemma 4 E4B trong `ollama`, chậm hơn nhưng không giới hạn lượt. Bản máy cá nhân không tải sẵn Gemma; muốn dùng thì chạy `docker compose exec ollama ollama pull gemma4:e4b-it-qat` (6,1 GB).
- **Web gọi thẳng HD2**, vì chat cần câu trả lời ngay. Trợ lý HR (PH4) cũng vậy. Hai chỗ này không đi qua hàng đợi. Luồng chỉ đọc sổ tay, không đọc hồ sơ nhân viên hay ứng viên.
- **Sửa sổ tay:** sửa trên Google Docs, mỗi mục một tiêu đề Heading 2, rồi chạy HD1. Tệp gốc nằm ở `docs/so-tay-nhan-vien.md`.

Kết quả thử ngày 26/12/2026: 12 câu có trong sổ tay đúng cả 12, trung vị 5,3 giây; 3 câu không có trong sổ tay thì trợ lý đều nói chưa ghi.

## Trợ lý HR (AI Agent biết làm việc)

```
HR gõ yêu cầu → backend cấp vé 30 phút → PH4 AI Agent → công cụ tra cứu và soạn → thẻ xác nhận trên cổng → HR bấm nút → cổng gọi /hr/* để lưu
```

- **AI không có đường nào để ghi dữ liệu.** Các đường dẫn trong `tro-ly.ts` chỉ đọc hoặc kiểm tra bản nháp. Lệnh ghi nằm ở `/hr/*`, chỉ chạy với phiên đăng nhập của HR.
- **Vé vào cửa:** backend ký vé cho HR đã đăng nhập, luồng PH4 nhờ backend kiểm tra vé trước khi gọi AI. Vé sai hoặc quá 30 phút thì dừng.
- **Backend kiểm tra bản nháp:** đúng mã nhân viên, đúng chỉ tiêu của vị trí, không nhập cho tuần sau, số không âm. Trùng tên thì trả về danh sách để AI hỏi lại.
- **Năm công cụ:** `tim_nhan_vien`, `viec_can_lam`, `soan_nhap_kpi`, `soan_nhac_viec`, `tra_so_tay`.
- **Không làm:** mời, nhận, loại ứng viên; xoá dữ liệu; đổi cài đặt.
- **Mô hình:** Gemini 3.5 Flash-Lite, dự phòng Gemini 3.1 Flash-Lite. Mỗi yêu cầu dùng khoảng 3 lượt gọi. Gemma nhỏ không hợp việc này: chậm và hay hỏi thừa.

## Endpoint xoay key Gemini

`backend/src/gemini.ts` (đường dẫn `/gemini`) đứng giữa n8n và Google. Key 1 hết lượt (429), hết tiền (402) hoặc hỏng thì thử key 2, rồi key 3. Key hết lượt nghỉ một phút, key hỏng nghỉ mười phút. Mọi node Gemini dùng credential "Gemini xoay 3 key (qua endpoint)", ô Host trỏ tới endpoint này.

Key thật nằm trong `.env` (máy cá nhân) hoặc `.env.gemini` (máy chủ, nhập bằng `deploy/nhap-key-gemini.sh`). Thay key không cần sửa n8n. n8n đăng nhập vào endpoint bằng mật khẩu riêng, database chỉ giữ bản băm.

## Cài đặt

Xem [cai-dat.md](cai-dat.md): chạy trên máy cá nhân, điền key, nối Google, đưa lên máy chủ.

## Dữ liệu mô phỏng

`database/du-lieu-mo-phong.sql` dựng dữ liệu của một công ty giả định hoạt động từ 31/08/2026: ứng viên, kết quả AI, phỏng vấn, nhân viên, checklist, đào tạo, KPI, phản hồi, nhật ký. Mọi người trong đó đều hư cấu. Các dòng này có dấu riêng để phân biệt: `legacy_id` bắt đầu bằng `MP-`, `is_sample = true`, KPI có `source = 'mo_phong'`.

```sql
select mo_phong.nap();
drop schema mo_phong cascade;
```

`docker compose up` tự chạy hai lệnh này ở lần đầu. Không muốn dữ liệu mô phỏng thì đặt `DU_LIEU_MO_PHONG=khong` trong `.env`.

## Kiểm thử backend

```bash
backend/tests/chay-test.sh
```

Lệnh này dựng một Postgres tạm bằng Docker, chạy 21 bài thử rồi tự xoá. Không đụng tới dữ liệu thật.
