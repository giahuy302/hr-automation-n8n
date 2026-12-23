// Backend HR Automation (Deno, TypeScript + Hono), chạy trong Docker trên máy chủ của nhóm.
// Chỉ backend này đụng vào database. Các nhóm đường dẫn:
//   /auth/*    đăng nhập, đăng xuất
//   /public/*  ứng viên và nhân viên (trang ứng tuyển, link có chữ ký trong email)
//   /hr/*      cổng HR (phiên đăng nhập + quyền HR)
//   /files/*   mở tệp bằng link có chữ ký và hạn dùng
//   /n8n/*     n8n (API key trong header x-api-key), không mở ra Internet
//   /gemini/*  n8n gọi Gemini, tự đổi key khi hết lượt, không mở ra Internet
import { Hono } from 'npm:hono@4.6.14';
import { cors } from 'npm:hono@4.6.14/cors';
import { ApiError, execId, getSettings, log, n8nOnly, sql, text } from './core.ts';
import { auth, hrOnly } from './dang-nhap.ts';
import { files } from './kho-tep.ts';
import { gemini } from './gemini.ts';
import { events } from './events.ts';
import { hrTuyenDung, publicTuyenDung, tuyenDung } from './tuyen-dung.ts';
import { hrOnboarding, onboarding, publicOnboarding } from './onboarding.ts';
import { hrPhanHoi, phanHoi, publicPhanHoi } from './phan-hoi.ts';
import { hrData } from './cong-hr.ts';
import { soTay } from './so-tay.ts';
import { hrTroLy, troLy } from './tro-ly.ts';

const app = new Hono().basePath('/api');
app.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type'], maxAge: 86400 }));

app.onError((e, c) => {
  if (e instanceof ApiError) return c.json({ ok: false, message: e.message }, e.status);
  // deno-lint-ignore no-explicit-any
  const code = (e as any).code;
  if (code === 'P0001') return c.json({ ok: false, message: e.message }, 400); // lỗi nghiệp vụ do hàm SQL báo
  if (code === '23505') return c.json({ ok: false, message: 'Dữ liệu này đã có trong hệ thống.' }, 409);
  console.error(c.req.method, c.req.path, e);
  return c.json({ ok: false, message: 'Hệ thống gặp lỗi. Thử lại sau ít phút.' }, 500);
});
app.notFound((c) => c.json({ ok: false, message: 'Không có đường dẫn này.' }, 404));

app.get('/health', async (c) => { await sql`select 1`; return c.json({ ok: true, service: 'hr-api' }); });

app.route('/auth', auth);
app.route('/files', files);
app.route('/gemini', gemini);
app.use('/hr/*', hrOnly);
app.use('/n8n/*', n8nOnly);
app.route('/public', publicTuyenDung);
app.route('/public', publicOnboarding);
app.route('/public', publicPhanHoi);
app.route('/hr', hrData);
app.route('/hr', hrTuyenDung);
app.route('/hr', hrOnboarding);
app.route('/hr', hrPhanHoi);
app.route('/hr', hrTroLy);
app.route('/n8n/events', events);
app.route('/n8n', tuyenDung);
app.route('/n8n', onboarding);
app.route('/n8n', phanHoi);
app.route('/n8n', soTay);
app.route('/n8n', troLy);

// Lỗi của mọi luồng n8n ghi về một chỗ
app.post('/n8n/logs', async (c) => {
  const b = await c.req.json();
  const wf = ['WF1', 'WF2', 'WF3'].includes(b.workflow) ? b.workflow : 'system';
  const level = ['info', 'success', 'waiting', 'skipped', 'warning', 'error'].includes(b.level) ? b.level : 'info';
  const message = text(b.message, 2000), event = text(b.event, 80) || 'n8n';
  // Cùng một lỗi lặp lại trong 30 phút thì chỉ gửi thư báo một lần
  const [old] = await sql`select 1 from public.automation_logs where workflow = ${wf} and event = ${event} and message = ${message} and logged_at > now() - interval '30 minutes' limit 1`;
  await log(sql, wf, text(b.entity_id, 40) || null, event, level, message, text(b.execution_id, 40) || execId(c));
  return c.json({ ok: true, notify: !old, hr_email: (await getSettings()).hr_notify_email });
});

Deno.serve({ port: Number(Deno.env.get('PORT')) || 8000 }, app.fetch);
