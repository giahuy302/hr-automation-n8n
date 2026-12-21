// Phản hồi và hiệu suất: mời gửi phản hồi hằng tuần, AI phân tích, việc hỗ trợ sau khi HR duyệt.
import { Hono } from 'npm:hono@4.6.14';
import { addDays, ApiError, checkLink, emit, execId, getSettings, inTx, log, mailTo, nextWorkday, portalLink, publicLink, type Row, sql, text, todayVN, type Tx, weekVN } from './core.ts';

const TOPICS: Record<string, string> = { training: 'Đào tạo & hướng dẫn', tools: 'Công cụ & thiết bị', workload: 'Khối lượng công việc', schedule: 'Lịch làm việc & ca trực', environment: 'Môi trường làm việc', other: 'Khác' };
const DEFAULT_ACTION = 'HR trao đổi trực tiếp với nhân viên để hỗ trợ.';

// Kết quả KPI trong kỳ: trung bình tỷ lệ hoàn thành của các chỉ tiêu
async function kpiOf(tx: Tx, employee: string, period: string) {
  const rows = await tx`select metric, target, actual, unit from public.kpi_records where employee_id = ${employee} and period = ${period} order by metric`;
  const rate = rows.length ? Math.round(rows.reduce((n: number, k: Row) => n + Number(k.actual) / Number(k.target) * 100, 0) / rows.length) : null;
  const label = rate === null ? 'Chưa có dữ liệu KPI' : rate >= 100 ? 'Vượt mục tiêu' : rate >= 90 ? 'Đạt kỳ vọng' : rate >= 70 ? 'Tiệm cận mục tiêu' : 'Cần cải thiện';
  return { rate, label, detail: rows.map((k: Row) => `${k.metric} ${Number(k.actual)}/${Number(k.target)} ${k.unit}`).join('; ') };
}
async function feedbackOf(tx: Tx, id: string): Promise<Row> {
  const [f] = await tx`
    select f.*, e.full_name, e.email, j.title as job_title, j.department from public.feedback f
      join public.employees e using (employee_id) join public.jobs j on j.job_id = e.job_id where feedback_id = ${id}`;
  if (!f) throw new ApiError(404, `Không tìm thấy phản hồi ${id}.`);
  return f;
}

// ================= Dành cho n8n =================
export const phanHoi = new Hono();

