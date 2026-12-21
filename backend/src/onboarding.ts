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
  const [t] = await sql`
    select t.task_id, t.task_name, t.due_date, t.status, t.employee_note, t.proof_name, t.proof_url, t.proof_files, t.hr_review, t.hr_note,
           e.employee_id, e.full_name, e.email, e.manager, j.department
      from public.onboarding_tasks t join public.employees e using (employee_id) join public.jobs j on j.job_id = e.job_id where t.task_id = ${id}`;
  if (!t) throw new ApiError(404, `Không tìm thấy đầu việc ${id}.`);
  const files = await Promise.all((t.proof_files as Row[]).map(async (f) => ({ name: `${id} - ${f.name}`, mime: f.mime, url: await fileUrlN8n('proofs', f.path) })));
  const links = String(t.proof_url || '').split('\n').filter(Boolean).map((url, i) => ({ name: String(t.proof_name || '').split('\n')[i] || url, url }));
  const { proof_files: _f, proof_name: _n, proof_url: _u, email, ...task } = t;
  return c.json({ ok: true, ...task, files, links, drive_folder_id: driveFolder(s), dry_run: dryRun(s), mail_to: mailTo(s, email), hr_email: s.hr_notify_email, report_url: await taskLink(s, id), portal_url: portalLink(s, 'onboarding') });
});
// n8n chép bằng chứng sang Google Drive rồi gửi lại link
onboarding.put('/tasks/:id/proof', async (c) => {
  const id = c.req.param('id'), files = ((await c.req.json()).files || []) as Row[];
  const ok = files.filter((f) => /^https:\/\//.test(f.url)).slice(0, 10);
  if (ok.length) await sql`update public.onboarding_tasks set proof_name = concat_ws(E'\n', ${ok.map((f) => text(f.name, 200)).join('\n')}::text, proof_name),
                             proof_url = concat_ws(E'\n', ${ok.map((f) => f.url).join('\n')}::text, proof_url), proof_files = '[]' where task_id = ${id} and proof_files <> '[]'`;
  return c.json({ ok: true, saved: ok.length });
});

// Nhân viên thử việc: ai đủ ngày, xong checklist và đào tạo thì được chuyển chính thức
async function probation(tx: Tx, only = '') {
  const s = await getSettings(tx), days = Number(s.probation_days) || 90, today = todayVN();
  const rows = await tx`
    select e.employee_id, e.full_name, e.manager, e.start_date, j.title as job_title, j.department,
           (select count(*)::int from public.onboarding_tasks t where t.employee_id = e.employee_id) as task_total,
           (select count(*)::int from public.onboarding_tasks t where t.employee_id = e.employee_id and t.status = 'done') as task_done,
           (select count(*)::int from public.trainings r where r.employee_id = e.employee_id) as course_total,
           (select count(*)::int from public.trainings r where r.employee_id = e.employee_id and r.status = 'completed') as course_done,
           (select round(avg(f.satisfaction), 1) from public.feedback f where f.employee_id = e.employee_id) as satisfaction_avg,
           (select round(avg(k.actual / k.target * 100)) from public.kpi_records k where k.employee_id = e.employee_id) as kpi_avg
      from public.employees e join public.jobs j using (job_id)
     where e.employment_status = 'probation' and (${only} = '' or e.employee_id = ${only}) order by e.employee_id`;
  return { s, rows: rows.map((e: Row) => {
    const worked = diffDays(today, e.start_date), missing: string[] = [];
    if (worked < days) missing.push(`mới ${worked}/${days} ngày`);
    if (!e.task_total) missing.push('chưa có checklist'); else if (e.task_done < e.task_total) missing.push(`còn ${e.task_total - e.task_done} đầu việc`);
    if (e.course_done < e.course_total) missing.push(`còn ${e.course_total - e.course_done} khoá đào tạo`);
    return { ...e, days_worked: worked, missing: missing.join('; '), eligible: missing.length === 0 };
  }) };
}
onboarding.get('/probation', async (c) => {
  const { s, rows } = await probation(sql);
  const eligible = rows.filter((e: Row) => e.eligible);
  // Đủ ngày nhưng còn thiếu việc: báo HR để không bị bỏ quên
  const late = rows.filter((e: Row) => !e.eligible && e.days_worked >= (Number(s.probation_days) || 90));
  return c.json({ ok: true, dry_run: dryRun(s), total: rows.length, eligible_count: eligible.length, late_count: late.length, eligible, late, hr_email: s.hr_notify_email, portal_url: portalLink(s, 'nhan-vien') });
});
onboarding.post('/employees/:id/confirm', async (c) => {
  const id = c.req.param('id');
  const done = await inTx('system', async (tx) => {
    const { rows: [e] } = await probation(tx, id);
    if (!e?.eligible) throw new ApiError(409, `${id} chưa đủ điều kiện chuyển chính thức${e ? ': ' + e.missing : ''}.`);
    await tx`update public.employees set employment_status = 'official' where employee_id = ${id}`;
    await log(tx, 'WF2', id, 'probation_passed', 'success', `${e.full_name} đủ điều kiện, đã chuyển chính thức.`, execId(c));
    return e;
  });
  return c.json({ ok: true, ...done });
});

// ================= Trang báo cáo đầu việc của nhân viên =================
export const publicOnboarding = new Hono();
publicOnboarding.get('/task', async (c) => {
  const id = text(c.req.query('t'), 20), s = await getSettings();
  await checkLink(s, `bao-cao|${id}`, text(c.req.query('k'), 64));
  const [t] = await sql`select t.task_id, t.task_name, t.due_date, t.status, t.hr_review, t.hr_note, e.full_name
                          from public.onboarding_tasks t join public.employees e using (employee_id) where task_id = ${id}`;
  if (!t) throw new ApiError(404, 'Không tìm thấy đầu việc này.');
  return c.json({ ok: true, ...t, days_left: diffDays(t.due_date, todayVN()), require_proof: s.require_proof !== false });
});
publicOnboarding.post('/task', async (c) => {
  const f = await c.req.formData(), id = text(f.get('t'), 20), s = await getSettings();
  await checkLink(s, `bao-cao|${id}`, text(f.get('k'), 64));
  const finished = f.get('result') === 'done', note = text(f.get('note'), 3000);
  const links = text(f.get('link'), 1500).split(/\s+/).filter(Boolean);
  if (links.some((u) => !/^https?:\/\//.test(u))) throw new ApiError(400, 'Link kết quả phải bắt đầu bằng http:// hoặc https://.');
  const files = (f.getAll('files').filter((x) => x instanceof File && x.size) as File[]).slice(0, 3);
  if (finished && s.require_proof !== false && !files.length && !links.length) throw new ApiError(400, 'Báo hoàn thành thì cần nộp ít nhất một tệp hoặc một link để HR kiểm tra.');
  if (!finished && !note) throw new ApiError(400, 'Bạn ghi ngắn gọn lý do chưa xong giúp HR.');
  const ready = await Promise.all(files.map(async (x) => ({ name: x.name.slice(0, 150), ...(await readUpload(x)) })));
  await inTx('system', async (tx) => {
    const [t] = await tx`select t.*, e.full_name from public.onboarding_tasks t join public.employees e using (employee_id) where task_id = ${id} for update of t`;
    if (!t) throw new ApiError(404, 'Không tìm thấy đầu việc này.');
    if (t.status === 'done') throw new ApiError(409, 'HR đã duyệt đầu việc này rồi.');
    if (t.status === 'submitted') throw new ApiError(409, 'Bạn đã nộp rồi, HR đang kiểm tra.');
    if (!finished) { await tx`update public.onboarding_tasks set status = 'in_progress', employee_note = ${note} where task_id = ${id}`; return; }
    const saved = [];
    for (const [i, x] of ready.entries()) { const path = `${id}/${Date.now()}-${i + 1}.${x.ext}`; await putFile('proofs', path, x.bytes); saved.push({ name: x.name, path, mime: x.mime }); }
    await tx`update public.onboarding_tasks set status = 'submitted', submitted_at = now(), employee_note = ${note || null}, hr_review = null, hr_note = null,
               proof_files = ${tx.json(saved)}, proof_name = ${links.join('\n') || null}, proof_url = ${links.join('\n') || null} where task_id = ${id}`;
    await emit(tx, 'task.submitted', id);
    await log(tx, 'WF2', id, 'task_submitted', 'waiting', `${t.full_name} nộp kết quả “${t.task_name}”, chờ HR duyệt.`);
  });
  return c.json({ ok: true, message: finished ? 'Đã gửi cho HR. Bạn sẽ nhận email khi HR xem xong.' : 'Đã ghi nhận là đang làm. Hệ thống sẽ nhắc lại khi gần hạn.' });
});

// ================= Cổng HR =================
export const hrOnboarding = new Hono();
hrOnboarding.get('/tasks/:id/proof', async (c) => {
  const [t] = await sql`select proof_files from public.onboarding_tasks where task_id = ${c.req.param('id')}`;
  const files = await Promise.all(((t?.proof_files || []) as Row[]).map(async (f) => ({ name: f.name, url: await fileUrl('proofs', f.path) })));
  return c.json({ ok: true, files });
});
hrOnboarding.post('/tasks/:id/review', async (c) => {
  const id = c.req.param('id'), b = await c.req.json(), note = text(b.note, 2000), approved = b.decision === 'approved';
  if (!approved && b.decision !== 'returned') throw new ApiError(400, 'Kết quả duyệt không hợp lệ.');
  if (!approved && !note) throw new ApiError(400, 'Trả lại thì cần ghi rõ nhân viên phải bổ sung gì.');
  const name = await inTx('hr', async (tx) => {
    const [t] = await tx`update public.onboarding_tasks set status = ${approved ? 'done' : 'in_progress'}, completed_on = ${approved ? todayVN() : null},
                           hr_review = ${b.decision}, hr_note = ${note || null}, reviewed_at = now()
                          where task_id = ${id} and status = 'submitted' returning *`;
    if (!t) throw new ApiError(409, 'Đầu việc này không còn chờ duyệt.');
    if (approved) {
      // Xong hết việc cấp quyền thì xác nhận quyền công cụ; xong hết việc của khoá học thì khoá học hoàn tất
      await tx`update public.employees set tools_access = 'confirmed' where employee_id = ${t.employee_id} and exists (select 1 from public.onboarding_tasks x where x.employee_id = ${t.employee_id} and x.category = 'access')
                 and not exists (select 1 from public.onboarding_tasks x where x.employee_id = ${t.employee_id} and x.category = 'access' and x.status <> 'done')`;
      if (t.course_id) await tx`
        update public.trainings r set status = 'completed', completed_on = ${todayVN()}, certificate_expires_on = (select ${todayVN()}::date + k.validity_days from public.courses k where k.course_id = r.course_id)
         where r.employee_id = ${t.employee_id} and r.course_id = ${t.course_id} and r.status <> 'completed'
           and not exists (select 1 from public.onboarding_tasks x where x.employee_id = r.employee_id and x.course_id = r.course_id and x.status <> 'done')`;
    }
    await emit(tx, 'task.reviewed', id);
    return t.task_name;
  });
  return c.json({ ok: true, message: approved ? `Đã duyệt “${name}”. Nhân viên sẽ nhận email.` : `Đã trả lại “${name}”. Nhân viên sẽ nhận email kèm nhận xét.` });
});
hrOnboarding.post('/employees/:id/reminder', async (c) => {
  const id = c.req.param('id');
  const [e] = await sql`select full_name, (select count(*)::int from public.onboarding_tasks t where t.employee_id = e.employee_id and t.status not in ('done', 'submitted')) as n
                          from public.employees e where employee_id = ${id} and employment_status <> 'resigned'`;
  if (!e) throw new ApiError(404, `Không tìm thấy nhân viên ${id}.`);
  if (!e.n) throw new ApiError(409, `${e.full_name} không còn đầu việc nào cần nhắc.`);
  await emit(sql, 'onboarding.remind', id);
  return c.json({ ok: true, message: `Sẽ gửi thư nhắc việc của ${e.full_name} trong ít phút.` });
});
