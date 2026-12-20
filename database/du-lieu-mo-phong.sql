-- ============================================================================
-- DỮ LIỆU MÔ PHỎNG: ABC Tech hoạt động từ 31/08/2026 tới ngày chạy. Người, email, số điện thoại đều là hư cấu.
-- Mọi dòng tạo ra có dấu riêng: legacy_id 'MP-…', is_sample = true, KPI source = 'mo_phong', nhật ký n8n_execution_id = 'mo-phong'.
-- Chạy: select mo_phong.nap();  rồi: drop schema mo_phong cascade;
-- ============================================================================
create schema if not exists mo_phong;
create or replace function mo_phong.slug(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(translate(lower(translate(t, 'ĐÁÂẤÔƯ', 'đáâấôư')), 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ',
    repeat('a', 17) || repeat('e', 11) || repeat('i', 5) || repeat('o', 17) || repeat('u', 11) || repeat('y', 5) || 'd'), '[^a-z0-9]+', '.', 'g'), '.') $$;
-- Đưa một thời điểm về giờ làm việc gần nhất sau đó
create or replace function mo_phong.gio_lam(t timestamptz) returns timestamptz language plpgsql immutable as $$
declare l timestamp := t at time zone 'Asia/Ho_Chi_Minh'; m interval := make_interval(mins => extract(minute from t)::int);
begin
  if extract(hour from l) >= 17 then l := date_trunc('day', l) + interval '1 day 8 hours 30 minutes' + m;
  elsif extract(hour from l) < 8 then l := date_trunc('day', l) + interval '8 hours 30 minutes' + m; end if;
  if extract(isodow from l) = 6 then l := l + interval '2 days'; elsif extract(isodow from l) = 7 then l := l + interval '1 day'; end if;
  return l at time zone 'Asia/Ho_Chi_Minh';
end $$;

