// Kiểm thử backend từ đầu đến cuối, bài kiểm thử đóng vai ứng viên, HR, nhân viên và n8n.
import { assert, assertEquals, assertMatch } from 'jsr:@std/assert@1';
import postgres from 'npm:postgres@3.4.5';
const API = 'http://localhost:8000/api', KEY = 'khoa-thu-nghiem-chi-dung-khi-test';
type Any = any; // deno-lint-ignore no-explicit-any
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Any> => {
  const form = body instanceof FormData;
  const r = await fetch(API + path, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...headers }, body: form ? body : body ? JSON.stringify(body) : undefined });
  const json = await r.json();
  return { ...json, state_of: json.status, status: r.status }; // status là mã HTTP, state_of là trạng thái hồ sơ
};
const n8n = (m: string, p: string, b?: unknown) => call(m, '/n8n' + p, b, { 'x-api-key': KEY, 'x-execution-id': '1' });
const login = (email: string, password: string) => call('POST', '/auth/login', { email, password });
const TOKEN = (await login('HR@example.com', 'mat-khau-thu')).token;
const bearer = (token: string) => ({ authorization: 'Bearer ' + token });
const hr = (m: string, p: string, b?: unknown) => call(m, '/hr' + p, b, bearer(TOKEN));
const queue = async (type: string, entity: string): Promise<Any> => { // nhận hết việc, trả về đúng việc đang chờ
  const { events } = await n8n('POST', '/events/claim', { limit: 20 });
  for (const e of events) await n8n('POST', `/events/${e.event_id}/done`);
  const e = events.find((x: Any) => x.type === type && x.entity_id === entity);
  assert(e, `Thiếu việc ${type} ${entity}: ${JSON.stringify(events)}`);
  return e;
};
const params = (url: string) => Object.fromEntries(new URLSearchParams(url.split('?')[1]));
const cv = (name = 'cv.pdf', content = '%PDF-1.4 thử') => new File([content], name, { type: 'application/pdf' });
const apply = (over: Record<string, string | File> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ full_name: 'Nguyễn Thử', email: 'thu@example.com', job_id: 'JOB-002', consent: 'true', cv: cv(), ...over })) f.append(k, v);
  return call('POST', '/public/applications', f);
};
const workday = (day: string) => day > new Date().toISOString().slice(0, 10) && ![0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay());
let can = '', emp = '';

