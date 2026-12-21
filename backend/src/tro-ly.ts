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
