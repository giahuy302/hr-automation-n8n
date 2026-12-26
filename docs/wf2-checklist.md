# Checklist vận hành WF2 — Onboarding & Đào tạo

## Kiểm tra dữ liệu mẫu & template

- Đảm bảo mỗi vị trí tuyển dụng (`jobs`) đang mở đều có bộ `onboarding_templates` tương ứng.
- Kiểm tra danh mục `courses` đang `active` để AI gợi ý đúng khoá học phù hợp.

## Kiểm tra webhook & kết nối dịch vụ

- Xác nhận `workflow` `wf2-onboarding` ở trạng thái active trên n8n để các trigger lịch (`08:00`, `08:30`, `09:00`) hoạt động đúng giờ.
- Kiểm tra lại đường dẫn `/webhook/bao-cao-task-pg` và `/webhook/hr-duyet-pg` khớp với `app_settings.webhook_base`.

## Kiểm tra trước khi demo

- Chuẩn bị sẵn ít nhất 1 đầu việc ở trạng thái `submitted` có tệp minh chứng để thử duyệt trên màn hình Onboarding.
- Chuẩn bị sẵn 1 nhân viên có đầu việc quá hạn để minh hoạ thẻ `Việc quá hạn` và nút `Nhắc`.

## Xác nhận cuối kỳ

- Hoàn tất rà soát tài liệu vận hành và kịch bản kiểm thử các nhánh A, B, C, G, H của WF2.
- Đảm bảo Google Drive folder lưu minh chứng và `link_secret` đồng bộ giữa n8n và `app_settings`.
- Sẵn sàng bàn giao và nghiệm thu luồng Onboarding & Đào tạo (WF2).
