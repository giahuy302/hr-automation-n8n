# Các luồng n8n

| Thư mục | Nội dung |
|---|---|
| `tuyen-dung/`, `onboarding/`, `phan-hoi/`, `hoi-dap/` | 14 luồng theo mảng, mỗi luồng làm một việc |
| `chung/` | CHUNG 1 nhận việc từ backend rồi gọi đúng luồng; CHUNG 2 xử lý lỗi |
| `ban-cu/` | Bản giữa kỳ, n8n nối thẳng vào database. Giữ để đối chiếu, **không nạp khi chạy** |

Chạy bằng Docker thì 16 luồng tự nạp vào n8n, không cần nhập tay. Email trong tệp là địa chỉ mẫu `hr@abctech.example`, lúc nạp được thay bằng `HR_EMAIL` trong `.env`. Danh sách việc của từng luồng: [docs/kien-truc.md](../docs/kien-truc.md).
