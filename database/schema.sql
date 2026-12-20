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