create or replace function mo_phong.nap() returns jsonb language plpgsql as $fn$
#variable_conflict use_column
declare
  tz constant text := 'Asia/Ho_Chi_Minh';
  nay date := (now() at time zone tz)::date; goc date := date '2026-08-31';
  hop text := coalesce((select value #>> '{}' from public.app_settings where key = 'demo_email'), 'hr@example.com');
  ho text[] := array['Nguyễn','Trần','Lê','Phạm','Hoàng','Vũ','Đặng','Bùi','Đỗ','Hồ','Ngô','Dương','Phan','Võ','Trương','Lâm','Mai'];
  nam text[] := array['Minh Khang','Quốc Huy','Gia Bách','Đức Anh','Tuấn Kiệt','Hải Nam','Thành Đạt','Trọng Nhân','Nhật Quang','Hữu Phước','Duy Tân','Anh Khoa','Văn Hậu','Bảo Long','Công Vinh','Đình Phong','Thế Hiển','Xuân Trường','Minh Tâm','Hoàng Sơn','Khắc Dũng','Phúc Thịnh','Quang Hải','Việt Cường','Tiến Đạt','Mạnh Hùng','Trung Kiên','Ngọc Thạch','Chí Thiện','Bá Lộc','Đăng Khôi','Hồng Phúc','Thanh Liêm','Nam Phương','Quý Đôn','Vĩnh Khang','Gia Hưng','Thái Bình','Đông Quân','Anh Tú','Quang Vinh','Tấn Phát','Hoài Đức','Kim Long','Xuân Bách','Nhật Tân','Minh Triết','Hữu Tài'];
  nu text[] := array['Mai Anh','Ngọc Bích','Thu Hiền','Khánh Vy','Bảo Trân','Phương Thảo','Thanh Trúc','Diệu Linh','Hồng Nhung','Quỳnh Như','Minh Châu','Hoài Thương','Thùy Dương','Tường Vi','Kim Ngân','Lan Chi','Yến Nhi','Hải Yến','Bích Phượng','Cẩm Tú','Thảo Nguyên','Ánh Tuyết','Ngọc Hân','Phương Uyên','Thanh Mai','Trà My','Hà Giang','Minh Thư','Gia Hân','Thu Phương','Kiều Oanh','Mỹ Duyên','Như Quỳnh','Anh Thư','Huyền Trang','Tuyết Nhi','Kim Oanh','Thúy Hằng','Bảo Ngọc','Việt Hà','Tâm Đan','Hương Giang','Linh Đan','Mộc Miên','Thiên Kim','Uyển Nhi','Xuân Mai','Đan Lê'];
  cty text[] := array['Công ty Minh Phát','Công ty Sao Việt','Công ty Đông Hải','Công ty Tân Long','Công ty Bình An Soft','Công ty Trí Tín','Công ty Hoa Sen Digital'];
  tuan int[] := array[4,5,6,6,7,7,8,7,6,5,7,6,5,4,4,3,6];
  vt text[] := array['002','001','005','002','003','001','002','005','006','001','002','004','003','005','002','001','003'];
  mau text[] := array['R1','H','R1','R2','R1','W','R1','H','R2'];
  w int; j int; i int := 0; n_pv int := 0; kq text; q int; jb public.jobs%rowtype; ten text; mail text; c text; e text; k record; r float8; lv int; tong numeric; nk int; pt int;
  t0 timestamptz; t1 timestamptz; t2 timestamptz; pv timestamptz; t3 timestamptz; nam_kn int; cv text; ct text; dong text; kn text; crit jsonb; ver text[]; hoi text[]; manh text; diem int; ngay date;
  g record; p text; bac float8; s int; so_am int := 0; so_duong int := 0; am record; f text; a text; han date; tuoi int;
begin
  if exists (select 1 from public.candidates where legacy_id like 'MP-%') then raise exception 'Dữ liệu mô phỏng đã được nạp rồi.'; end if;
  perform set_config('app.skip_events', 'on', true); perform setseed(0.2026);

  -- ================= 1. Vị trí, kỹ năng, khoá học, checklist mẫu =================
  update public.jobs v set headcount = x.n, hiring_manager = x.ql, posted_on = x.d, status = x.st from (values
    ('JOB-001', 8, 'Đoàn Văn Khải', date '2026-08-28', 'open'), ('JOB-002', 12, 'Phùng Nhật Minh', date '2026-08-28', 'open'),
    ('JOB-003', 6, 'Tô Hoàng Long', date '2026-08-31', 'open'), ('JOB-004', 2, 'Đinh Thị Lan Hương', date '2026-09-01', 'closed')) x(id, n, ql, d, st) where v.job_id = x.id;
  insert into public.jobs (job_id, title, department, headcount, description, hiring_manager, status, posted_on) values
    ('JOB-005', 'Back-end Developer', 'Engineering', 6, 'Xây dựng API và dịch vụ phía máy chủ; thiết kế cơ sở dữ liệu; tối ưu truy vấn; phối hợp với nhóm front-end và QA khi phát hành.', 'Phùng Nhật Minh', 'open', '2026-08-31'),
    ('JOB-006', 'Kỹ sư Kiểm thử (QA)', 'Quality Assurance', 3, 'Viết và chạy ca kiểm thử cho web và API; theo dõi lỗi tới khi đóng; xây bộ kiểm thử tự động cho các luồng chính.', 'Vương Mỹ Lệ', 'open', '2026-09-01')
  on conflict do nothing;
  insert into public.job_skills (job_id, position, skill) values
    ('JOB-005',1,'Node.js'),('JOB-005',2,'PostgreSQL'),('JOB-005',3,'Thiết kế API'),('JOB-005',4,'Git'),('JOB-005',5,'Docker'),
    ('JOB-006',1,'Viết ca kiểm thử'),('JOB-006',2,'Kiểm thử API'),('JOB-006',3,'Kiểm thử tự động'),('JOB-006',4,'SQL'),('JOB-006',5,'Quản lý lỗi') on conflict do nothing;
  insert into public.courses (course_id, name, skill, job_id, level, duration_hours, cost_vnd, validity_days, prerequisite_id) values
    ('CRS-013','Thiết kế API và cơ sở dữ liệu','Thiết kế API','JOB-005','intermediate',5,600000,null,'CRS-001'), ('CRS-014','Bảo mật và giám sát API','Docker','JOB-005','advanced',6,800000,365,'CRS-013'),
    ('CRS-015','Viết ca kiểm thử và quản lý lỗi','Viết ca kiểm thử','JOB-006','intermediate',4,400000,null,'CRS-001'), ('CRS-016','Kiểm thử tự động giao diện web','Kiểm thử tự động','JOB-006','advanced',8,900000,null,'CRS-015') on conflict do nothing;
  update public.onboarding_templates set task_name = 'Đánh giá hết thử việc theo kỹ năng của vị trí' where task_name like 'Đánh giá hết thử việc theo required_skills%';
  update public.onboarding_templates set task_name = 'Ghi nhận KPI lần đầu làm mốc so sánh' where task_name like 'Ghi nhận KPI lần đầu vào tab KPI%';
  update public.onboarding_tasks set task_name = 'Đánh giá hết thử việc theo kỹ năng của vị trí' where task_name like 'Đánh giá hết thử việc theo required_skills%';
  update public.onboarding_tasks set task_name = 'Ghi nhận KPI lần đầu làm mốc so sánh' where task_name like 'Ghi nhận KPI lần đầu vào tab KPI%';
  perform setval('public.jobs_code_seq', 6); perform setval('public.courses_code_seq', 16);
  if not exists (select 1 from public.onboarding_templates where job_id = 'JOB-005') then
    insert into public.onboarding_templates (job_id, task_name, category, owner_role, due_offset_days, course_id, required)
    select 'JOB-005', replace(replace(task_name, 'Git, pull request và kiểm thử web', 'Thiết kế API và cơ sở dữ liệu'), 'tối ưu hiệu năng front-end', 'bảo mật và giám sát API'),
           category, owner_role, due_offset_days, case course_id when 'CRS-003' then 'CRS-013' when 'CRS-007' then 'CRS-014' end, required
      from public.onboarding_templates where job_id = 'JOB-002' and status = 'active' order by due_offset_days, template_id;
    insert into public.onboarding_templates (job_id, task_name, category, owner_role, due_offset_days, course_id, required)
    select 'JOB-006', case when task_name like 'Hoàn thành pull request%' then 'Chạy bộ ca kiểm thử đầu tiên có buddy kèm' when task_name like 'Đọc tài liệu kiến trúc%' then 'Đọc quy trình kiểm thử và tiêu chí nghiệm thu'
             else replace(replace(replace(task_name, 'Git, pull request và kiểm thử web', 'Viết ca kiểm thử và quản lý lỗi'), 'tối ưu hiệu năng front-end', 'kiểm thử tự động giao diện web'), 'cài IDE, tạo sẵn tài khoản Git và Jira', 'tạo sẵn tài khoản Jira và môi trường kiểm thử') end,
           category, owner_role, due_offset_days, case course_id when 'CRS-003' then 'CRS-015' when 'CRS-007' then 'CRS-016' end, required
      from public.onboarding_templates where job_id = 'JOB-002' and status = 'active' order by due_offset_days, template_id;
  end if;

  create temp table _kn (job text, skill text, hi text, hi2 text, hoi text) on commit drop;
  insert into _kn values
    ('JOB-001','Windows','Cài đặt và xử lý lỗi Windows 10/11 cho hơn 120 máy trạm','Triển khai Windows qua image cho văn phòng 80 người','Bạn xử lý thế nào khi máy Windows không vào được miền?'),
    ('JOB-001','Phần cứng/phần mềm','Thay thế, nâng cấp linh kiện và quản lý 150 thiết bị văn phòng','Kiểm kê và bảo trì máy tính, máy in cho 3 chi nhánh','Hãy kể một ca hỏng phần cứng khó nhất bạn từng xử lý.'),
    ('JOB-001','Mạng LAN','Đi dây, cấu hình switch và cấp IP cho văn phòng 2 tầng','Xử lý sự cố mất kết nối LAN và Wi-Fi hằng ngày','Khi một phòng mất mạng LAN, bạn kiểm tra theo thứ tự nào?'),
    ('JOB-001','Xử lý ticket','Xử lý trung bình 45 ticket mỗi tuần trên hệ thống Jira Service','Tiếp nhận và phân loại ticket, giữ 95% đúng SLA','Bạn sắp xếp ưu tiên khi có 10 ticket cùng lúc ra sao?'),
    ('JOB-001','Giao tiếp hỗ trợ','Hướng dẫn người dùng qua điện thoại và viết 20 bài hướng dẫn nội bộ','Hỗ trợ trực tiếp phòng kế toán và kinh doanh, được đánh giá 4,8/5','Bạn giải thích lỗi kỹ thuật cho người không rành máy tính thế nào?'),
    ('JOB-002','HTML','Dựng 12 trang giới thiệu sản phẩm bằng HTML ngữ nghĩa','Chuyển thiết kế Figma thành HTML đạt chuẩn truy cập','Bạn dùng thẻ HTML ngữ nghĩa trong trường hợp nào?'),
    ('JOB-002','CSS','Xây bộ giao diện responsive bằng CSS Grid và Flexbox','Viết lại CSS cho trang bán hàng, giảm 40% dung lượng','Bạn xử lý giao diện vỡ trên điện thoại ra sao?'),
    ('JOB-002','JavaScript','Phát triển giỏ hàng và trang quản trị bằng JavaScript và React','Viết JavaScript cho biểu đồ thời gian thực của trang báo cáo','Bạn gỡ một lỗi JavaScript chỉ xảy ra trên máy khách như thế nào?'),
    ('JOB-002','Git','Làm việc theo nhánh Git và review pull request trong nhóm 6 người','Quản lý phát hành bằng Git tag và nhánh release','Khi hai người sửa cùng một tệp, bạn giải quyết xung đột Git thế nào?'),
    ('JOB-002','Tích hợp API','Tích hợp API thanh toán và API vận chuyển cho website bán lẻ','Gọi REST API, xử lý lỗi mạng và trạng thái chờ','Bạn làm gì khi API trả lỗi 500 giữa lúc khách thanh toán?'),
    ('JOB-002','Kiểm thử giao diện','Viết kiểm thử giao diện bằng Playwright cho 8 luồng chính','Kiểm thử giao diện trên Chrome, Safari và Firefox trước khi phát hành','Bạn kiểm thử giao diện trên nhiều trình duyệt bằng cách nào?'),
    ('JOB-003','Mạng máy tính','Cấu hình VLAN, định tuyến và VPN cho mạng máy tính 300 thiết bị','Thiết kế lại sơ đồ mạng máy tính khi công ty chuyển văn phòng','Bạn chia VLAN cho công ty 5 phòng ban ra sao?'),
    ('JOB-003','Phần cứng','Lắp đặt và bảo trì 14 máy chủ, tủ rack và UPS','Thay ổ cứng nóng và kiểm tra phần cứng máy chủ định kỳ','Dấu hiệu nào cho biết phần cứng máy chủ sắp hỏng?'),
    ('JOB-003','Giám sát','Dựng hệ thống giám sát Zabbix và Grafana cho 60 dịch vụ','Đặt ngưỡng cảnh báo giám sát, giảm 60% cảnh báo giả','Bạn chọn ngưỡng cảnh báo giám sát dựa vào đâu?'),
    ('JOB-003','Xử lý sự cố','Trực xử lý sự cố ngoài giờ, đưa thời gian khôi phục về dưới 30 phút','Phân tích nguyên nhân gốc sau mỗi lần xử lý sự cố','Hãy kể một lần bạn xử lý sự cố lúc nửa đêm.'),
    ('JOB-003','Tài liệu vận hành','Viết tài liệu vận hành và quy trình sao lưu cho 25 hệ thống','Duy trì tài liệu vận hành, cập nhật sau mỗi thay đổi','Tài liệu vận hành tốt cần có những phần nào?'),
    ('JOB-004','Quản lý dự án','Quản lý dự án chuyển đổi số 9 tháng, bàn giao đúng hạn','Điều phối 4 dự án song song với 20 thành viên','Bạn làm gì khi dự án trễ hai tuần?'),
    ('JOB-004','SDLC','Chuẩn hoá SDLC theo Scrum cho 3 nhóm phát triển','Đưa kiểm thử vào sớm trong SDLC, giảm lỗi sau phát hành','Bạn chọn mô hình SDLC theo tiêu chí nào?'),
    ('JOB-004','Lập ngân sách','Lập ngân sách CNTT 4 tỷ đồng mỗi năm và báo cáo hằng quý','Đàm phán nhà cung cấp, tiết kiệm 12% ngân sách','Bạn bảo vệ một khoản ngân sách trước ban giám đốc thế nào?'),
    ('JOB-004','Quản lý nhóm','Quản lý nhóm 12 kỹ sư, xây lộ trình phát triển cá nhân','Tuyển và đào tạo 7 nhân sự mới trong một năm','Bạn xử lý mâu thuẫn trong nhóm ra sao?'),
    ('JOB-004','API và hạ tầng','Duyệt kiến trúc API và hạ tầng cloud cho hệ thống bán hàng','Chuyển hạ tầng từ máy chủ vật lý lên cloud','Khi nào nên tách một hệ thống thành nhiều dịch vụ?'),
    ('JOB-005','Node.js','Xây dịch vụ đơn hàng bằng Node.js phục vụ 5.000 người dùng mỗi ngày','Viết lại dịch vụ thông báo bằng Node.js và hàng đợi','Bạn tìm nguyên nhân rò bộ nhớ trong Node.js thế nào?'),
    ('JOB-005','PostgreSQL','Thiết kế bảng và tối ưu truy vấn PostgreSQL từ 4 giây xuống 200 ms','Vận hành PostgreSQL có sao lưu và nhân bản','Bạn đọc kế hoạch thực thi truy vấn để làm gì?'),
    ('JOB-005','Thiết kế API','Thiết kế API REST có phân trang, phân quyền và tài liệu OpenAPI','Thiết kế API cho ứng dụng di động và web dùng chung','Làm sao để một API gọi lại nhiều lần mà không tạo trùng dữ liệu?'),
    ('JOB-005','Git','Dùng Git với pull request bắt buộc review trong nhóm 8 người','Thiết lập quy ước commit và nhánh Git cho nhóm mới','Bạn khôi phục thế nào khi lỡ xoá một nhánh Git?'),
    ('JOB-005','Docker','Đóng gói 9 dịch vụ bằng Docker và chạy trên máy chủ Linux','Viết Docker Compose cho môi trường phát triển của cả nhóm','Vì sao nên tách bước build và bước chạy trong Docker?'),
    ('JOB-006','Viết ca kiểm thử','Viết ca kiểm thử cho phân hệ kho, gồm hơn 300 ca','Viết ca kiểm thử từ tài liệu yêu cầu và rà cùng nhóm nghiệp vụ','Bạn viết ca kiểm thử cho màn hình đăng nhập gồm những gì?'),
    ('JOB-006','Kiểm thử API','Kiểm thử API bằng Postman cho 40 đường dẫn','Kiểm thử API ở các trường hợp sai quyền và thiếu dữ liệu','Ngoài mã trả về, bạn kiểm tra gì khi kiểm thử API?'),
    ('JOB-006','Kiểm thử tự động','Xây bộ kiểm thử tự động bằng Playwright chạy mỗi đêm','Chuyển 60 ca lặp lại sang kiểm thử tự động','Ca nào không nên đưa vào kiểm thử tự động?'),
    ('JOB-006','SQL','Dùng SQL đối chiếu dữ liệu sau mỗi lần nhập liệu','Viết câu SQL kiểm tra báo cáo doanh thu','Bạn dùng SQL để kiểm tra dữ liệu trùng ra sao?'),
    ('JOB-006','Quản lý lỗi','Quản lý lỗi trên Jira, theo dõi tới khi đóng','Phân loại mức độ và quản lý lỗi cho 3 đợt phát hành','Bạn và lập trình viên bất đồng về một lỗi thì làm gì?');

  -- ================= 2. Dọn các hồ sơ thử cũ cho đúng một câu chuyện =================
  update public.candidates v set full_name = x.moi from (values ('CAN-0022','Nguyễn Minh Khôi'),('CAN-0023','Trần Thu Ngân'),('CAN-0024','Lê Hoàng Phúc'),('CAN-0025','Phạm Thu Hà'),('CAN-0026','Phạm Đức Long')) x(id, moi)
   where v.candidate_id = x.id and (v.full_name like '%Demo%');
  update public.employees v set full_name = regexp_replace(full_name, '\s+Demo$', '') where full_name like '% Demo';
  update public.cv_analyses v set cv_text = replace(cv_text, 'NGUYEN MINH DEMO', upper(replace(mo_phong.slug(x.full_name), '.', ' '))) from public.candidates x where x.candidate_id = v.candidate_id and v.cv_text like '%NGUYEN MINH DEMO%';
  for k in select * from (values ('CAN-0005','withdrawn','candidate','2026-10-14 09:20'),('CAN-0009','rejected','hr','2026-10-29 14:05'),('CAN-0010','rejected','hr','2026-11-03 10:15'),('CAN-0011','rejected','hr','2026-11-05 15:40'),
      ('CAN-0013','rejected','hr','2026-10-27 09:30'),('CAN-0014','withdrawn','candidate','2026-10-23 20:10'),('CAN-0015','rejected','hr','2026-10-29 16:20'),('CAN-0016','rejected','hr','2026-10-16 11:00'),
      ('CAN-0020','interviewed','hr','2026-11-09 10:00'),('CAN-0020','rejected','hr','2026-11-11 09:45')) x(id, toi, ai, luc) loop
    insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) select candidate_id, status, k.toi, k.ai, (k.luc)::timestamp at time zone tz from public.candidates where candidate_id = k.id and status <> k.toi;
    update public.candidates set status = k.toi where candidate_id = k.id;
  end loop;
  update public.interviews v set status = 'completed', result = case when x.status = 'hired' then 'pass' else 'fail' end from public.candidates x where x.candidate_id = v.candidate_id and v.status <> 'cancelled' and x.status in ('hired', 'rejected') and v.result is null;
  delete from public.candidate_events where candidate_id = 'CAN-0023' and to_status = 'awaiting_candidate';
  update public.candidates set status = 'awaiting_hr' where candidate_id = 'CAN-0023' and status = 'awaiting_candidate';
  -- CAN-0025 đi hết quy trình trong một buổi thử: giãn ra đúng nhịp thật
  if exists (select 1 from public.candidates where candidate_id = 'CAN-0025') then
    update public.candidates set applied_at = '2026-12-14 09:12+07' where candidate_id = 'CAN-0025'; update public.cv_analyses set analyzed_at = '2026-12-14 09:13+07' where candidate_id = 'CAN-0025';
    update public.interviews set starts_at = '2026-12-18 15:00+07', ends_at = '2026-12-18 15:45+07' where candidate_id = 'CAN-0025';
    update public.candidate_events v set occurred_at = x.luc::timestamptz from (values ('received','2026-12-14 09:12+07'),('awaiting_hr','2026-12-14 09:13+07'),('awaiting_candidate','2026-12-15 10:05+07'),('interview_scheduled','2026-12-15 13:40+07'),('interviewed','2026-12-18 16:00+07'),('hired','2026-12-21 09:30+07')) x(st, luc)
     where v.candidate_id = 'CAN-0025' and v.to_status = x.st;
  end if;

  -- ================= 3. Nhân viên có từ trước =================
  for k in select * from (values ('Võ Hải Đăng','JOB-001','2025-03-03'),('Trịnh Bảo Ngọc','JOB-002','2024-08-05'),('Lương Minh Đức','JOB-002','2025-05-12'),('Tạ Quang Huy','JOB-003','2024-11-04'),('Hà Quốc Việt','JOB-004','2023-10-02'),('Mai Thanh Sơn','JOB-005','2025-01-06'),('Cao Thùy Dung','JOB-006','2025-09-08')) x(ten, job, vao) loop
    insert into public.employees (legacy_id, job_id, full_name, email, start_date, manager, employment_status, tools_access, is_sample)
    select 'MP-C' || k.vao, k.job, k.ten, mo_phong.slug(k.ten) || '@abctech.example', k.vao::date, hiring_manager, 'official', 'confirmed', true from public.jobs where job_id = k.job returning employee_id into e;
    insert into public.trainings (legacy_id, employee_id, course_id, source, assigned_on, due_on, status, completed_on, certificate_expires_on, cost_vnd) values ('MP-' || e || '-1', e, 'CRS-001', 'manual', '2026-09-01', '2026-09-30', 'completed', date '2026-09-10' + (random() * 15)::int, date '2027-09-20', 0);
  end loop;
  update public.employees v set manager = x.hiring_manager, buddy = case v.job_id when 'JOB-001' then 'Võ Hải Đăng' when 'JOB-002' then 'Trịnh Bảo Ngọc' when 'JOB-003' then 'Tạ Quang Huy' end from public.jobs x where x.job_id = v.job_id and v.legacy_id is distinct from 'x' and coalesce(v.legacy_id, '') not like 'MP-%';

  -- ================= 4. Ứng viên từ tháng 9 tới nay =================
  for w in 0..16 loop for j in 0..tuan[w + 1] - 1 loop
    i := i + 1;
    kq := case w when 16 then (array['SCHED','INV','INV','NEW','NEW','NEW'])[j + 1] when 15 then (array['SCHED','IVD','HOLD'])[j + 1] when 14 then (array['SCHED','IVD','R1','R2'])[j + 1] else mau[(i - 1) % 9 + 1] end;
    ngay := goc + w * 7 + case when w = 16 then (array[0,0,1,3,3,4])[j + 1] else j * 6 / tuan[w + 1] end;
    t0 := (ngay + make_time(8 + (i * 5) % (case when w = 16 then 7 else 13 end), (i * 17) % 60, (i * 7) % 60)) at time zone tz;
    if t0 > now() then t0 := now() - interval '3 hours'; end if;
    select * into jb from public.jobs where job_id = 'JOB-' || vt[(i - 1) % 17 + 1];
    if kq = 'NEW' and jb.status <> 'open' then select * into jb from public.jobs where job_id = 'JOB-005'; end if;
    ten := ho[(i * 5) % 17 + 1] || ' ' || case when i % 2 = 0 then nam[i / 2] else nu[(i + 1) / 2] end;
    mail := case when kq in ('NEW','INV','SCHED','IVD','HOLD') then replace(hop, '@', '+mp' || i || '@') else mo_phong.slug(ten) || '@example.com' end;
    q := case when kq = 'H' then 3 when kq = 'R1' then 1 when kq = 'NEW' then 4 - greatest(j - 2, 1) else 2 end;
    nam_kn := case q when 3 then 3 + i % 4 when 2 then 1 + i % 3 else i % 2 end;
    -- AI chấm: từng kỹ năng có mức, trích dẫn nằm đúng trong nội dung CV
    dong := ''; kn := ''; crit := '[]'; ver := '{}'; hoi := '{}'; manh := ''; tong := 0; select count(*) into nk from public.job_skills where job_id = jb.job_id;
    for k in select s.position as pos, s.skill, x.hi, x.hi2, x.hoi from public.job_skills s left join _kn x on x.job = s.job_id and x.skill = s.skill where s.job_id = jb.job_id order by s.position loop
      r := random(); lv := case q when 3 then case when r < .80 then 2 when r < .98 then 1 else 0 end when 2 then case when r < .50 then 2 when r < .88 then 1 else 0 end else case when r < .14 then 2 when r < .58 then 1 else 0 end end;
      pt := 100 / nk + case when k.pos <= 100 % nk then 1 else 0 end; tong := tong + pt * lv / 2.0;
      ct := case when i % 2 = 0 then k.hi else k.hi2 end;
      if lv = 2 then dong := dong || '- ' || ct || E'\n'; manh := manh || case when manh = '' then '' else ', ' end || k.skill; end if;
      if lv > 0 then kn := kn || case when kn = '' then '' else ', ' end || k.skill; end if;
      if lv < 2 then ver := ver || k.skill; hoi := hoi || k.hoi; end if;
      crit := crit || jsonb_build_object('skill', k.skill, 'level', lv, 'points', pt * lv / 2.0, 'max_points', pt, 'verified', true, 'evidence', case lv when 2 then ct when 1 then k.skill else '' end,
        'reason', case lv when 2 then 'CV nêu việc đã làm cụ thể.' when 1 then 'CV chỉ liệt kê, chưa nêu việc đã làm.' else 'CV chưa nhắc tới kỹ năng này.' end, 'question', case when lv < 2 then k.hoi else '' end);
    end loop;
    diem := round(tong);
    cv := upper(ten) || E'\n' || jb.title || E'\nEmail: ' || mail || E'\n\nKINH NGHIỆM\n' || case when nam_kn = 0 then 'Thực tập sinh tại ' || cty[i % 7 + 1] || ' (2026)' else cty[i % 7 + 1] || ' (' || 2026 - nam_kn || ' - 2026), ' || jb.title end || E'\n'
          || case when dong = '' then E'- Hỗ trợ các công việc chung của nhóm\n' else dong end || E'\nKỸ NĂNG\n' || case when kn = '' then 'Tin học văn phòng, tiếng Anh' else kn end || E'\n\nHỌC VẤN\nCử nhân Công nghệ thông tin';
    insert into public.candidates (legacy_id, job_id, full_name, email, phone, status, cover_letter, consent_at, applied_at, is_sample, created_at)
    values ('MP-' || i, jb.job_id, ten, mail, '0900000' || lpad(i::text, 3, '0'), 'received', case when i % 3 = 0 then 'Tôi quan tâm tới vị trí ' || jb.title || ' và muốn gắn bó lâu dài với ABC Tech.' end, t0, t0, true, t0) returning candidate_id into c;
    t1 := t0 + make_interval(secs => 25 + (i * 11) % 60);
    insert into public.cv_analyses (candidate_id, cv_text, summary, score, criteria, skills_to_verify, interview_questions, cv_email, declared_role, model, rubric_version, analyzed_at)
    values (c, cv, case when manh = '' then 'CV chủ yếu liệt kê kỹ năng, chưa nêu việc cụ thể liên quan tới vị trí.' else 'Có ' || case when nam_kn = 0 then 'thời gian thực tập' else nam_kn || ' năm kinh nghiệm' end || ', nêu rõ việc đã làm với ' || manh || '.' end
      || case when array_length(ver, 1) > 0 then ' Cần xác minh thêm: ' || array_to_string(ver, ', ') || '.' else ' Đáp ứng đủ các kỹ năng của vị trí.' end, diem, crit, ver, hoi, mail, jb.title, 'gemini-3.5-flash-lite', 'job-skills-weighted-v1', t1);
    insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, null, 'received', 'candidate', t0), (c, 'received', 'awaiting_hr', 'system', t1);
    insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id, logged_at) values ('WF1', c, 'cv_scored', 'success', 'AI chấm ' || diem || '/100 cho hồ sơ của ' || ten || '.', 'mo-phong', t1);
    t2 := mo_phong.gio_lam(t0 + make_interval(hours => 5 + (i * 7) % 34)); -- HR quyết định

    if kq = 'NEW' then update public.candidates set status = 'awaiting_hr' where candidate_id = c;
    elsif kq = 'R1' then
      insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, 'awaiting_hr', 'rejected', 'hr', t2); update public.candidates set status = 'rejected' where candidate_id = c;
    elsif kq = 'HOLD' then
      insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, 'awaiting_hr', 'on_hold', 'hr', t2); update public.candidates set status = 'on_hold', hr_note = 'Hồ sơ khá, chờ so với các ứng viên phỏng vấn đợt cuối tháng 12.' where candidate_id = c;
    else
      if kq = 'INV' then t2 := now() - make_interval(mins => 50 + j * 65); end if;
      insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, 'awaiting_hr', 'awaiting_candidate', 'hr', t2);
      if kq = 'INV' then
        update public.candidates set status = 'awaiting_candidate' where candidate_id = c;
        insert into public.interview_invitations (candidate_id, status, slots, expires_at, created_at)
        select c, 'sent', jsonb_agg(jsonb_build_object('start', to_char(d at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS".000Z"'), 'end', to_char((d + interval '45 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS".000Z"')) order by d), t2 + interval '24 hours', t2
          from (select (x + h) at time zone tz as d from generate_series(nay + 2, nay + 9, interval '1 day') x, unnest(array[time '09:00', time '14:00']) h where extract(isodow from x) < 6 order by 1 limit 6) z;
      else
        t3 := t2 + make_interval(hours => 2 + (i * 3) % 18, mins => (i * 23) % 60); -- ứng viên trả lời
        if kq = 'W' then
          insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, 'awaiting_candidate', 'withdrawn', 'candidate', t3); update public.candidates set status = 'withdrawn' where candidate_id = c;
        else
          insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, 'awaiting_candidate', 'interview_scheduled', 'candidate', t3);
          insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id, logged_at) values ('WF1', c, 'interview_booked', 'success', 'Đã tạo lịch phỏng vấn và link Google Meet cho ' || ten || '.', 'mo-phong', t3 + interval '14 seconds');
          n_pv := n_pv + 1;
          ngay := case when kq = 'SCHED' then nay + 3 + (w - 14) when kq = 'IVD' then nay - 1 - (15 - w) else (t3 at time zone tz)::date + 2 + i % 3 end;
          while extract(isodow from ngay) > 5 loop ngay := ngay + 1; end loop;
          pv := (ngay + (array[time '09:00', time '14:00', time '10:00', time '15:00'])[n_pv % 4 + 1]) at time zone tz;
          while exists (select 1 from public.interviews where starts_at = pv) loop pv := pv + interval '1 hour'; end loop;
          insert into public.interviews (candidate_id, starts_at, ends_at, status, result, created_at) values (c, pv, pv + interval '45 minutes', case when kq = 'SCHED' then 'scheduled' else 'completed' end, case kq when 'H' then 'pass' when 'R2' then 'fail' end, t3);
          if kq = 'SCHED' then update public.candidates set status = 'interview_scheduled' where candidate_id = c;
          else
            insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, 'interview_scheduled', 'interviewed', 'hr', pv + interval '55 minutes');
            update public.candidates set status = 'interviewed' where candidate_id = c;
            if kq <> 'IVD' then
              t2 := least(mo_phong.gio_lam(pv + make_interval(hours => 20 + i % 9)), now() - interval '4 hours');
              insert into public.candidate_events (candidate_id, from_status, to_status, actor, occurred_at) values (c, 'interviewed', case kq when 'H' then 'hired' else 'rejected' end, 'hr', t2);
              update public.candidates set status = case kq when 'H' then 'hired' else 'rejected' end, hr_note = case kq when 'H' then 'Phỏng vấn tốt, mức lương trong khung.' else 'Phỏng vấn chưa đạt phần kỹ năng chính.' end where candidate_id = c;
            end if;
            if kq = 'H' then -- vào làm thứ Hai kế tiếp
              ngay := (t2 at time zone tz)::date; ngay := ngay + (8 - extract(isodow from ngay)::int);
              insert into public.employees (legacy_id, candidate_id, job_id, full_name, email, start_date, manager, buddy, is_sample, created_at)
              values ('MP-' || i, c, jb.job_id, ten, mo_phong.slug(ten) || '@abctech.example', ngay, jb.hiring_manager, (select full_name from public.employees where job_id = jb.job_id and legacy_id like 'MP-C%' order by start_date limit 1), true, t2) returning employee_id into e;
              insert into public.onboarding_tasks (legacy_id, employee_id, template_id, task_name, category, owner_role, due_date, course_id, created_at)
              select 'MP-' || e || '-' || template_id, e, template_id, task_name, category, owner_role, ngay + due_offset_days, course_id, t2 from public.onboarding_templates where job_id = jb.job_id and status = 'active' order by due_offset_days, template_id;
              insert into public.trainings (legacy_id, employee_id, course_id, source, assigned_on, due_on, cost_vnd, created_at)
              select 'MP-' || e || '-' || x.course_id, e, x.course_id, x.src, ngay, x.han, y.cost_vnd, t2 from (
                select course_id, 'template' as src, min(due_date) as han from public.onboarding_tasks where employee_id = e and course_id is not null group by course_id
                union all select 'CRS-001', 'ai_suggested', ngay + 14 union all select (array['CRS-010','CRS-011','CRS-012'])[i % 3 + 1], 'ai_suggested', ngay + 14) x join public.courses y using (course_id);
              insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id, logged_at)
              values ('WF2', e, 'onboarding_created', 'success', 'Tạo ' || e || ' (' || ten || ') từ ' || c || ': ' || (select count(*) from public.onboarding_tasks where employee_id = e) || ' đầu việc, ' || (select count(*) from public.trainings where employee_id = e) || ' khoá đào tạo.', 'mo-phong', t2 + interval '20 seconds');
            end if;
          end if;
        end if;
      end if;
    end if;
  end loop; end loop;

  -- ================= 5. Tiến độ onboarding và đào tạo =================
  update public.onboarding_tasks t set status = 'done', completed_on = greatest(v.start_date - 3, least(t.due_date + floor(random() * 4)::int - 1, nay)),
         employee_note = case when t.owner_role = 'employee' then coalesce(t.employee_note, (array['Đã đọc xong và ghi lại các điểm cần hỏi thêm.','Hoàn thành đúng hạn, kết quả đã gửi trong nhóm.','Đã học hết các phần, điểm bài cuối 88/100.','Đã trình bày lại cho team trong buổi họp thứ Sáu.','Đã làm xong, có nhờ buddy kiểm tra lại một lượt.'])[1 + floor(random() * 5)::int]) else t.employee_note end
    from public.employees v where v.employee_id = t.employee_id and t.status <> 'done' and t.due_date <= nay and v.start_date < nay - 3;
  update public.onboarding_tasks set hr_review = 'approved', submitted_at = (completed_on - 1 + time '16:20') at time zone tz, reviewed_at = (completed_on + time '09:40') at time zone tz where status = 'done' and owner_role = 'employee' and hr_review is distinct from 'approved';
  update public.employees set employment_status = 'resigned' where employee_id = (select employee_id from public.employees where legacy_id like 'MP-%' and start_date between '2026-10-12' and '2026-11-02' order by start_date, employee_id limit 1 offset 1);
  -- Vài người còn việc trễ, vướng hoặc chờ HR duyệt, như một tuần làm việc bình thường
  for k in select t.task_id, row_number() over (order by v.start_date desc, t.due_date desc) as n from public.onboarding_tasks t join public.employees v using (employee_id)
            where v.legacy_id like 'MP-%' and v.employment_status = 'probation' and v.start_date > nay - 80 and t.status = 'done' and t.due_date between nay - 14 and nay - 2 and t.owner_role in ('manager', 'buddy', 'employee') order by v.start_date desc, t.due_date desc limit 5 loop
    update public.onboarding_tasks set status = case when k.n = 2 then 'blocked' when k.n % 2 = 0 then 'in_progress' else 'not_started' end, completed_on = null, hr_review = null, submitted_at = null, reviewed_at = null, employee_note = case when k.n = 2 then 'Đang chờ cấp quyền truy cập máy chủ thử nghiệm.' end where task_id = k.task_id;
  end loop;
  for k in select x.*, row_number() over (order by han desc) as n from (select distinct on (t.employee_id) t.task_id, t.due_date as han, t.task_name from public.onboarding_tasks t join public.employees v using (employee_id)
             where v.legacy_id like 'MP-%' and v.employment_status = 'probation' and v.start_date > nay - 88 and t.owner_role = 'employee' and t.due_date between nay - 9 and nay + 12 and t.status in ('done', 'not_started')
               and not exists (select 1 from public.onboarding_tasks o where o.employee_id = t.employee_id and o.status in ('blocked', 'in_progress')) order by t.employee_id, t.due_date) x order by han desc limit 6 loop
    update public.onboarding_tasks set status = 'submitted', completed_on = null, hr_review = null, reviewed_at = null, submitted_at = least(mo_phong.gio_lam(now() - make_interval(hours => 6 + k.n::int * 9)), now() - interval '1 hour'),
      employee_note = case when k.task_name like '%Khảo sát%' then 'Đã điền khảo sát, mong có thêm buổi giới thiệu các phòng ban.' when k.task_name like '%khóa nâng cao%' then 'Học xong khoá nâng cao, điểm bài cuối 91/100.' when k.task_name like '%Trình bày%' then 'Đã trình bày 20 phút cho team, slide lưu trong thư mục chung.'
        when k.task_name like '%Hoàn thành khóa%' then 'Xong khoá, làm đủ bài thực hành, điểm 86/100.' else 'Đã đọc xong tài liệu, ghi lại 5 điểm cần nhớ.' end where task_id = k.task_id;
  end loop;
  update public.employees v set tools_access = 'confirmed' where not exists (select 1 from public.onboarding_tasks t where t.employee_id = v.employee_id and t.category = 'access' and t.status <> 'done') and v.start_date < nay;
  update public.trainings r set status = 'completed', completed_on = coalesce(x.xong, least(r.due_on - (random() * 3)::int, nay)), pre_score = 52 + (random() * 20)::int, post_score = 80 + (random() * 17)::int
    from (select r2.training_id, max(t.completed_on) as xong, count(t.*) as n, count(t.*) filter (where t.status <> 'done') as con from public.trainings r2 join public.employees v using (employee_id) left join public.onboarding_tasks t on t.employee_id = r2.employee_id and t.course_id = r2.course_id where v.start_date < nay - 3 group by 1) x
   where x.training_id = r.training_id and r.status <> 'completed' and ((x.n > 0 and x.con = 0) or (x.n = 0 and r.due_on <= nay));
  update public.trainings r set status = 'in_progress' from public.employees v where v.employee_id = r.employee_id and r.status = 'not_started' and r.due_on < nay + 25 and v.start_date < nay - 3;
  update public.trainings r set certificate_expires_on = r.completed_on + y.validity_days from public.courses y where y.course_id = r.course_id and r.status = 'completed' and y.validity_days is not null and r.certificate_expires_on is null;
  -- Hết thử việc: chuyển chính thức, chừa một người vừa xong việc cuối để luồng 9:00 sáng mai tự chuyển
  select employee_id into f from public.employees where legacy_id like 'MP-%' and employment_status = 'probation' and start_date + 90 <= nay order by start_date desc, employee_id desc limit 1;
  update public.onboarding_tasks set completed_on = nay where task_id = (select task_id from public.onboarding_tasks where employee_id = f order by due_date desc, task_id desc limit 1);
  for k in select employee_id, full_name, start_date from public.employees where employment_status = 'probation' and start_date + 90 <= nay and employee_id is distinct from f loop
    update public.employees set employment_status = 'official' where employee_id = k.employee_id;
    insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id, logged_at) values ('WF2', k.employee_id, 'probation_passed', 'success', k.full_name || ' đủ điều kiện, đã chuyển chính thức.', 'mo-phong', (k.start_date + 90 + time '09:00:06') at time zone tz);
  end loop;

  -- ================= 6. KPI hằng tuần =================
  update public.kpi_records set metric = case metric when 'helpdesk_tickets_resolved' then 'Ticket đã xử lý' when 'accepted_dev_tasks' then 'Task hoàn thành' when 'maintenance_checks_done' then 'Lượt kiểm tra hệ thống' else metric end,
         unit = case metric when 'accepted_dev_tasks' then 'task' when 'maintenance_checks_done' then 'lượt' else unit end where metric in ('helpdesk_tickets_resolved', 'accepted_dev_tasks', 'maintenance_checks_done');
  update public.kpi_records set metric = 'Task hoàn thành', target = 10, actual = 7, unit = 'task' where metric = 'ddax xu ly';
  update public.kpi_records set target = 20, actual = 19, unit = 'lượt' where metric = 'Lượt kiểm tra hệ thống' and target = 5;
  for g in select v.employee_id, v.job_id, v.start_date, v.legacy_id like 'MP-C%' as cu, .70 + random() * .16 as nen, case when v.employment_status = 'resigned' then v.start_date + 40 else nay end as toi from public.employees v where v.start_date < nay - 6 order by v.employee_id loop
    for w in 0..16 loop
      ngay := goc + w * 7; tuoi := (ngay - g.start_date) / 7; continue when ngay < g.start_date or ngay > g.toi;
      for k in select * from (values ('JOB-001','Ticket đã xử lý',50,'ticket',1),('JOB-001','Ticket đúng hạn SLA',95,'%',0),('JOB-002','Task hoàn thành',10,'task',1),('JOB-002','Pull request được duyệt',6,'PR',1),('JOB-003','Lượt kiểm tra hệ thống',20,'lượt',1),('JOB-003','Sự cố khôi phục đúng hạn',95,'%',0),
          ('JOB-004','Mốc dự án đúng hạn',8,'mốc',1),('JOB-005','API hoàn thành',7,'API',1),('JOB-005','Task hoàn thành',10,'task',1),('JOB-006','Ca kiểm thử đã chạy',80,'ca',1),('JOB-006','Lỗi được đóng',15,'lỗi',1)) x(job, ten, muc, dv, loai) where x.job = g.job_id loop
        bac := case when g.cu then .97 + random() * .12 when k.loai = 0 then .90 + least(tuoi, 8) * .012 + random() * .05 else g.nen + .26 * (1 - exp(-tuoi / 5.0)) + (random() - .5) * .14 end;
        if w = 11 and k.loai = 1 then bac := bac - .08; end if; -- tuần bận phát hành
        insert into public.kpi_records (employee_id, period, metric, target, actual, unit, source, recorded_on)
        values (g.employee_id, to_char(ngay, 'IYYY"-W"IW'), k.ten, k.muc, case when k.loai = 0 then least(100, round((k.muc * bac)::numeric)) else round((k.muc * bac)::numeric) end, k.dv, 'mo_phong', least(ngay + 4, nay)) on conflict do nothing;
      end loop;
    end loop;
  end loop;

  -- ================= 7. Phản hồi hằng tuần và việc hỗ trợ =================
  update public.feedback v set message = x.m, period = x.p, submitted_on = x.d::date, status = x.st, satisfaction = x.s from (values
    ('FB-0006','Lịch bảo trì và ca trực trùng nhau; mong được thống nhất ưu tiên.','2026-W40','2026-10-02','reviewed',3), ('FB-0007','Tuần này nhiều yêu cầu gấp cùng lúc, em chưa kịp làm phần kiểm tra định kỳ.','2026-W41','2026-10-09','reviewed',3),
    ('FB-0008','Phòng máy hơi chật, đặt thêm tủ rack thì khó đi lại khi bảo trì.','2026-W42','2026-10-16','reviewed',3), ('FB-0009','Máy in tầng 2 hay kẹt giấy, in tài liệu cho người dùng mất thời gian.','2026-W41','2026-10-09','declined',3),
    ('FB-0010','Chỗ ngồi gần cửa kính bị nắng chiều, em xin đổi vị trí.','2026-W41','2026-10-09','reviewed',4), ('FB-0011','Em muốn trao đổi về mức lương sau khi hết thử việc.','2026-W43','2026-10-23','reviewed',4),
    ('FB-0012','Dự án chuyển hệ thống giám sát đang thiếu người, em phải trực thêm.','2026-W45','2026-11-06','reviewed',3), ('FB-0013','Em đang nhận cả việc hỗ trợ người dùng, chưa đúng mô tả công việc.','2026-W44','2026-10-30','reviewed',3),
    ('FB-0014','Khối lượng việc cuối tháng cao, em mong có người trực thay cuối tuần.','2026-W46','2026-11-13','reviewed',3), ('FB-0015','Máy tính làm việc hay bị chậm, em cần thêm tài liệu hướng dẫn nội bộ.','2026-W52','2026-12-25','declined',3)) x(id, m, p, d, st, s) where v.feedback_id = x.id;
  update public.feedback set status = 'reviewed' where feedback_id in ('FB-0002', 'FB-0005');
  update public.support_actions set title = btrim(title, '[]'), status = 'done', completed_at = (due_on + 1 + time '15:30') at time zone tz where status in ('in_progress', 'pending_approval') and due_on < date '2026-11-30';
  update public.support_actions set status = 'cancelled', completed_at = null, note = concat_ws(E'\n', note, 'Trùng với ACT-0004.') where action_id in ('ACT-0005', 'ACT-0006');

  create temp table _duong (n serial, topic text, msg text, tom text) on commit drop;
  insert into _duong (topic, msg, tom) values
    ('training','Khoá học tuần này sát với việc đang làm, em áp dụng được ngay.','Nhân viên áp dụng được khoá học vào công việc.'), ('environment','Team hỗ trợ nhau tốt, buổi họp sáng ngắn gọn và rõ việc.','Nhân viên hài lòng với cách team phối hợp.'),
    ('tools','Máy mới chạy ổn, cài đặt môi trường nhanh hơn hẳn.','Thiết bị mới giúp làm việc nhanh hơn.'), ('workload','Khối lượng việc vừa sức, em chủ động sắp xếp được trong tuần.','Khối lượng việc phù hợp.'),
    ('training','Buddy giải thích kỹ, em tự xử lý được phần việc đầu tiên.','Buddy hỗ trợ tốt, nhân viên bắt đầu tự làm.'), ('schedule','Lịch trực được báo trước cả tuần nên em sắp xếp việc nhà dễ hơn.','Lịch trực rõ ràng, thuận tiện.'),
    ('other','Buổi trao đổi 1-1 với quản lý giúp em rõ mục tiêu của tháng.','Trao đổi 1-1 giúp nhân viên rõ mục tiêu.'), ('tools','Mẫu checklist trên cổng giúp em không bỏ sót bước nào.','Checklist giúp làm việc đủ bước.'),
    ('environment','Không khí làm việc thoải mái, mọi người trả lời câu hỏi rất nhanh.','Môi trường làm việc thân thiện.'), ('training','Tài liệu quy trình đã cập nhật, đọc dễ hiểu hơn trước.','Tài liệu quy trình được cải thiện.'),
    ('workload','Sprint này chia việc đều, không ai phải làm thêm giờ.','Phân việc trong sprint hợp lý.'), ('other','Em vui vì được nhận một phần việc quan trọng của dự án.','Nhân viên có động lực khi được giao việc quan trọng.'),
    ('training','Buổi chia sẻ thứ Sáu về bảo mật rất hữu ích, mong có thêm.','Buổi chia sẻ nội bộ được đánh giá cao.'), ('schedule','Được làm từ xa một ngày trong tuần, em tập trung hơn.','Lịch làm việc linh hoạt giúp tập trung.'),
    ('tools','Hệ thống giám sát mới cảnh báo đúng lúc, đỡ phải kiểm tra tay.','Công cụ giám sát mới hiệu quả.'), ('environment','Góc nghỉ mới ở tầng 2 rất tiện, giờ trưa đỡ mệt.','Không gian nghỉ được cải thiện.'),
    ('workload','Đã quen nhịp công việc, em hoàn thành sớm hơn kế hoạch một ngày.','Nhân viên bắt nhịp tốt, xong việc sớm.'), ('other','Khách hàng khen phần em làm, cả nhóm rất phấn khởi.','Nhân viên nhận được phản hồi tốt từ khách hàng.'),
    ('training','Em vừa xong khoá nâng cao, muốn thử một việc khó hơn.','Nhân viên sẵn sàng nhận việc khó hơn.');
  create temp table _am (n serial, topic text, msg text, tom text, viec text, ai text) on commit drop;
  insert into _am (topic, msg, tom, viec, ai) values
    ('tools','Laptop hay treo khi mở nhiều cửa sổ, em phải khởi động lại vài lần mỗi ngày.','Laptop treo nhiều lần mỗi ngày, ảnh hưởng tiến độ.','Kiểm tra laptop, nâng RAM hoặc đổi máy trong tuần.','it'),
    ('training','Tài liệu cài môi trường đã cũ, em mất gần một ngày mới chạy được dự án.','Tài liệu cài môi trường lỗi thời.','Cập nhật tài liệu cài môi trường và giao buddy rà lại.','buddy'),
    ('workload','Tuần này nhận ba việc gấp cùng lúc, em phải làm thêm hai buổi tối.','Nhiều việc gấp trùng nhau, phải làm thêm giờ.','Quản lý rà lại ưu tiên và chuyển bớt một việc.','manager'),
    ('schedule','Lịch trực đổi sát ngày nên em không kịp sắp xếp.','Lịch trực thay đổi quá sát ngày.','Chốt lịch trực trước ít nhất 5 ngày.','manager'),
    ('tools','VPN hay rớt khi làm từ xa, em phải kết nối lại liên tục.','VPN không ổn định khi làm từ xa.','Kiểm tra cấu hình VPN và cấp đường dự phòng.','it'),
    ('environment','Khu làm việc gần phòng họp khá ồn, khó tập trung buổi chiều.','Chỗ ngồi ồn, khó tập trung.','Đổi chỗ ngồi hoặc bổ sung vách ngăn.','hr'),
    ('training','Em chưa rõ cách viết kiểm thử, cần một buổi hướng dẫn thực hành.','Cần hướng dẫn thực hành về kiểm thử.','Xếp một buổi thực hành 90 phút với buddy.','buddy'),
    ('workload','Yêu cầu của khách thay đổi liên tục, em phải làm lại phần đã xong.','Yêu cầu thay đổi nhiều gây làm lại.','Quản lý chốt phạm vi với khách trước khi giao việc.','manager'),
    ('tools','Em chưa có quyền vào hệ thống giám sát nên phải nhờ người khác xem giúp.','Thiếu quyền vào hệ thống giám sát.','Cấp quyền xem hệ thống giám sát trong ngày.','it'),
    ('other','Em chưa rõ tiêu chí đánh giá cuối kỳ thử việc, mong được trao đổi thêm.','Chưa rõ tiêu chí đánh giá thử việc.','HR gửi tiêu chí và hẹn trao đổi 30 phút.','hr'),
    ('schedule','Hai cuộc họp đều đặt vào giờ trưa, em không kịp nghỉ.','Họp trùng giờ nghỉ trưa.','Dời lịch họp ra khỏi khung 11:30–13:30.','manager'),
    ('environment','Điều hoà khu bàn cuối quá lạnh, vài bạn bị cảm.','Nhiệt độ khu làm việc chưa phù hợp.','Chỉnh hướng gió điều hoà và đặt mức 26 độ.','hr'),
    ('training','Quy trình phát hành có nhiều bước em chưa nắm, sợ làm sai.','Chưa nắm quy trình phát hành.','Soạn checklist phát hành và đi cùng một lần thật.','buddy'),
    ('workload','Số ticket tăng sau đợt phát hành, em không kịp xử lý trong ngày.','Lượng ticket vượt khả năng xử lý.','Bổ sung một người trực ticket trong hai tuần.','manager'),
    ('tools','Tài khoản Jira của em thiếu quyền tạo việc, phải nhờ trưởng nhóm.','Thiếu quyền trên Jira.','Bổ sung quyền tạo việc trên Jira.','it'),
    ('other','Em muốn biết lộ trình phát triển sau khi lên chính thức.','Muốn biết lộ trình phát triển.','Hẹn trao đổi lộ trình với quản lý trong tháng.','manager');

  for w in 1..16 loop
    ngay := goc + w * 7 + 4; if ngay > nay then ngay := nay; end if; p := to_char(ngay, 'IYYY"-W"IW'); j := 0;
    insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id, logged_at)
    select 'WF3', null, 'feedback_invited', 'success', 'Đã mời ' || count(*) || ' nhân viên gửi phản hồi tuần ' || p || '.', 'mo-phong', (ngay + time '15:00:05') at time zone tz from public.employees where start_date < ngay and employment_status <> 'resigned' having w < 16;
    for g in select v.employee_id, v.full_name, (ngay - v.start_date) / 7 as t from public.employees v where v.start_date < ngay - 2 and v.employment_status <> 'resigned' and not exists (select 1 from public.feedback x where x.employee_id = v.employee_id and x.period = p) order by md5(v.employee_id || p) loop
      continue when random() > .36; r := random();
      s := case when r < greatest(.10, .42 - w * .02 + case when w = 11 then .22 else 0 end) then case when random() < .25 then 2 else 3 end when random() < .30 + w * .018 then 5 else 4 end;
      if s >= 4 then
        so_duong := so_duong + 1; select d.* into am from _duong d where not exists (select 1 from public.feedback x where x.employee_id = g.employee_id and x.message = d.msg) order by (d.n + so_duong * 12) % 19 limit 1;
        insert into public.feedback (legacy_id, employee_id, period, submitted_on, satisfaction, message, support_requested, topic, ai_summary, status, created_at)
        values ('MP-' || p || '-' || g.employee_id, g.employee_id, p, ngay, s, am.msg, false, am.topic, am.tom, 'reviewed', (ngay + time '15:30' + make_interval(mins => so_duong * 7 % 120)) at time zone tz);
      else
        so_am := so_am + 1; j := j + 1; select d.* into am from _am d where not exists (select 1 from public.feedback x where x.employee_id = g.employee_id and x.message = d.msg) order by (d.n + so_am * 11) % 16 limit 1;
        insert into public.feedback (legacy_id, employee_id, period, submitted_on, satisfaction, message, support_requested, topic, ai_summary, suggested_action, status, created_at)
        values ('MP-' || p || '-' || g.employee_id, g.employee_id, p, ngay, s, am.msg, s = 2 or so_am % 3 = 0, am.topic, am.tom, am.viec, case when w = 16 then 'pending_hr' when so_am % 6 = 0 then 'declined' when w >= 14 then 'action_open' else 'reviewed' end, (ngay + time '15:40' + make_interval(mins => so_am * 11 % 120)) at time zone tz) returning feedback_id into f;
        if w < 16 and so_am % 6 <> 0 then
          han := ngay + 5;
          insert into public.support_actions (legacy_id, employee_id, feedback_id, title, owner_role, due_on, status, completed_at, note, created_at)
          values ('MP-' || f, g.employee_id, f, am.viec, am.ai, case when w >= 14 and so_am % 3 > 0 then nay + 1 + so_am % 5 else han end, case when w >= 14 then 'in_progress' else 'done' end, case when w < 14 then (han - so_am % 3 + time '16:10') at time zone tz end, 'Tạo sau khi HR duyệt đề xuất.', (ngay + 1 + time '10:00') at time zone tz);
        end if;
      end if;
    end loop;
  end loop;

  -- Luôn có vài phản hồi tuần này chờ HR duyệt
  p := to_char(nay, 'IYYY"-W"IW');
  for k in select v.employee_id, d.* from (select employee_id, row_number() over (order by start_date desc, employee_id) as stt from public.employees v where legacy_id like 'MP-%' and employment_status = 'probation' and start_date < nay - 15
             and not exists (select 1 from public.feedback x where x.employee_id = v.employee_id and x.period = p)) v join _am d on d.n = (array[5, 14, 7])[v.stt] where v.stt <= 3 loop
    insert into public.feedback (legacy_id, employee_id, period, submitted_on, satisfaction, message, support_requested, topic, ai_summary, suggested_action, status, created_at)
    values ('MP-' || p || '-' || k.employee_id, k.employee_id, p, nay, 3, k.msg, true, k.topic, k.tom, k.viec, 'pending_hr', now() - interval '1 hour');
  end loop;

  -- ================= 8. Nhật ký chạy hằng ngày =================
  insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id, logged_at)
  select 'WF2', null, 'reminder_sent', 'success', 'Đã nhắc ' || 3 + (extract(doy from d)::int * 7) % 9 || ' đầu việc sắp tới hạn.', 'mo-phong', (d::date + time '08:30:08') at time zone tz from generate_series(date '2026-09-14', nay - 1, interval '1 day') d where extract(isodow from d) < 6;
  insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id, logged_at) values
    ('WF1', null, 'workflow_error', 'warning', 'Gmail tạm từ chối gửi thư, đã gửi lại thành công ở lần thử thứ hai.', 'mo-phong', '2026-10-20 10:12+07'), ('WF1', null, 'ai_unavailable', 'warning', 'AI quá tải lúc cao điểm, đã chấm lại sau 1 phút.', 'mo-phong', '2026-11-18 14:31+07');

  return jsonb_build_object('ung_vien', (select count(*) from public.candidates), 'theo_trang_thai', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.candidates group by 1) z),
    'nhan_vien', (select jsonb_object_agg(employment_status, n) from (select employment_status, count(*) n from public.employees group by 1) z), 'dau_viec', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.onboarding_tasks group by 1) z),
    'viec_tre', (select count(*) from public.onboarding_tasks t join public.employees v using (employee_id) where v.employment_status <> 'resigned' and t.status in ('not_started', 'in_progress') and t.due_date < nay),
    'khoa_hoc', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.trainings group by 1) z), 'kpi', (select count(*) from public.kpi_records), 'phan_hoi', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.feedback group by 1) z),
    'ho_tro', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.support_actions group by 1) z), 'phong_van', (select jsonb_object_agg(status || '/' || coalesce(result, '-'), n) from (select status, result, count(*) n from public.interviews group by 1, 2) z), 'nhat_ky', (select count(*) from public.automation_logs),
    'cho_tu_chuyen', (select full_name from public.employees where employment_status = 'probation' and start_date + 90 <= nay limit 1),
    'hai_long', (select jsonb_object_agg(period, d) from (select period, round(avg(satisfaction), 1) d from public.feedback group by 1) z));
end $fn$;