// Nhân viên chưa gửi phản hồi tuần này, mỗi người một link riêng
phanHoi.get('/feedback/pending', async (c) => {
  const s = await getSettings(), period = weekVN();
  const rows = await sql`select e.employee_id, e.full_name, e.email from public.employees e where e.employment_status <> 'resigned'
                           and not exists (select 1 from public.feedback f where f.employee_id = e.employee_id and f.period = ${period}) order by e.employee_id`;
  const employees = await Promise.all(rows.map(async (e) => ({ employee_id: e.employee_id, full_name: e.full_name, mail_to: mailTo(s, e.email), period,
    url: await publicLink(s, 'phan-hoi-tuan', { t: e.employee_id, p: period }, `phan-hoi|${e.employee_id}|${period}`) })));
  return c.json({ ok: true, period, count: employees.length, employees });
});
// Số liệu tuần trước cho báo cáo gửi HR: backend tính, AI chỉ viết nhận xét
phanHoi.get('/feedback/weekly-report', async (c) => {
  const s = await getSettings(), today = todayVN(), period = weekVN(addDays(today, -7)), before = weekVN(addDays(today, -14));
  const [f] = await sql`
    select count(*) filter (where period = ${period})::int as received, (avg(satisfaction) filter (where period = ${period}))::float as satisfaction,
           (avg(satisfaction) filter (where period = ${before}))::float as satisfaction_before, count(*) filter (where status = 'pending_hr')::int as pending_hr from public.feedback`;
  const topics = await sql`select topic, count(*)::int as count, avg(satisfaction)::float as satisfaction from public.feedback where period = ${period} group by topic order by count(*) desc, topic`;
  const concerns = await sql`select e.full_name, f.satisfaction, coalesce(f.ai_summary, f.message) as summary from public.feedback f join public.employees e using (employee_id)
                              where f.period = ${period} and f.satisfaction <= 3 order by f.satisfaction, f.feedback_id limit 8`;
  const kpi = await sql`select e.employee_id, e.full_name, j.department, round(avg(k.actual / k.target * 100))::int as rate from public.kpi_records k join public.employees e using (employee_id)
                          join public.jobs j on j.job_id = e.job_id where k.period = ${period} group by e.employee_id, e.full_name, j.department order by rate`;
  const [a] = await sql`select count(*)::int as open, count(*) filter (where due_on < ${today})::int as late from public.support_actions where status = 'in_progress'`;
  const tron = (n: number | null) => n === null ? null : Math.round(n * 10) / 10;
  return c.json({ ok: true, period, received: f.received, satisfaction: tron(f.satisfaction), satisfaction_before: tron(f.satisfaction_before), pending_hr: f.pending_hr,
    topics: topics.map((t) => ({ label: TOPICS[t.topic], count: t.count, satisfaction: tron(t.satisfaction) })), concerns,
    kpi_avg: kpi.length ? Math.round(kpi.reduce((n: number, k: Row) => n + k.rate, 0) / kpi.length) : null, kpi_low: kpi.filter((k) => k.rate < 70), actions_open: a.open, actions_late: a.late,
    hr_email: s.hr_notify_email, portal_url: portalLink(s, 'phan-hoi') });
});
phanHoi.get('/feedback/:id', async (c) => {
  const s = await getSettings(), f = await feedbackOf(sql, c.req.param('id'));
  const history = await sql`select period, satisfaction, topic, ai_summary from public.feedback where employee_id = ${f.employee_id} and feedback_id <> ${f.feedback_id} order by period desc limit 3`;
  return c.json({ ok: true, feedback_id: f.feedback_id, employee_id: f.employee_id, full_name: f.full_name, job_title: f.job_title, department: f.department, period: f.period,
    satisfaction: f.satisfaction, message: f.message, support_requested: f.support_requested, status: f.status, kpi: await kpiOf(sql, f.employee_id, f.period), history,
    mail_to: mailTo(s, f.email), hr_email: s.hr_notify_email, hr_review_hours: Number(s.hr_review_hours) || 72, portal_url: portalLink(s, 'phan-hoi') });
});
phanHoi.put('/feedback/:id/analysis', async (c) => {
  const id = c.req.param('id'), b = await c.req.json();
  const topic = TOPICS[b.topic] ? b.topic : 'other', summary = text(b.summary, 500), action = text(b.suggested_action, 500) || DEFAULT_ACTION;
  const [f] = await sql`update public.feedback set topic = ${topic}, ai_summary = ${summary || 'AI chưa phân tích được, HR đọc trực tiếp ý kiến của nhân viên.'}, suggested_action = ${action} where feedback_id = ${id} returning status, employee_id, period, satisfaction`;
  if (!f) throw new ApiError(404, `Không tìm thấy phản hồi ${id}.`);
  await log(sql, 'WF3', id, summary ? 'feedback_analyzed' : 'ai_unavailable', summary ? 'success' : 'warning', summary ? `AI phân tích phản hồi của ${f.employee_id}: ${TOPICS[topic]}.` : 'AI chưa phân tích được, chuyển nguyên văn cho HR.', execId(c));
  // Nghiêm trọng khi hài lòng từ 2 trở xuống, hoặc cần HR xem mà KPI tuần dưới 70%; AI không quyết định việc này
  const needs = f.status === 'pending_hr', rate = needs ? (await kpiOf(sql, f.employee_id, f.period)).rate : null;
  return c.json({ ok: true, needs_hr: needs, urgent: needs && (f.satisfaction <= 2 || (rate !== null && rate < 70)), meeting_on: nextWorkday(), topic, topic_label: TOPICS[topic], summary, suggested_action: action, sentiment: text(b.sentiment, 40) });
});
phanHoi.get('/support-actions/:id', async (c) => {
  const s = await getSettings();
  const [a] = await sql`select a.action_id, a.title, a.due_on, a.feedback_id, a.note, a.status from public.support_actions a where action_id = ${c.req.param('id')}`;
  if (!a) throw new ApiError(404, 'Không tìm thấy việc hỗ trợ.');
  const f = await feedbackOf(sql, a.feedback_id);
  return c.json({ ok: true, ...a, employee_id: f.employee_id, full_name: f.full_name, job_title: f.job_title, period: f.period, message: f.message, summary: f.ai_summary || '', topic_label: TOPICS[f.topic],
    mail_to: mailTo(s, f.email), hr_email: s.hr_notify_email, portal_url: portalLink(s, 'phan-hoi'),
    follow_up_on: nextWorkday(addDays(a.due_on || todayVN(), 6)), drive_folder_id: text(s.proof_drive_folder_id, 100) || 'root' }); // hỏi lại sau hạn một tuần
});
phanHoi.post('/support-actions/:id/calendar', async (c) => {
  const id = c.req.param('id'), url = text((await c.req.json()).calendar_url, 500);
  if (/^https:\/\//.test(url)) await sql`update public.support_actions set note = concat_ws(E'\n', note, 'Lịch theo dõi: ' || ${url}::text) where action_id = ${id} and coalesce(note, '') not like '%Lịch theo dõi:%'`;
  return c.json({ ok: true });
});

// ================= Trang gửi phản hồi của nhân viên =================
export const publicPhanHoi = new Hono();
publicPhanHoi.get('/feedback', async (c) => {
  const id = text(c.req.query('t'), 20), period = text(c.req.query('p'), 10);
  await checkLink(await getSettings(), `phan-hoi|${id}|${period}`, text(c.req.query('k'), 64));
  const [e] = await sql`select full_name, exists (select 1 from public.feedback f where f.employee_id = e.employee_id and f.period = ${period}) as sent from public.employees e where employee_id = ${id}`;
  if (!e) throw new ApiError(404, 'Không tìm thấy nhân viên.');
  return c.json({ ok: true, full_name: e.full_name, period, sent: e.sent });
});
publicPhanHoi.post('/feedback', async (c) => {
  const b = await c.req.json(), id = text(b.t, 20), period = text(b.p, 10);
  await checkLink(await getSettings(), `phan-hoi|${id}|${period}`, text(b.k, 64));
  const stars = Number(b.satisfaction), message = text(b.message, 2000), support = b.support === true;
  if (![1, 2, 3, 4, 5].includes(stars)) throw new ApiError(400, 'Bạn chọn mức độ hài lòng từ 1 đến 5.');
  if (message.length < 5) throw new ApiError(400, 'Bạn viết vài câu về tuần làm việc giúp HR.');
  await inTx('system', async (tx) => {
    const [e] = await tx`select full_name from public.employees where employee_id = ${id} and employment_status <> 'resigned' for update`;
    if (!e) throw new ApiError(404, 'Không tìm thấy nhân viên.');
    const [sent] = await tx`select 1 from public.feedback where employee_id = ${id} and period = ${period}`;
    if (sent) throw new ApiError(409, 'Bạn đã gửi phản hồi cho tuần này rồi.');
    // Xin hỗ trợ hoặc hài lòng từ 3 trở xuống thì cần HR xem; quy tắc này không phụ thuộc vào AI
    const [f] = await tx`insert into public.feedback (employee_id, period, submitted_on, satisfaction, message, support_requested, status)
                         values (${id}, ${period}, ${todayVN()}, ${stars}, ${message}, ${support}, ${support || stars <= 3 ? 'pending_hr' : 'reviewed'}) returning feedback_id`;
    await emit(tx, 'feedback.submitted', f.feedback_id);
    await log(tx, 'WF3', f.feedback_id, 'feedback_received', 'info', `${e.full_name} gửi phản hồi tuần ${period}, hài lòng ${stars}/5.`);
  });
  return c.json({ ok: true, message: 'Cảm ơn bạn. Phòng Nhân sự đã nhận được phản hồi.' }, 201);
});

// ================= Cổng HR =================
export const hrPhanHoi = new Hono();
hrPhanHoi.post('/feedback/:id/decision', async (c) => {
  const id = c.req.param('id'), b = await c.req.json(), note = text(b.note, 2000), approve = b.decision === 'approve';
  if (!approve && b.decision !== 'decline') throw new ApiError(400, 'Quyết định không hợp lệ.');
  const message = await inTx('hr', async (tx) => {
    const [f] = await tx`update public.feedback set status = ${approve ? 'action_open' : 'declined'} where feedback_id = ${id} and status = 'pending_hr' returning *`;
    if (!f) throw new ApiError(409, 'Phản hồi này không còn chờ duyệt.');
    if (!approve) { await log(tx, 'WF3', id, 'hr_declined', 'info', `HR không tạo việc hỗ trợ.${note ? ' ' + note : ''}`); return 'Đã ghi nhận, không tạo việc hỗ trợ.'; }
    const [a] = await tx`insert into public.support_actions (employee_id, feedback_id, title, owner_role, due_on, status, note)
                         values (${f.employee_id}, ${id}, ${f.suggested_action || DEFAULT_ACTION}, 'hr', ${addDays(todayVN(), 3)}, 'in_progress', ${note || null}) returning action_id`;
    await emit(tx, 'feedback.approved', id, { action_id: a.action_id });
    return `Đã tạo việc hỗ trợ ${a.action_id}. Nhân viên sẽ nhận email trong ít phút.`;
  });
  return c.json({ ok: true, message });
});
