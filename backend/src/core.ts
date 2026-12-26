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
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (v: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));

// Ứng dụng gọi bằng API key: mỗi key chỉ dùng được cho một nhóm đường dẫn (n8n hoặc gemini), database chỉ giữ bản băm
export async function checkKey(key: string, scope: 'n8n' | 'gemini') {
  if (key.length < 20) return false;
  const [client] = await sql`update public.api_clients set last_used_at = now() where key_hash = ${await sha256(key)} and scope = ${scope} and active returning client_id`;
  return Boolean(client);
}
export async function n8nOnly(c: Context, next: Next) {
  if (!await checkKey(c.req.header('x-api-key') || '', 'n8n')) throw new ApiError(401, 'API key không đúng hoặc đã bị khoá.');
  await next();
}

// ---------- link có chữ ký cho ứng viên và nhân viên (không cần tài khoản) ----------
export async function sign(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))).slice(0, 32);
}
export async function publicLink(s: Row, page: string, params: Record<string, string>, scope: string) {
  const q = new URLSearchParams({ ...params, k: await sign(s.link_secret, scope) });
  return `${String(s.portal_url || '').replace(/\/+$/, '')}/#/${page}?${q}`;
}
// Khoá ký dùng nội bộ (link mở tệp, vé trợ lý HR): nằm trong biến môi trường, không vào database, khác với link_secret của link trong email
export const INTERNAL = { link_secret: Deno.env.get('SIGN_SECRET') || '' };
if (INTERNAL.link_secret.length < 32) throw new Error('Thiếu SIGN_SECRET (ít nhất 32 ký tự).');
export const portalLink = (s: Row, path: string) => `${String(s.portal_url || '').replace(/\/+$/, '')}/#/${path}`;
export async function checkLink(s: Row, scope: string, k: string) {
  const good = await sign(s.link_secret, scope);
  let diff = good.length ^ k.length;
  for (let i = 0; i < good.length; i++) diff |= good.charCodeAt(i) ^ (k.charCodeAt(i) || 0);
  if (diff) throw new ApiError(403, 'Đường dẫn không hợp lệ hoặc đã được thay bằng thư mới hơn.');
}
