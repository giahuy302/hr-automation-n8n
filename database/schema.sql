-- ============================================================================
-- ABC TECH · HR AUTOMATION — SCHEMA (PostgreSQL 17 + pgvector, tự host)
-- Chạy một lần trên database trống bằng tài khoản postgres, sau đó chạy seed.sql (dữ liệu mẫu).
--
-- Nguyên tắc:
--   * Danh mục có mã 3 chữ số (JOB-001, CRS-001, TPL-001); các bảng còn lại có mã TIỀN TỐ-NNNN do DB sinh
--     (CAN-0001, EMP-0001, OB-0001, TRN-0001, FB-0001, ACT-0001). legacy_id giữ mã cũ khi chuyển từ Google Sheets.
--   * Trạng thái là bộ giá trị cố định (CHECK hoặc bảng tra cứu); DB từ chối giá trị lạ.
--   * Thời điểm lưu timestamptz (UTC); ngày nghiệp vụ lưu date.
--   * Không lưu số liệu suy ra được (tỷ lệ, ROI, trạng thái quá hạn, báo cáo tuần): tính bằng VIEW.
--   * Dữ liệu mẫu được đánh dấu is_sample = true trên ứng viên / nhân viên.
--   * Bảo mật: chỉ backend nối vào database, bằng tài khoản hr_api không có quyền đổi cấu trúc hay xoá bảng.
--     Web và n8n chỉ gọi backend. Thao tác của HR chạy qua các hàm hr_*, hàm tự kiểm tra tài khoản HR.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Hàm dùng chung
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto;  -- băm mật khẩu HR (bcrypt)
create extension if not exists vector;    -- tìm theo nghĩa trong sổ tay

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Danh mục: vị trí tuyển dụng, kỹ năng, khoá học, checklist mẫu
-- ---------------------------------------------------------------------------
create sequence public.jobs_code_seq;
create table public.jobs (
  job_id          text primary key default 'JOB-' || lpad(nextval('public.jobs_code_seq')::text, 3, '0'),
  title           text not null,
  department      text not null,
  headcount       smallint not null default 1 check (headcount > 0),
  description     text,
  hiring_manager  text,
  status          text not null default 'open' check (status in ('open', 'paused', 'closed')),
  posted_on       date not null default current_date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.jobs is 'Vị trí tuyển dụng. status = open thì hiện trên form ứng tuyển.';

-- Kỹ năng yêu cầu của từng vị trí = rubric AI dùng để chấm CV (trước đây là chuỗi "a; b; c" trong Jobs.Required Skills)
create table public.job_skills (
  job_id    text not null references public.jobs (job_id) on delete cascade,
  position  smallint not null check (position > 0),
  skill     text not null,
  weight    numeric(5, 2) not null default 1 check (weight > 0),
  primary key (job_id, position),
  unique (job_id, skill)
);
comment on column public.job_skills.weight is 'Trọng số tương đối; điểm tối đa của kỹ năng = 100 * weight / tổng weight của vị trí.';

create sequence public.courses_code_seq;
create table public.courses (
  course_id        text primary key default 'CRS-' || lpad(nextval('public.courses_code_seq')::text, 3, '0'),
  name             text not null,
  skill            text,
  job_id           text references public.jobs (job_id) on delete set null,
  level            text not null default 'basic' check (level in ('basic', 'intermediate', 'advanced')),
  duration_hours   numeric(5, 1) check (duration_hours > 0),
  cost_vnd         numeric(12, 0) not null default 0 check (cost_vnd >= 0),
  material_url     text,
  validity_days    integer check (validity_days > 0),
  prerequisite_id  text references public.courses (course_id) on delete set null,
  status           text not null default 'active' check (status in ('active', 'inactive')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on column public.courses.job_id is 'NULL = khoá chung cho mọi vị trí.';
comment on column public.courses.validity_days is 'NULL = chứng chỉ không hết hạn.';

create sequence public.onboarding_templates_code_seq;
create table public.onboarding_templates (
  template_id      text primary key default 'TPL-' || lpad(nextval('public.onboarding_templates_code_seq')::text, 3, '0'),
  job_id           text not null references public.jobs (job_id) on delete cascade,
  task_name        text not null,
  category         text not null check (category in ('paperwork', 'access', 'social', 'training', 'practice', 'review')),
  owner_role       text not null check (owner_role in ('hr', 'it', 'employee', 'buddy', 'manager')),
  due_offset_days  integer not null default 0,
  course_id        text references public.courses (course_id) on delete set null,
  required         boolean not null default true,
  status           text not null default 'active' check (status in ('active', 'retired')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on column public.onboarding_templates.due_offset_days is 'Số ngày so với ngày bắt đầu làm; âm = việc chuẩn bị trước ngày đầu.';

-- ---------------------------------------------------------------------------
-- 2. Tuyển dụng: ứng viên, kết quả AI, lịch phỏng vấn, lịch sử trạng thái
-- ---------------------------------------------------------------------------
create table public.candidate_statuses (
  code           text primary key,
  label_vi       text not null,
  kanban_column  text not null check (kanban_column in ('new', 'review', 'invited', 'interviewed', 'hired', 'rejected')),
  is_terminal    boolean not null default false,
  sort_order     smallint not null unique
);
insert into public.candidate_statuses (code, label_vi, kanban_column, is_terminal, sort_order) values
  ('received',            'AI đang đọc CV',          'new',         false, 10),
  ('awaiting_hr',         'Chờ HR duyệt',            'review',      false, 20),
  ('hr_overdue',          'Quá hạn duyệt',           'review',      false, 21),
  ('on_hold',             'Tạm giữ',                 'review',      false, 22),
  ('awaiting_candidate',  'Chờ ứng viên chọn giờ',   'invited',     false, 30),
  ('needs_scheduling',    'Cần HR xếp lịch',         'invited',     false, 31),
  ('interview_scheduled', 'Đã hẹn phỏng vấn',        'invited',     false, 32),
  ('interviewed',         'Chờ kết quả phỏng vấn',   'interviewed', false, 40),
  ('hired',               'Nhận việc',               'hired',       true,  50),
  ('rejected',            'Không phù hợp',           'rejected',    true,  60),
  ('withdrawn',           'Ứng viên rút hồ sơ',      'rejected',    true,  61);
comment on table public.candidate_statuses is 'Bộ trạng thái thống nhất cho workflow, DB và giao diện. needs_scheduling gộp các ca: ứng viên xin đổi giờ, quá hạn chọn giờ, hết khung trống, trùng lịch.';

create sequence public.candidates_code_seq;
create table public.candidates (
  candidate_id      text primary key default 'CAN-' || lpad(nextval('public.candidates_code_seq')::text, 4, '0'),
  legacy_id         text unique,
  job_id            text not null references public.jobs (job_id),
  full_name         text not null check (length(btrim(full_name)) >= 2),
  email             text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone             text,
  status            text not null default 'received' references public.candidate_statuses (code),
  source            text not null default 'application_form' check (source in ('application_form', 'manual')),
  cv_url            text,
  cv_path           text,
  cv_mime           text,
  cover_letter      text,
  hr_note           text,
  consent_at        timestamptz,
  applied_at        timestamptz not null default now(),
  n8n_execution_id  text,
  is_sample         boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
-- Chống nộp trùng: một email chỉ có một hồ sơ đang xử lý cho mỗi vị trí
create unique index candidates_one_active_application on public.candidates (lower(email), job_id)
  where status not in ('rejected', 'withdrawn');
create index candidates_status_idx on public.candidates (status);
create index candidates_job_idx on public.candidates (job_id);
comment on column public.candidates.n8n_execution_id is 'Execution của WF1 đang xử lý hồ sơ; WF1 dùng để kiểm tra trước khi đặt lịch.';

create table public.cv_analyses (
  analysis_id          bigint generated always as identity primary key,
  candidate_id         text not null references public.candidates (candidate_id) on delete cascade,
  cv_text              text,
  summary              text,
  score                smallint check (score between 0 and 100),
  criteria             jsonb,
  skills_to_verify     text[] not null default '{}',
  interview_questions  text[] not null default '{}',
  cv_email             text,
  declared_role        text,
  model                text,
  rubric_version       text,
  analyzed_at          timestamptz not null default now()
);
create index cv_analyses_candidate_idx on public.cv_analyses (candidate_id, analyzed_at desc);
comment on table public.cv_analyses is 'Mỗi lần AI đọc CV là một dòng; hồ sơ có thể được chấm lại. Bản mới nhất xem ở v_candidates.';
comment on column public.cv_analyses.criteria is 'Kết quả từng kỹ năng: [{skill, level 0-2, points, max_points, evidence, question}].';

create table public.interviews (
  interview_id       bigint generated always as identity primary key,
  candidate_id       text not null references public.candidates (candidate_id) on delete cascade,
  starts_at          timestamptz not null,
  ends_at            timestamptz,
  meet_url           text,
  calendar_event_id  text unique,
  status             text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled', 'no_show')),
  result             text check (result in ('pass', 'fail')),
  note               text,
  created_at         timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create index interviews_starts_idx on public.interviews (starts_at);
create index interviews_candidate_idx on public.interviews (candidate_id);

create table public.candidate_events (
  event_id      bigint generated always as identity primary key,
  candidate_id  text not null references public.candidates (candidate_id) on delete cascade,
  from_status   text references public.candidate_statuses (code),
  to_status     text not null references public.candidate_statuses (code),
  actor         text not null default 'system' check (actor in ('system', 'hr', 'candidate', 'migration')),
  note          text,
  occurred_at   timestamptz not null default now()
);
create index candidate_events_candidate_idx on public.candidate_events (candidate_id, occurred_at);
comment on table public.candidate_events is 'Lịch sử đổi trạng thái, trigger tự ghi. Workflow có thể đặt người thực hiện: set local app.actor = ''hr''.';

-- Tự ghi lịch sử khi tạo hồ sơ hoặc đổi trạng thái
create or replace function public.log_candidate_status()
returns trigger language plpgsql set search_path = '' as $$
declare
  who text := coalesce(nullif(pg_catalog.current_setting('app.actor', true), ''), 'system');
begin
  if pg_catalog.current_setting('app.skip_events', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    insert into public.candidate_events (candidate_id, from_status, to_status, actor) values (new.candidate_id, null, new.status, who);
  elsif new.status is distinct from old.status then
    insert into public.candidate_events (candidate_id, from_status, to_status, actor) values (new.candidate_id, old.status, new.status, who);
  end if;
  return new;
end $$;
create trigger candidates_log_status after insert or update of status on public.candidates
  for each row execute function public.log_candidate_status();

-- ---------------------------------------------------------------------------
-- 3. Nhân sự: nhân viên, checklist onboarding, đào tạo
-- ---------------------------------------------------------------------------
create sequence public.employees_code_seq;
create table public.employees (
  employee_id        text primary key default 'EMP-' || lpad(nextval('public.employees_code_seq')::text, 4, '0'),
  legacy_id          text unique,
  candidate_id       text unique references public.candidates (candidate_id) on delete set null,
  job_id             text not null references public.jobs (job_id),
  full_name          text not null,
  email              text not null unique,
  start_date         date not null,
  probation_end      date generated always as (start_date + 90) stored,
  manager            text,
  buddy              text,
  employment_status  text not null default 'probation' check (employment_status in ('probation', 'official', 'resigned')),
  tools_access       text not null default 'pending' check (tools_access in ('pending', 'confirmed')),
  is_sample          boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index employees_job_idx on public.employees (job_id);
comment on column public.employees.job_id is 'Phòng ban lấy từ jobs.department (không lưu lặp).';

create sequence public.onboarding_tasks_code_seq;
create table public.onboarding_tasks (
  task_id           text primary key default 'OB-' || lpad(nextval('public.onboarding_tasks_code_seq')::text, 4, '0'),
  legacy_id         text unique,
  employee_id       text not null references public.employees (employee_id) on delete cascade,
  template_id       text references public.onboarding_templates (template_id) on delete set null,
  task_name         text not null,
  category          text not null check (category in ('paperwork', 'access', 'social', 'training', 'practice', 'review')),
  owner_role        text not null check (owner_role in ('hr', 'it', 'employee', 'buddy', 'manager')),
  due_date          date not null,
  status            text not null default 'not_started' check (status in ('not_started', 'in_progress', 'submitted', 'done', 'blocked')),
  completed_on      date,
  course_id         text references public.courses (course_id) on delete set null,
  employee_note     text,
  submitted_at      timestamptz,
  proof_name        text,
  proof_url         text,
  proof_files       jsonb not null default '[]'::jsonb,
  hr_review         text check (hr_review in ('approved', 'returned')),
  hr_note           text,
  reviewed_at       timestamptz,
  last_reminded_on  date,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (status <> 'done' or completed_on is not null)
);
create index onboarding_tasks_employee_idx on public.onboarding_tasks (employee_id, status);
create index onboarding_tasks_due_idx on public.onboarding_tasks (due_date) where status <> 'done';
comment on column public.onboarding_tasks.status is 'submitted = nhân viên đã nộp kết quả, chờ HR duyệt (trước đây WF2 ghi pending_hr).';

create sequence public.trainings_code_seq;
create table public.trainings (
  training_id             text primary key default 'TRN-' || lpad(nextval('public.trainings_code_seq')::text, 4, '0'),
  legacy_id               text unique,
  employee_id             text not null references public.employees (employee_id) on delete cascade,
  course_id               text not null references public.courses (course_id),
  source                  text not null default 'template' check (source in ('template', 'ai_suggested', 'manual')),
  assigned_on             date not null default current_date,
  due_on                  date,
  status                  text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  completed_on            date,
  certificate_expires_on  date,
  last_reminded_at        timestamptz,
  cost_vnd                numeric(12, 0) check (cost_vnd >= 0),
  benefit_vnd             numeric(12, 0) check (benefit_vnd >= 0),
  pre_score               numeric(5, 2),
  post_score              numeric(5, 2),
  note                    text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (employee_id, course_id),
  check (status <> 'completed' or completed_on is not null)
);
comment on column public.trainings.cost_vnd is 'Chi phí thực tế của lần học này (mặc định lấy theo courses.cost_vnd lúc giao).';
comment on column public.trainings.benefit_vnd is 'Lợi ích quy đổi ra tiền, nhập khi muốn tính ROI. ROI xem ở v_training_roi.';

-- ---------------------------------------------------------------------------
-- 4. Hiệu suất: KPI, phản hồi, hành động hỗ trợ
-- ---------------------------------------------------------------------------
create table public.kpi_records (
  kpi_id       bigint generated always as identity primary key,
  employee_id  text not null references public.employees (employee_id) on delete cascade,
  period       text not null check (period ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$'),
  metric       text not null,
  target       numeric(10, 2) not null check (target > 0),
  actual       numeric(10, 2) not null check (actual >= 0),
  unit         text not null,
  source       text,
  recorded_on  date not null default current_date,
  unique (employee_id, period, metric)
);
comment on column public.kpi_records.period is 'Tuần ISO, ví dụ 2026-W40.';

create sequence public.feedback_code_seq;
create table public.feedback (
  feedback_id        text primary key default 'FB-' || lpad(nextval('public.feedback_code_seq')::text, 4, '0'),
  legacy_id          text unique,
  employee_id        text not null references public.employees (employee_id) on delete cascade,
  period             text not null check (period ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$'),
  submitted_on       date not null default current_date,
  satisfaction       smallint check (satisfaction between 1 and 5),
  message            text not null,
  support_requested  boolean not null default false,
  topic              text not null default 'other' check (topic in ('training', 'tools', 'workload', 'schedule', 'environment', 'other')),
  ai_summary         text,
  suggested_action   text,
  status             text not null default 'pending_hr' check (status in ('pending_hr', 'reviewed', 'action_open', 'declined')),
  created_at         timestamptz not null default now()
);
create index feedback_employee_period_idx on public.feedback (employee_id, period);

create sequence public.support_actions_code_seq;
create table public.support_actions (
  action_id     text primary key default 'ACT-' || lpad(nextval('public.support_actions_code_seq')::text, 4, '0'),
  legacy_id     text unique,
  employee_id   text not null references public.employees (employee_id) on delete cascade,
  feedback_id   text references public.feedback (feedback_id) on delete set null,
  title         text not null,
  owner_role    text not null check (owner_role in ('hr', 'it', 'manager', 'buddy', 'employee')),
  due_on        date,
  status        text not null default 'pending_approval' check (status in ('pending_approval', 'in_progress', 'done', 'cancelled')),
  completed_at  timestamptz,
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (status <> 'done' or completed_at is not null)
);
create index support_actions_employee_idx on public.support_actions (employee_id, status);
comment on column public.support_actions.status is 'pending_approval = HR chưa duyệt (thay cho cột hr_approved cũ).';

-- ---------------------------------------------------------------------------
-- 5. Hệ thống: cài đặt (giá trị nạp ở seed.sql) và nhật ký tự động
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key          text primary key,
  value        jsonb not null,
  description  text,
  updated_at   timestamptz not null default now()
);

create table public.automation_logs (
  log_id            bigint generated always as identity primary key,
  workflow          text not null check (workflow in ('WF1', 'WF2', 'WF3', 'system')),
  entity_id         text,
  event             text not null,
  level             text not null default 'info' check (level in ('info', 'success', 'waiting', 'skipped', 'warning', 'error')),
  message           text,
  n8n_execution_id  text,
  logged_at         timestamptz not null default now()
);
create index automation_logs_time_idx on public.automation_logs (logged_at desc);
create index automation_logs_workflow_idx on public.automation_logs (workflow, logged_at desc);

-- ---------------------------------------------------------------------------
-- 6. updated_at tự cập nhật
-- ---------------------------------------------------------------------------
create trigger jobs_updated before update on public.jobs for each row execute function public.set_updated_at();
create trigger courses_updated before update on public.courses for each row execute function public.set_updated_at();
create trigger onboarding_templates_updated before update on public.onboarding_templates for each row execute function public.set_updated_at();
create trigger candidates_updated before update on public.candidates for each row execute function public.set_updated_at();
create trigger employees_updated before update on public.employees for each row execute function public.set_updated_at();
create trigger onboarding_tasks_updated before update on public.onboarding_tasks for each row execute function public.set_updated_at();
create trigger trainings_updated before update on public.trainings for each row execute function public.set_updated_at();
create trigger support_actions_updated before update on public.support_actions for each row execute function public.set_updated_at();
create trigger app_settings_updated before update on public.app_settings for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. VIEW: số liệu suy ra (không lưu bảng)
-- ---------------------------------------------------------------------------
-- Ứng viên kèm vị trí, nhãn trạng thái, kết quả AI mới nhất và buổi phỏng vấn gần nhất
create view public.v_candidates with (security_invoker = true) as
select c.*,
       j.title as job_title,
       s.label_vi as status_label,
       s.kanban_column,
       a.score,
       a.summary as ai_summary,
       a.skills_to_verify,
       a.interview_questions,
       a.analyzed_at,
       i.starts_at as interview_starts_at,
       i.ends_at as interview_ends_at,
       i.meet_url,
       i.status as interview_status
from public.candidates c
join public.jobs j on j.job_id = c.job_id
join public.candidate_statuses s on s.code = c.status
left join lateral (select * from public.cv_analyses x where x.candidate_id = c.candidate_id order by x.analyzed_at desc limit 1) a on true
left join lateral (select * from public.interviews y where y.candidate_id = c.candidate_id and y.status <> 'cancelled' order by y.starts_at desc limit 1) i on true;

-- Tiến độ onboarding từng nhân viên (thay cho cột Employees.Onboarding Status và Onboarding.Due Status)
create view public.v_employee_onboarding with (security_invoker = true) as
select e.employee_id,
       e.full_name,
       e.job_id,
       j.department,
       e.start_date,
       e.probation_end,
       e.is_sample,
       count(t.*)                                                           as tasks_total,
       count(t.*) filter (where t.status = 'done')                          as tasks_done,
       count(t.*) filter (where t.status = 'submitted')                     as tasks_submitted,
       count(t.*) filter (where t.status <> 'done' and t.due_date < current_date) as tasks_overdue,
       case
         when count(t.*) = 0 then 'not_started'
         when count(t.*) filter (where t.status = 'done') = count(t.*) then 'completed'
         when count(t.*) filter (where t.status <> 'not_started') = 0 then 'not_started'
         else 'in_progress'
       end                                                                   as onboarding_status
from public.employees e
join public.jobs j on j.job_id = e.job_id
left join public.onboarding_tasks t on t.employee_id = e.employee_id
group by e.employee_id, j.department;

-- Báo cáo tuần theo nhân viên (thay cho tab Reports)
create view public.v_weekly_reports with (security_invoker = true) as
select k.employee_id,
       e.full_name,
       k.period,
       k.metric,
       k.unit,
       k.target,
       k.actual,
       round(k.actual / k.target * 100, 1)                                         as kpi_rate_pct,
       (select round(avg(f.satisfaction), 1) from public.feedback f
         where f.employee_id = k.employee_id and f.period = k.period)               as satisfaction_avg,
       coalesce((select bool_or(f.support_requested) from public.feedback f
         where f.employee_id = k.employee_id and f.period = k.period), false)       as support_requested,
       (select count(*) from public.support_actions a
         where a.employee_id = k.employee_id and a.status in ('pending_approval', 'in_progress')) as open_actions,
       o.tasks_done                                                                 as onboarding_done,
       o.tasks_total                                                                as onboarding_total,
       e.is_sample
from public.kpi_records k
join public.employees e on e.employee_id = k.employee_id
join public.v_employee_onboarding o on o.employee_id = k.employee_id;

-- ROI đào tạo: chỉ tính khi có chi phí > 0 và đã nhập lợi ích
create view public.v_training_roi with (security_invoker = true) as
select t.training_id, t.employee_id, t.course_id, c.name as course_name, t.cost_vnd, t.benefit_vnd,
       case when t.cost_vnd > 0 and t.benefit_vnd is not null
            then round((t.benefit_vnd - t.cost_vnd) / t.cost_vnd * 100, 1) end as roi_pct
from public.trainings t
join public.courses c on c.course_id = t.course_id;

-- ---------------------------------------------------------------------------
-- 8. Backend: ứng dụng được gọi, hàng đợi việc cho n8n, lời mời phỏng vấn, sổ tay
-- ---------------------------------------------------------------------------
-- Ứng dụng được gọi backend bằng API key (n8n). Chỉ lưu bản băm SHA-256, không lưu key.
create table public.api_clients (
  client_id     text primary key,
  name          text not null,
  scope         text not null default 'n8n' check (scope in ('n8n', 'gemini')),
  key_hash      text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  active        boolean not null default true,
  last_used_at  timestamptz,
  created_at    timestamptz not null default now()
);
comment on table public.api_clients is 'Ứng dụng được phép gọi backend bằng API key. Chỉ lưu SHA-256 của key.';

-- Hàng đợi việc cho n8n (outbox): backend ghi cùng transaction với dữ liệu, n8n nhận từng việc rồi báo kết quả.
create table public.outbox_events (
  event_id      bigint generated always as identity primary key,
  type          text not null,
  entity_id     text not null,
  payload       jsonb not null default '{}'::jsonb,
  status        text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  attempts      smallint not null default 0,
  available_at  timestamptz not null default now(),
  claimed_at    timestamptz,
  finished_at   timestamptz,
  last_error    text,
  created_at    timestamptz not null default now()
);
create index outbox_events_queue_idx on public.outbox_events (available_at, event_id) where status in ('pending', 'processing');
create index outbox_events_entity_idx on public.outbox_events (entity_id, created_at desc);
comment on table public.outbox_events is 'Việc cần n8n làm (gửi mail, AI, lịch). n8n tắt thì việc nằm chờ ở đây, bật lại chạy tiếp.';

-- Lời mời phỏng vấn: các khung giờ đã đề xuất và lựa chọn của ứng viên (thay cho lệnh Wait trong n8n).
create table public.interview_invitations (
  invitation_id  bigint generated always as identity primary key,
  candidate_id   text not null references public.candidates (candidate_id) on delete cascade,
  status         text not null default 'preparing' check (status in ('preparing', 'sent', 'answered', 'expired', 'cancelled')),
  slots          jsonb not null default '[]'::jsonb,
  expires_at     timestamptz,
  choice         text check (choice in ('slot', 'other', 'withdraw')),
  chosen_start   timestamptz,
  chosen_end     timestamptz,
  note           text,
  answered_at    timestamptz,
  created_at     timestamptz not null default now()
);
create unique index interview_invitations_one_open on public.interview_invitations (candidate_id) where status in ('preparing', 'sent');
create index interview_invitations_candidate_idx on public.interview_invitations (candidate_id, invitation_id desc);

-- Sổ tay nhân viên cho trợ lý hỏi đáp (RAG): mỗi dòng là một mục kèm dãy số thể hiện ý nghĩa (bge-m3, 1024 số).
create table public.handbook_chunks (
  chunk_id    bigint generated always as identity primary key,
  section     text not null,
  content     text not null,
  embedding   vector(1024) not null,
  created_at  timestamptz not null default now()
);
comment on table public.handbook_chunks is 'Nạp lại toàn bộ mỗi khi sổ tay đổi. Vài chục dòng nên quét thẳng, chưa cần chỉ mục vector.';

-- ---------------------------------------------------------------------------
-- 9. Tài khoản HR và link chờ của bản n8n cũ
-- ---------------------------------------------------------------------------
-- WF1 (HR duyệt CV) và WF3 (HR duyệt hỗ trợ) đứng chờ ở form của n8n; link tiếp tục lưu ở đây để giao diện
-- gửi quyết định vào đúng lần chờ đó. Chỉ n8n (tài khoản postgres) đọc/ghi bảng này.
create table public.workflow_waits (
  wait_id           bigint generated always as identity primary key,
  kind              text not null check (kind in ('wf1_hr_review', 'wf3_hr_review')),
  entity_id         text not null,
  resume_url        text not null,
  n8n_execution_id  text,
  created_at        timestamptz not null default now(),
  consumed_at       timestamptz
);
create unique index workflow_waits_one_open on public.workflow_waits (kind, entity_id) where consumed_at is null;
comment on table public.workflow_waits is 'Link tiếp tục của execution n8n đang đứng chờ HR (WF1 duyệt CV, WF3 duyệt hỗ trợ). Giao diện duyệt thì n8n gửi vào link này, nên email và giao diện chạy cùng một nhánh.';

-- Tài khoản vào cổng HR. Không có trang đăng ký; tạo hoặc đổi mật khẩu bằng deploy/dat-mat-khau-hr.sh.
create table public.hr_users (
  email          text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  password_hash  text not null check (password_hash like '$2_$%'),
  active         boolean not null default true,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now()
);
comment on table public.hr_users is 'Tài khoản HR. Chỉ lưu bản băm bcrypt của mật khẩu.';

-- Phiên đăng nhập: trình duyệt giữ mã phiên, database chỉ giữ SHA-256 của mã nên lộ bảng này cũng không đăng nhập được.
create table public.hr_sessions (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  email       text not null references public.hr_users (email) on update cascade on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index hr_sessions_email_idx on public.hr_sessions (email);

-- true khi người đang thao tác (backend ghi vào app.hr_email sau khi kiểm tra phiên) là tài khoản HR còn hoạt động
create or replace function public.is_hr()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hr_users u where u.active and u.email = pg_catalog.current_setting('app.hr_email', true))
$$;

-- ---------------------------------------------------------------------------
-- 10. Hàm ghi dành cho giao diện (việc chỉ đổi DB, không gửi email)
-- ---------------------------------------------------------------------------
create or replace function public.hr_guard()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_hr() then
    raise exception 'Tài khoản này không có quyền vào cổng HR.' using errcode = '42501';
