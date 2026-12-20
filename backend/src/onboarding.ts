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

// ================= Dành cho n8n =================
export const onboarding = new Hono();

onboarding.get('/new-hires/:id', async (c) => c.json({ ok: true, ...(await buildPackage(sql, c.req.param('id'))) }));

// Tạo nhân viên, checklist, lộ trình đào tạo trong một transaction. Gọi lại lần nữa không tạo trùng.
onboarding.post('/employees', async (c) => {
  const b = await c.req.json(), id = text(b.candidate_id, 20);
  const out = await inTx('system', async (tx) => {
    const s = await getSettings(tx), p = await buildPackage(tx, id);
    if (!p.employee_id) {
      const have = new Set(p.trainings.map((t: Row) => t.course_id));
      // AI chỉ được gợi ý khoá có thật, tối đa hai khoá, đủ điều kiện tiên quyết
      const extra = (s.training_ai === false || !Array.isArray(b.extra_course_ids) ? [] : [...new Set(b.extra_course_ids.map(String))])
        .map((x) => p.courses.find((k: Row) => k.course_id === x)).filter((k) => k && !have.has(k.course_id) && (!k.prerequisite_id || have.has(k.prerequisite_id))).slice(0, 2);
      for (const k of extra) p.trainings.push({ course_id: k.course_id, course_name: k.name, material_url: k.material_url || '', cost_vnd: k.cost_vnd, due_on: addDays(p.start_date, 14), source: 'ai_suggested' });
      const [e] = await tx`insert into public.employees (candidate_id, job_id, full_name, email, start_date, manager, is_sample)
                           values (${id}, ${p.job_id}, ${p.full_name}, ${p.email}, ${p.start_date}, ${p.manager}, ${p.is_sample}) returning employee_id`;
      p.employee_id = e.employee_id;
      for (const t of p.tasks) await tx`insert into public.onboarding_tasks (employee_id, template_id, task_name, category, owner_role, due_date, course_id)
                                        values (${e.employee_id}, ${t.template_id}, ${t.task_name}, ${t.category}, ${t.owner_role}, ${t.due_date}, ${t.course_id})`;
      for (const t of p.trainings) await tx`insert into public.trainings (employee_id, course_id, source, assigned_on, due_on, cost_vnd)
                                            values (${e.employee_id}, ${t.course_id}, ${t.source}, ${p.start_date}, ${t.due_on}, ${t.cost_vnd})`;
      await log(tx, 'WF2', e.employee_id, 'onboarding_created', 'success', `Tạo ${e.employee_id} (${p.full_name}) từ ${id}: ${p.tasks.length} đầu việc, ${p.trainings.length} khoá đào tạo, AI thêm ${extra.length} khoá.`, execId(c));
    }
    const { courses: _c, cv_summary: _s, skills_to_verify: _k, status: _t, ...rest } = p;
    return { ...rest, plan_note: text(b.plan_note, 600), dry_run: dryRun(s), mail_to: mailTo(s, p.email), hr_email: s.hr_notify_email, portal_url: portalLink(s, 'onboarding'), handbook_url: portalLink(s, 'hoi-dap'),
      welcome_on: nextWorkday(p.start_date > todayVN() ? addDays(p.start_date, -1) : todayVN()), drive_folder_id: driveFolder(s) };
  });
  return c.json({ ok: true, ...out });
});
