// Trợ lý HR: AI tra cứu và soạn sẵn việc. Không đường dẫn nào ở đây ghi dữ liệu nghiệp vụ;
// người HR bấm nút trên cổng thì cổng mới gọi /hr/* để lưu, bằng chính phiên đăng nhập của họ.
import { Hono } from 'npm:hono@4.6.14';
import { ApiError, checkLink, diffDays, INTERNAL, type Row, sign, sql, text, todayVN, weekVN } from './core.ts';

const scope = (email: string, until: number) => `tro-ly|${email}|${until}`;

// ================= Cổng HR: cấp vé 30 phút để nói chuyện với trợ lý =================
export const hrTroLy = new Hono<{ Variables: { email: string } }>();
hrTroLy.post('/assistant/ticket', async (c) => {
  const email = c.get('email'), until = Date.now() + 30 * 60000;
  return c.json({ ok: true, ticket: { email, until, k: await sign(INTERNAL.link_secret, scope(email, until)) } });
});

// ================= Dành cho n8n =================
export const troLy = new Hono();

troLy.post('/assistant/open', async (c) => {
  const t = ((await c.req.json()).ticket || {}) as Row, email = text(t.email, 254), until = Number(t.until) || 0;
  await checkLink(INTERNAL, scope(email, until), text(t.k, 64));
  const [user] = await sql`select 1 from public.hr_users where email = ${email} and active`;
  if (until < Date.now() || !user) throw new ApiError(403, 'Phiên trợ lý đã hết hạn.');
  const today = todayVN(), day = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'][new Date(today + 'T00:00:00Z').getUTCDay()];
  return c.json({ ok: true, email, today: `${day}, ngày ${today.split('-').reverse().join('/')}`, period: weekVN() });
});

// So tên không phân biệt dấu và hoa thường: "vu hai yen" khớp "Vũ Hải Yến"
const fold = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();

async function people(): Promise<Row[]> {
  return await sql`select e.employee_id, e.full_name, e.employment_status, e.job_id, j.title as job_title, j.department from public.employees e join public.jobs j using (job_id)
                    where e.employment_status <> 'resigned' order by e.employee_id`;
}
// Bộ chỉ tiêu của một người: số gần nhất của chính họ, chưa có thì lấy theo đồng nghiệp cùng vị trí
async function metricsOf(e: Row): Promise<Row[]> {
  return await sql`select distinct on (k.metric) k.metric, k.unit, k.target::float as target from public.kpi_records k join public.employees x using (employee_id)
                    where x.job_id = ${e.job_id} order by k.metric, (k.employee_id = ${e.employee_id}) desc, k.period desc`;
}

