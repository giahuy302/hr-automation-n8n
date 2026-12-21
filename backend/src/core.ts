// Phần dùng chung của backend: kết nối database, API key của n8n, hàng đợi việc cho n8n, link có chữ ký.
import postgres from 'npm:postgres@3.4.5';
import type { Context, Next } from 'npm:hono@4.6.14';

export const sql = postgres(Deno.env.get('DATABASE_URL')!, {
  max: 10, idle_timeout: 60, connect_timeout: 10,
  types: { date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x } }, // giữ ngày dạng YYYY-MM-DD
});
// deno-lint-ignore no-explicit-any
export type Tx = any;
// deno-lint-ignore no-explicit-any
export type Row = Record<string, any>;

export class ApiError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 502, message: string) { super(message); }
}

// ---------- tiện ích ----------
export const text = (v: unknown, max = 4000) => String(v ?? '').trim().slice(0, max);
export const isEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && v.length <= 254;
export const todayVN = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const diffDays = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
export function nextWorkday(day = todayVN()) { // ngày làm việc kế tiếp, bỏ qua thứ Bảy và Chủ nhật
  do day = addDays(day, 1); while ([0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay()));
  return day;
}
export function weekVN(day = todayVN()) { // tuần ISO, ví dụ 2026-W52
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y = d.getUTCFullYear();
  return `${y}-W${String(Math.ceil(((d.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7)).padStart(2, '0')}`;
}

export async function getSettings(tx: Tx = sql): Promise<Row> {
  const [r] = await tx`select jsonb_object_agg(key, value) as s from public.app_settings`;
  return r.s || {};
}
// Đồ án chạy thử: thư gửi nhân viên có thể chuyển hướng về một hộp thư demo.
export const mailTo = (s: Row, email: string) => (s.wf2_send_to_real_email === false ? (s.demo_email || s.hr_notify_email) : email);

// Mở transaction, ghi rõ ai là người làm để lịch sử trạng thái lưu đúng (system, hr, candidate).
export const inTx = <T>(actor: 'system' | 'hr' | 'candidate', fn: (tx: Tx) => Promise<T>): Promise<T> =>
  sql.begin(async (tx: Tx) => { await tx`select set_config('app.actor', ${actor}, true)`; return await fn(tx); }) as Promise<T>;

// ---------- hàng đợi việc cho n8n và nhật ký ----------
export const FLOW_OF: Record<string, 'WF1' | 'WF2' | 'WF3'> = {
  'application.received': 'WF1', 'candidate.invited': 'WF1', 'interview.slot_chosen': 'WF1', 'candidate.notice': 'WF1',
  'candidate.hired': 'WF2', 'onboarding.remind': 'WF2', 'task.submitted': 'WF2', 'task.reviewed': 'WF2',
  'feedback.submitted': 'WF3', 'feedback.approved': 'WF3',
};
export async function emit(tx: Tx, type: keyof typeof FLOW_OF, entity: string, payload: Row = {}) {
  await tx`insert into public.outbox_events (type, entity_id, payload) values (${type}, ${entity}, ${tx.json(payload)})`;
}
export async function log(tx: Tx, workflow: 'WF1' | 'WF2' | 'WF3' | 'system', entity: string | null, event: string,
  level: 'info' | 'success' | 'waiting' | 'skipped' | 'warning' | 'error', message: string, exec: string | null = null) {
  await tx`insert into public.automation_logs (workflow, entity_id, event, level, message, n8n_execution_id)
           values (${workflow}, ${entity}, ${event}, ${level}, ${message.slice(0, 2000)}, ${exec})`;
}
export const execId = (c: Context) => text(c.req.header('x-execution-id'), 40) || null;

// ---------- xác thực ----------
