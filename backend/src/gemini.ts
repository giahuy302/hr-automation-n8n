// Cổng gọi Gemini cho n8n: key này hết lượt hoặc hỏng thì thử key kế tiếp.
// Key thật nằm trong tệp .env (máy cá nhân) hoặc .env.gemini (máy chủ), biến GEMINI_KEY_1..3; không nằm trong mã nguồn, database hay n8n.
// n8n dùng mật khẩu riêng ở ô API Key của credential; database chỉ giữ bản băm (api_clients, scope gemini).
import { Hono } from 'npm:hono@4.6.14';
import { checkKey } from './core.ts';

const GOOGLE = Deno.env.get('GEMINI_BASE') || 'https://generativelanguage.googleapis.com';
const REST = 60_000; // key hết lượt được nghỉ một phút
const resting = new Map<string, number>(); // "số key|mô hình" -> lúc dùng lại được

const keys = () => [1, 2, 3].map((n) => ({ n, value: (Deno.env.get(`GEMINI_KEY_${n}`) || '').trim() })).filter((k) => k.value);
// Trả lỗi đúng khuôn của Google để node Gemini trong n8n hiểu được
const fail = (code: number, status: string, message: string) => Response.json({ error: { code, message, status } }, { status: code });

export const gemini = new Hono();
gemini.all('/*', async (c) => {
  const url = new URL(c.req.url);
  if (!await checkKey(c.req.header('x-goog-api-key') || url.searchParams.get('key') || '', 'gemini')) return fail(401, 'UNAUTHENTICATED', 'Mật khẩu cổng Gemini không đúng.');
  const path = url.pathname.slice(url.pathname.indexOf('/gemini/') + 7);
  // Chỉ mở đúng hai việc: xem danh sách mô hình và sinh nội dung
  const method = c.req.method, model = path.match(/^\/v1beta\/models\/([\w.-]+):(generateContent|streamGenerateContent|countTokens)$/)?.[1];
  if (!(method === 'POST' && model) && !(method === 'GET' && /^\/v1beta\/models(\/[\w.-]+)?$/.test(path))) return fail(404, 'NOT_FOUND', 'Cổng này không hỗ trợ đường dẫn đó.');
  const list = keys();
  if (!list.length) return fail(503, 'UNAVAILABLE', 'Chưa có key Gemini. Điền GEMINI_KEY_1 vào tệp .env rồi chạy lại docker compose up -d --build.');

  url.searchParams.delete('key');
  const body = method === 'POST' ? await c.req.arrayBuffer() : undefined;
  const id = (n: number) => `${n}|${model || ''}`;
  const ready = list.filter((k) => (resting.get(id(k.n)) || 0) <= Date.now());
  let last: Response | null = null;
  for (const k of ready.length ? ready : list) { // mọi key đều đang nghỉ thì vẫn thử, để Google trả lời thật
    let r: Response;
    try { r = await fetch(`${GOOGLE}${path}${url.search}`, { method, headers: { 'content-type': 'application/json', 'x-goog-api-key': k.value }, body }); }
    catch { return fail(502, 'UNAVAILABLE', 'Chưa gọi được Gemini.'); }
    const headers = { 'content-type': r.headers.get('content-type') || 'application/json', 'x-gemini-key': String(k.n) };
    if (r.ok) return new Response(r.body, { status: r.status, headers });
    const text = await r.text();
    last = new Response(text, { status: r.status, headers });
    const badKey = [401, 402, 403].includes(r.status) || (r.status === 400 && /API_KEY_INVALID|API key not valid/i.test(text));
    if (r.status !== 429 && !badKey) return last; // lỗi do nội dung hoặc do Google: đổi key không giúp được
    resting.set(id(k.n), Date.now() + (badKey ? 10 * REST : REST)); // key hỏng hoặc hết tiền thì nghỉ lâu hơn
    console.warn(`Key ${k.n} không dùng được (${r.status}), chuyển key kế tiếp.`);
  }
  return last!;
});
