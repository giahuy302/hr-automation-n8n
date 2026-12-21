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