troLy.get('/assistant/employees', async (c) => {
  const q = fold(text(c.req.query('q'), 100)), words = q.split(' ').filter(Boolean), all = await people();
  if (!words.length) return c.json({ ok: true, found: 0, note: 'Chưa có tên nhân viên, hãy hỏi lại HR.' });
  const has = (e: Row, w: string) => fold(e.full_name).split(' ').includes(w);
  let hits = all.filter((e) => fold(e.employee_id) === q);
  if (!hits.length) hits = all.filter((e) => words.every((w) => has(e, w)));
  if (!hits.length) {
    const near = all.map((e) => ({ e, n: words.filter((w) => has(e, w)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 5);
    return c.json({ ok: true, found: 0, note: 'Không có nhân viên nào khớp đủ tên này. Đừng tự chọn người gần giống, hãy hỏi lại HR.', similar: near.map((x) => `${x.e.full_name} (${x.e.employee_id}, ${x.e.job_title})`) });
  }
  const list = await Promise.all(hits.slice(0, 5).map(async (e) => {
    const [t] = await sql`select count(*) filter (where status not in ('done', 'submitted'))::int as open, count(*) filter (where status not in ('done', 'submitted') and due_date < ${todayVN()})::int as late
                            from public.onboarding_tasks where employee_id = ${e.employee_id}`;
    const kpi = await sql`select period, metric, actual::float as actual, target::float as target, unit from public.kpi_records where employee_id = ${e.employee_id} order by period desc, metric limit 6`;
    return { employee_id: e.employee_id, full_name: e.full_name, job_title: e.job_title, department: e.department, status: e.employment_status === 'official' ? 'chính thức' : 'thử việc',
      metrics: await metricsOf(e), recent_kpi: kpi, onboarding_open: t.open, onboarding_late: t.late };
  }));
  return c.json({ ok: true, found: hits.length, ...(hits.length > 1 ? { note: 'Có nhiều người khớp. Hãy hỏi HR là người nào, không tự chọn.' } : {}), employees: list });
});

// Tình hình chung: việc đang chờ HR và việc trễ
troLy.get('/assistant/overview', async (c) => {
  const today = todayVN();
  const candidates = await sql`select c.candidate_id, c.full_name, j.title as job_title, (select a.score from public.cv_analyses a where a.candidate_id = c.candidate_id order by a.analyzed_at desc limit 1) as score
                                 from public.candidates c join public.jobs j using (job_id) where c.status in ('awaiting_hr', 'hr_overdue') order by score desc nulls last limit 10`;
  const reports = await sql`select e.full_name, t.task_name from public.onboarding_tasks t join public.employees e using (employee_id) where t.status = 'submitted' order by t.submitted_at limit 10`;
  const feedback = await sql`select e.full_name, f.satisfaction, coalesce(f.ai_summary, '') as summary from public.feedback f join public.employees e using (employee_id) where f.status = 'pending_hr' order by f.satisfaction limit 10`;
  const late = await sql`select e.employee_id, e.full_name, t.task_name, t.owner_role, t.due_date from public.onboarding_tasks t join public.employees e using (employee_id)
                          where e.employment_status <> 'resigned' and t.status not in ('done', 'submitted') and t.due_date < ${today} order by t.due_date limit 15`;
  const role: Record<string, string> = { employee: 'nhân viên', hr: 'HR', it: 'IT', buddy: 'buddy', manager: 'quản lý' };
  return c.json({ ok: true, candidates_waiting_hr: candidates, onboarding_reports_waiting_hr: reports, feedback_waiting_hr: feedback,
    late_onboarding_tasks: late.map((t) => ({ employee_id: t.employee_id, full_name: t.full_name, task_name: t.task_name, responsible: role[t.owner_role], late_days: diffDays(today, t.due_date) })) });
});

// Kiểm tra việc AI soạn rồi trả lại bản nháp để cổng hiện thành thẻ. Chưa ghi gì vào database.
const no = (reason: string) => ({ ok: true, accepted: false, reason });
const num = (v: unknown) => (v === null || v === undefined || v === '' ? NaN : Number(String(v).replace(',', '.')));

troLy.post('/assistant/drafts/kpi', async (c) => {
  const b = await c.req.json(), e = (await people()).find((x) => x.employee_id === text(b.employee_id, 20).toUpperCase());
  if (!e) return c.json(no('Mã nhân viên không đúng. Tìm nhân viên theo tên trước.'));
  const metrics = await metricsOf(e), want = fold(b.metric);
  const exact = metrics.filter((m) => fold(m.metric) === want), near = metrics.filter((m) => want && (fold(m.metric).includes(want) || want.includes(fold(m.metric))));
  const m = exact[0] || (near.length === 1 ? near[0] : null);
  if (!m) return c.json(no(`${e.full_name} (${e.job_title}) không có chỉ tiêu này. Các chỉ tiêu đang dùng: ${metrics.map((x) => `${x.metric} (${x.unit})`).join('; ') || 'chưa có, HR cần nhập lần đầu ở trang KPI'}.`));
  const now = weekVN(), period = text(b.period, 10).toUpperCase() || now;
  if (!/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(period) || period > now) return c.json(no(`Tuần không hợp lệ. Tuần hiện tại là ${now}, không nhập trước cho tuần sau.`));
  const actual = num(b.actual), target = num(b.target) > 0 ? num(b.target) : m.target;
  if (!Number.isFinite(actual) || actual < 0) return c.json(no('Chưa có số đạt được, hãy hỏi lại HR.'));
  const [old] = await sql`select actual::float as actual, target::float as target from public.kpi_records where employee_id = ${e.employee_id} and period = ${period} and metric = ${m.metric}`;
  const rate = Math.round(actual / target * 100), warn = [];
  if (rate > 200) warn.push('Kết quả gấp hơn 2 lần mục tiêu, bạn kiểm tra lại số.');
  if (target !== m.target) warn.push(`Mục tiêu khác mức đang dùng (${m.target} ${m.unit}).`);
  return c.json({ ok: true, accepted: true, draft: { type: 'kpi', employee_id: e.employee_id, full_name: e.full_name, job_title: e.job_title, period, metric: m.metric, unit: m.unit, target, actual, rate, old: old || null, warnings: warn } });
});

troLy.post('/assistant/drafts/reminder', async (c) => {
  const b = await c.req.json(), e = (await people()).find((x) => x.employee_id === text(b.employee_id, 20).toUpperCase());
  if (!e) return c.json(no('Mã nhân viên không đúng. Tìm nhân viên theo tên trước.'));
  const [t] = await sql`select count(*)::int as open, count(*) filter (where due_date < ${todayVN()})::int as late from public.onboarding_tasks where employee_id = ${e.employee_id} and status not in ('done', 'submitted')`;
  if (!t.open) return c.json(no(`${e.full_name} không còn đầu việc onboarding nào cần nhắc.`));
  return c.json({ ok: true, accepted: true, draft: { type: 'reminder', employee_id: e.employee_id, full_name: e.full_name, job_title: e.job_title, open: t.open, late: t.late, warnings: [] } });
});