Deno.test('chặn người không có quyền', async () => {
  assertEquals((await call('POST', '/n8n/events/claim')).status, 401);
  assertEquals((await call('POST', '/n8n/events/claim', {}, { 'x-api-key': 'sai-khoa-sai-khoa-sai-khoa' })).status, 401);
  assertEquals((await call('POST', '/n8n/events/claim', {}, bearer(TOKEN))).status, 401);
  assertEquals((await call('GET', '/hr/data')).status, 401);
  assertEquals((await call('GET', '/hr/data', undefined, bearer('ma-phien-bay-dat'))).status, 401);
  assertEquals((await call('POST', '/n8n/events/claim', {}, { 'x-api-key': 'khoa-gemini-chi-dung-khi-test' })).status, 401); // key của việc khác
  assertEquals((await call('GET', '/hr/data', undefined, { 'x-api-key': KEY })).status, 401);
  assertEquals((await call('GET', '/public/schedule?t=CAN-0001&k=bay')).status, 403);
});
Deno.test('đăng nhập, đăng xuất', async () => {
  assertEquals((await login('hr@example.com', 'sai')).status, 401);
  assertEquals((await login('khong-co@example.com', 'mat-khau-thu')).status, 401);
  assertEquals((await login('nghi@example.com', 'mat-khau-thu')).status, 401); // tài khoản đã khoá
  assertEquals((await login('hr@example.com', '')).status, 400);
  const { token, email } = await login('hr@example.com', 'mat-khau-thu');
  assertEquals([email, (await call('GET', '/auth/me', undefined, bearer(token))).email], ['hr@example.com', 'hr@example.com']);
  await call('POST', '/auth/logout', {}, bearer(token));
  assertEquals((await call('GET', '/auth/me', undefined, bearer(token))).status, 401);
  assertEquals((await hr('GET', '/version')).status, 200); // phiên khác không bị ảnh hưởng
  for (let i = 0; i < 10; i++) await login('do-mat-khau@example.com', 'sai' + i);
  assertEquals((await login('do-mat-khau@example.com', 'sai')).status, 429);
});
Deno.test('kiểm tra hồ sơ nộp vào', async () => {
  assert((await call('GET', '/public/jobs')).jobs.length >= 1);
  assertEquals((await apply({ email: 'sai' })).status, 400);
  assertEquals((await apply({ consent: '' })).status, 400);
  assertEquals((await apply({ cv: cv('cv.pdf', 'không phải pdf') })).status, 400);
  assertEquals((await apply({ job_id: 'JOB-999' })).status, 409);
  const r = await apply(); assertEquals(r.status, 201, r.message); can = r.candidate_id;
  assertEquals((await apply({ email: 'THU@example.com' })).status, 409); // nộp trùng
});
Deno.test('AI chấm điểm, trích dẫn bịa không được tính', async () => {
  await queue('application.received', can);
  const x = await n8n('GET', `/candidates/${can}`);
  assertEquals(x.rubric.reduce((n: number, r: Any) => n + r.max_points, 0), 100);
  const file = await fetch(x.cv.url); assertMatch(await file.text(), /^%PDF/);
  assertEquals([file.headers.get('content-type'), file.headers.get('x-content-type-options')], ['application/pdf', 'nosniff']);
  const open = async (u: string) => { const r = await fetch(u); await r.body?.cancel(); return r.status; };
  const u = new URL(x.cv.url);
  assertEquals(await open(x.cv.url.replace(/until=\d+/, 'until=99999999999999')), 403); // tự kéo dài hạn
  assertEquals(await open(x.cv.url.replace(can, 'CAN-0001')), 403); // đổi sang tệp người khác
  assertEquals(await open(`${u.origin}/api/files/cv/..%2f..%2fetc%2fpasswd?until=99999999999999&k=x`), 404);
  const ai = { readable: true, summary: 'Có kinh nghiệm.', cv_text: 'Ba năm làm React và JavaScript tại công ty X', skills_to_verify: ['Kiểm thử'],
    criteria: x.rubric.map((r: Any, i: number) => ({ criterion_id: r.id, level: i < 2 ? 2 : 0, evidence_quote: i === 0 ? 'React và JavaScript' : i === 1 ? 'chứng chỉ bịa đặt' : '', reason: '', question: 'Hỏi ' + i })) };
  const r = await n8n('PUT', `/candidates/${can}/analysis`, { ai: { content: { parts: [{ text: '```json\n' + JSON.stringify(ai).replace('kinh nghiệm', 'kinh nghi\\u1eệm') + '\n```' }] } }, cv_url: 'https://drive.google.com/x', model: 'thu' });
  assertEquals(r.score, x.rubric[0].max_points, r.message);
  assertEquals(r.summary, 'Có kinh nghiệm.');
  assertEquals(r.criteria[1].verified, false);
  assertEquals(r.book_review, false); // điểm thấp thì không đặt lịch
  assertEquals((await n8n('GET', `/candidates/${can}`)).state_of, 'awaiting_hr');
});
Deno.test('AI lỗi thì hồ sơ vẫn sang HR', async () => {
  const { candidate_id } = await apply({ email: 'ailoi@example.com' });
  await queue('application.received', candidate_id);
  const r = await n8n('PUT', `/candidates/${candidate_id}/analysis`, { ai: { error: 'quá tải' } });
  assertEquals([r.score, r.priority], [null, 'CẦN ĐỌC CV']);
  assertEquals((await hr('POST', `/candidates/${candidate_id}/decision`, { decision: 'hold' })).status, 200);
});
Deno.test('mời, ứng viên chọn giờ, tạo lịch, huỷ', async () => {
  assertEquals((await hr('POST', `/candidates/${can}/hire`, {})).status, 409); // không được nhảy cóc
  const d = await hr('POST', `/candidates/${can}/decision`, { decision: 'invite', note: 'Hồ sơ tốt' }); assertEquals(d.status, 200, d.message);
  assertEquals((await hr('POST', `/candidates/${can}/decision`, { decision: 'invite' })).status, 409); // bấm hai lần
  await queue('candidate.invited', can);
  const free = await n8n('POST', `/candidates/${can}/invitation`, { busy: [] });
  assert(free.send && free.slots.length === 6);
  const q = params(free.choose_url), page = await call('GET', `/public/schedule?t=${q.t}&k=${q.k}`);
  assertEquals([page.state, page.slots.length], ['open', 6]);
  assertEquals((await call('POST', '/public/schedule', { ...q, choice: '2020-01-01T00:00:00.000Z' })).status, 400);
  assertEquals((await call('POST', '/public/schedule', { ...q, choice: page.slots[1].start })).status, 200);
  assertEquals((await call('POST', '/public/schedule', { ...q, choice: page.slots[2].start })).status, 409);
  await queue('interview.slot_chosen', can);
  assertEquals(new Date((await n8n('GET', `/candidates/${can}`)).slot.start).toISOString(), page.slots[1].start);
  const book = () => n8n('POST', `/candidates/${can}/interview`, { calendar_event_id: 'evt1', meet_url: 'https://meet.google.com/x' });
  assertEquals((await book()).booked, true); assertEquals((await book()).booked, true); // gọi lại không tạo lịch thứ hai
  const { data } = await hr('GET', '/data');
  assertEquals(data.interviews.filter((i: Any) => i.candidate_id === can).length, 1);
  assert(!JSON.stringify(data.settings).includes('link_secret'));
});
Deno.test('khung giờ bận bị loại, hết giờ thì báo HR', async () => {
  const { candidate_id: id } = await apply({ email: 'ban@example.com' });
  await queue('application.received', id);
  await n8n('PUT', `/candidates/${id}/analysis`, { ai: null });
  await hr('POST', `/candidates/${id}/decision`, { decision: 'invite' }); await queue('candidate.invited', id);
  const r = await n8n('POST', `/candidates/${id}/invitation`, { busy: [{ start: '2020-01-01T00:00:00Z', end: '2099-01-01T00:00:00Z' }] });
  assertEquals(r.send, false);
  assertEquals((await queue('candidate.notice', id)).payload.kind, 'no_slots');
  assertEquals((await hr('POST', `/candidates/${id}/decision`, { decision: 'reject' })).status, 200);
  assertEquals((await queue('candidate.notice', id)).payload.kind, 'rejected');
});
