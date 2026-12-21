// Đăng nhập cổng HR: kiểm tra mật khẩu bcrypt trong bảng hr_users, cấp mã phiên ngẫu nhiên, đăng xuất là huỷ mã.
import { type Context, Hono, type Next } from 'npm:hono@4.6.14';
import { ApiError, sha256, sql, text } from './core.ts';

const DAYS = 7; // phiên hết hạn sau 7 ngày
const MAX_FAILS = 10, WAIT = 5 * 60_000; // sai 10 lần liên tiếp từ cùng một nơi thì chờ 5 phút
const fails = new Map<string, { count: number; until: number }>();

const tokenOf = (c: Context) => /^bearer\s+(\S+)$/i.exec(c.req.header('authorization') || '')?.[1] || '';

export const auth = new Hono<{ Variables: { email: string } }>();

auth.post('/login', async (c) => {
  const b = await c.req.json().catch(() => ({})), email = text(b.email, 254).toLowerCase(), password = String(b.password ?? '');
  if (!email || !password || password.length > 200) throw new ApiError(400, 'Nhập tài khoản và mật khẩu.');
  const who = `${(c.req.header('x-forwarded-for') || '').split(',').at(-1)!.trim()}|${email}`, now = Date.now(), f = fails.get(who);
  if (f && f.count >= MAX_FAILS && f.until > now) throw new ApiError(429, 'Bạn nhập sai quá nhiều lần. Chờ 5 phút rồi thử lại.');
  // Không có tài khoản vẫn băm một lần, để thời gian trả lời không lộ email nào có thật
  const [u] = await sql`select u.email, public.crypt(${password}, coalesce(u.password_hash, public.gen_salt('bf', 10))) = u.password_hash as ok
                          from (select 1) one left join public.hr_users u on u.email = ${email} and u.active`;
  if (!u.ok) {
    if (fails.size > 5000) fails.clear();
    fails.set(who, { count: (f && f.until > now ? f.count : 0) + 1, until: now + WAIT });
    throw new ApiError(401, 'Sai tài khoản hoặc mật khẩu.');
  }
  fails.delete(who);
  const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  const hash = await sha256(token);
  const [s] = await sql`insert into public.hr_sessions (token_hash, email, expires_at) values (${hash}, ${email}, now() + ${DAYS} * interval '1 day') returning expires_at`;
  await sql`delete from public.hr_sessions where expires_at < now()`;
  await sql`update public.hr_users set last_login_at = now() where email = ${email}`;
  return c.json({ ok: true, token, email, expires_at: s.expires_at });
});

auth.post('/logout', async (c) => {
  const token = tokenOf(c);
  if (token) await sql`delete from public.hr_sessions where token_hash = ${await sha256(token)}`;
  return c.json({ ok: true });
});

// Mọi đường dẫn /hr/* đi qua đây: mã phiên còn hạn và tài khoản còn hoạt động
export async function hrOnly(c: Context, next: Next) {
  const token = tokenOf(c);
  if (!token) throw new ApiError(401, 'Bạn cần đăng nhập.');
  const [s] = await sql`select u.email from public.hr_sessions s join public.hr_users u using (email)
                         where s.token_hash = ${await sha256(token)} and s.expires_at > now() and u.active`;
  if (!s) throw new ApiError(401, 'Phiên đăng nhập đã hết hạn. Đăng nhập lại rồi thử tiếp.');
  c.set('email', s.email);
  await next();
}

auth.get('/me', hrOnly, (c) => c.json({ ok: true, email: c.get('email') }));
