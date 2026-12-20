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
