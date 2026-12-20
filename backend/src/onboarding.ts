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

// Danh sách thư nhắc việc hôm nay; nhắc riêng một người khi HR bấm nút trên cổng
onboarding.get('/reminders', async (c) => {
  const only = text(c.req.query('employee_id'), 20), s = await getSettings(), today = todayVN();
  const rows = await sql`
    select t.task_id, t.task_name, t.category, t.owner_role, t.due_date, t.status, t.last_reminded_on,
           e.employee_id, e.full_name, e.email, e.manager, e.buddy, j.department
      from public.onboarding_tasks t join public.employees e using (employee_id) join public.jobs j on j.job_id = e.job_id
     where e.employment_status <> 'resigned' and t.status not in ('done', 'submitted') and (${only} = '' or e.employee_id = ${only})
     order by e.employee_id, t.due_date, t.task_id`;
  const warn = Number(s.reminder_warn_days ?? 3), groups = new Map<string, Row>();
  for (const t of rows) {
    const late = diffDays(today, t.due_date);
    const kind = t.status === 'blocked' ? 'blocked' : late > 0 ? 'overdue' : -late <= warn ? 'soon' : '';
    if (!kind) continue;
    const rest = Number(kind === 'blocked' ? s.blocked_cooldown_days ?? 3 : s.reminder_cooldown_days ?? 2);
    if (!only && t.last_reminded_on && diffDays(today, t.last_reminded_on) < rest) continue;
    // Việc của nhân viên thì nhắc nhân viên; việc của HR, IT, buddy, quản lý thì nhắc HR theo dõi
    const audience = t.owner_role === 'employee' ? 'employee' : 'manager', key = t.employee_id + audience;
    if (!groups.has(key)) groups.set(key, { employee_id: t.employee_id, audience, full_name: t.full_name, manager: t.manager || '', buddy: t.buddy || '', department: t.department,
      mail_to: audience === 'employee' ? mailTo(s, t.email) : s.hr_notify_email, portal_url: portalLink(s, 'onboarding'), handbook_url: portalLink(s, 'hoi-dap'), tasks: [] });
    groups.get(key)!.tasks.push({ task_id: t.task_id, task_name: t.task_name, due_date: t.due_date, owner_role: t.owner_role, kind, late_days: late, url: audience === 'employee' ? await taskLink(s, t.task_id) : '' });
  }
  // Trễ hơn 3 ngày, kể cả việc đang vướng: gom lại cho HR xử lý. HR bấm nhắc riêng một người thì không cần gom.
  const reminders = [...groups.values()], limit = Number(s.escalate_days ?? 3);
  const escalations = only ? [] : reminders.flatMap((r) => r.tasks.filter((t: Row) => t.late_days > limit)
    .map((t: Row) => ({ employee_id: r.employee_id, full_name: r.full_name, department: r.department, manager: r.manager, task_name: t.task_name, owner_role: t.owner_role, due_date: t.due_date, blocked: t.kind === 'blocked', late_days: t.late_days })))
    .sort((a, b) => b.late_days - a.late_days);
  return c.json({ ok: true, today, dry_run: dryRun(s), count: groups.size, reminders, escalate_days: limit, escalations, hr_email: s.hr_notify_email, portal_url: portalLink(s, 'onboarding/tien-do') });
});
onboarding.post('/reminders/sent', async (c) => {
  const b = await c.req.json(), ids = (Array.isArray(b.task_ids) ? b.task_ids : []).map(String);
  if (ids.length) await sql`update public.onboarding_tasks set last_reminded_on = ${todayVN()} where task_id = any(${sql.array(ids)})`;
  await log(sql, 'WF2', text(b.employee_id, 20) || null, 'reminder_sent', 'success', `Đã nhắc ${ids.length} đầu việc.`, execId(c));
  return c.json({ ok: true, updated: ids.length });
});

onboarding.get('/tasks/:id', async (c) => {
  const id = c.req.param('id'), s = await getSettings();
