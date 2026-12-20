// Onboarding: tạo hồ sơ nhân viên và checklist, nhắc việc, báo cáo đầu việc, hết thử việc.
import { Hono } from 'npm:hono@4.6.14';
import { addDays, ApiError, checkLink, diffDays, emit, execId, getSettings, inTx, log, mailTo, nextWorkday, portalLink, publicLink, type Row, sql, text, todayVN, type Tx } from './core.ts';
import { fileUrl, fileUrlN8n, putFile, readUpload } from './kho-tep.ts';

// Cài đặt wf2_dry_run: chạy thử, làm đủ các bước nhưng không gửi thư onboarding
const dryRun = (s: Row) => s.wf2_dry_run === true;
const driveFolder = (s: Row) => text(s.proof_drive_folder_id, 100) || 'root';
const taskLink = (s: Row, id: string) => publicLink(s, 'bao-cao', { t: id }, `bao-cao|${id}`);

// Gói onboarding dựng từ checklist mẫu của vị trí, chưa ghi gì vào database
async function buildPackage(tx: Tx, id: string): Promise<Row> {
  const [x] = await tx`
    select c.candidate_id, c.full_name, c.email, c.status, c.is_sample, c.job_id, j.title as job_title, j.department, j.hiring_manager as manager,
           (select to_char(max(e.occurred_at) at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') from public.candidate_events e where e.candidate_id = c.candidate_id and e.to_status = 'hired') as start_date,
           (select e.employee_id from public.employees e where e.candidate_id = c.candidate_id) as employee_id,
           exists (select 1 from public.employees e where lower(e.email) = lower(c.email) and e.candidate_id is distinct from c.candidate_id) as email_taken,
           a.summary as cv_summary, a.skills_to_verify
      from public.candidates c join public.jobs j using (job_id)
      left join lateral (select * from public.cv_analyses y where y.candidate_id = c.candidate_id order by y.analyzed_at desc limit 1) a on true
     where c.candidate_id = ${id}`;
  if (!x) throw new ApiError(404, `Không tìm thấy hồ sơ ${id}.`);
  if (x.status !== 'hired') throw new ApiError(409, `Hồ sơ ${id} chưa được HR xác nhận nhận việc.`);
  if (x.email_taken) throw new ApiError(409, `Email của ${id} đã thuộc một nhân viên khác.`);
  const today = todayVN(), start = x.start_date || today;
  const templates = await tx`select * from public.onboarding_templates where job_id = ${x.job_id} and status = 'active' order by due_offset_days, template_id`;
  const courses = await tx`select course_id, name, skill, job_id, level, duration_hours, cost_vnd, material_url, prerequisite_id from public.courses where status = 'active' order by course_id`;
  const byId = Object.fromEntries(courses.map((k: Row) => [k.course_id, k]));
  const tasks = templates.map((t: Row) => { // việc chuẩn bị rơi vào quá khứ thì dồn hạn về hôm nay
    const due = addDays(start, t.due_offset_days);
    return { template_id: t.template_id, task_name: t.task_name, category: t.category, owner_role: t.owner_role, course_id: t.course_id, due_date: due < today ? today : due };
  });
  const trainings: Row[] = [];
  for (const t of tasks) if (t.course_id && !trainings.some((r) => r.course_id === t.course_id)) {
    const k = byId[t.course_id] || {};
    trainings.push({ course_id: t.course_id, course_name: k.name || '', material_url: k.material_url || '', cost_vnd: k.cost_vnd ?? null, due_on: t.due_date, source: 'template' });
  }
  return { ...x, start_date: start, tasks, trainings, courses };
}

