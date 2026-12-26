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
Deno.test('nhận việc tạo nhân viên một lần', async () => {
  const m = await hr('POST', '/commands/hr_mark_interviewed', { p_candidate_id: can }); assertEquals(m.status, 200, m.message);
  assertEquals((await hr('POST', `/candidates/${can}/hire`, { note: '' })).status, 200);
  await queue('candidate.hired', can);
  const p = await n8n('GET', `/new-hires/${can}`); assert(p.tasks.length > 0);
  const make = () => n8n('POST', '/employees', { candidate_id: can, extra_course_ids: ['CRS-999', ...p.courses.map((k: Any) => k.course_id)], plan_note: 'Học dần.' });
  const a = await make(), b = await make();
  assertMatch(a.employee_id, /^EMP-/); assertEquals(a.employee_id, b.employee_id); emp = a.employee_id;
  assert(a.trainings.filter((t: Any) => t.source === 'ai_suggested').length <= 2);
  assertEquals([workday(a.welcome_on), a.drive_folder_id], [true, 'root']);
  assertMatch(a.handbook_url, /\/#\/hoi-dap$/); // link trong thư chào mừng
});
Deno.test('nhắc việc, nhân viên nộp, HR duyệt', async () => {
  assertEquals((await hr('POST', `/employees/${emp}/reminder`, {})).status, 200); await queue('onboarding.remind', emp);
  const { reminders, escalations } = await n8n('GET', `/reminders?employee_id=${emp}`);
  assertEquals(escalations.length, 0); // HR nhắc riêng một người thì không gom
  const all = await n8n('GET', '/reminders');
  assert(all.escalations.every((t: Any) => t.late_days > 3) && all.escalations.length === all.reminders.flatMap((x: Any) => x.tasks).filter((t: Any) => t.late_days > 3).length);
  const mine = reminders.find((r: Any) => r.audience === 'employee'); assert(mine, 'Không có việc của nhân viên');
  assertMatch(mine.handbook_url, /\/#\/hoi-dap$/);
  const task = mine.tasks[0], q = params(task.url);
  assertEquals((await n8n('POST', '/reminders/sent', { employee_id: emp, task_ids: [task.task_id] })).updated, 1);
  assertEquals((await call('GET', `/public/task?t=${q.t}&k=${q.k}`)).ok, true);
  const send = (o: Record<string, string | File>) => { const f = new FormData(); for (const [k, v] of Object.entries({ ...q, ...o })) f.append(k, v); return call('POST', '/public/task', f); };
  assertEquals((await send({ result: 'done' })).status, 400); // thiếu bằng chứng
  assertEquals((await send({ result: 'done', link: 'javascript:alert(1)' })).status, 400);
  const s = await send({ result: 'done', note: 'Xong', link: 'https://example.com/kq', files: cv('ket-qua.pdf') }); assertEquals(s.status, 200, s.message);
  await queue('task.submitted', task.task_id);
  const t = await n8n('GET', `/tasks/${task.task_id}`); assertEquals([t.files.length, t.links.length], [1, 1]);
  assertEquals((await n8n('PUT', `/tasks/${task.task_id}/proof`, { files: [{ name: 'kq', url: 'https://drive.google.com/kq' }] })).saved, 1);
  assertEquals((await hr('POST', `/tasks/${task.task_id}/review`, { decision: 'returned' })).status, 400);
  assertEquals((await hr('POST', `/tasks/${task.task_id}/review`, { decision: 'approved' })).status, 200);
  assertEquals((await hr('POST', `/tasks/${task.task_id}/review`, { decision: 'approved' })).status, 409);
  await queue('task.reviewed', task.task_id);
  assertEquals((await n8n('POST', `/employees/${emp}/confirm`)).status, 409); // chưa hết thử việc
  assertEquals((await n8n('GET', '/probation')).ok, true);
});
Deno.test('phản hồi tuần, AI phân tích, HR duyệt hỗ trợ', async () => {
  const list = await n8n('GET', '/feedback/pending'), me = list.employees.find((e: Any) => e.employee_id === emp), q = params(me.url);
  const body = { ...q, satisfaction: 2, message: 'Tôi cần thêm tài liệu hướng dẫn.', support: true };
  assertEquals((await call('POST', '/public/feedback', { ...body, t: 'EMP-0001' })).status, 403); // không gửi thay người khác
  assertEquals((await call('POST', '/public/feedback', body)).status, 201);
  assertEquals((await call('POST', '/public/feedback', body)).status, 409);
  const { data } = await hr('GET', '/data'), id = data.feedback.find((f: Any) => f.employee_id === emp).feedback_id;
  await queue('feedback.submitted', id);
  assertEquals((await n8n('GET', `/feedback/${id}`)).satisfaction, 2);
  const an = await n8n('PUT', `/feedback/${id}/analysis`, { topic: 'training', summary: 'Cần tài liệu', suggested_action: 'Gửi tài liệu' });
  assertEquals([an.needs_hr, an.urgent, workday(an.meeting_on)], [true, true, true]); // hài lòng 2/5 là nghiêm trọng
  assertEquals((await hr('POST', `/feedback/${id}/decision`, { decision: 'approve' })).status, 200);
  const e = await queue('feedback.approved', id);
  const sup = await n8n('GET', `/support-actions/${e.payload.action_id}`);
  assertEquals([sup.title, workday(sup.follow_up_on)], ['Gửi tài liệu', true]);
  assertEquals((await n8n('POST', `/support-actions/${e.payload.action_id}/calendar`, { calendar_url: 'https://calendar.google.com/x' })).ok, true);
});
Deno.test('việc lỗi được thử lại, tắt n8n thì HR vẫn duyệt được', async () => {
  const { candidate_id: id } = await apply({ email: 'loi@example.com' });
  const { events } = await n8n('POST', '/events/claim', {}); const e = events.find((x: Any) => x.entity_id === id);
  assertEquals((await n8n('POST', `/events/${e.event_id}/failed`, { error: 'Gmail lỗi' })).will_retry, true);
  assertEquals((await n8n('POST', '/events/claim', {})).events.length, 0); // chờ một phút mới thử lại
  assertEquals((await hr('GET', `/candidates/${id}/cv`)).ok, true);
  assertEquals((await hr('POST', '/commands/hr_save_settings', { p_values: { priority_score: 75 } })).status, 200);
  assertEquals((await hr('POST', '/commands/hr_save_settings', { p_values: { priority_score: 999 } })).status, 400);
  assertEquals((await hr('POST', '/commands/hr_save_job', { p_title: 'Vị trí thử', p_department: 'IT', p_headcount: 1, p_skills: ['A1', 'B2'] })).status, 200);
  assertEquals((await hr('POST', '/commands/drop_table', {})).status, 404);
});
// Đưa một hồ sơ tới bước đã phỏng vấn
const interviewed = async (email: string) => {
  const { candidate_id: id } = await apply({ email }); await n8n('PUT', `/candidates/${id}/analysis`, { ai: null });
  await hr('POST', `/candidates/${id}/decision`, { decision: 'invite' });
  const q = params((await n8n('POST', `/candidates/${id}/invitation`, { busy: [] })).choose_url), page = await call('GET', `/public/schedule?t=${q.t}&k=${q.k}`);
  await call('POST', '/public/schedule', { ...q, choice: page.slots[0].start });
  assertEquals((await n8n('POST', `/candidates/${id}/interview`, { calendar_event_id: 'evt-' + id })).booked, true);
  assertEquals((await hr('POST', '/commands/hr_mark_interviewed', { p_candidate_id: id })).status, 200);
  return id;
};
Deno.test('loại sau phỏng vấn thì ghi kết quả không đạt', async () => {
  const id = await interviewed('truot@example.com');
  assertEquals((await hr('POST', `/candidates/${id}/decision`, { decision: 'reject' })).status, 200);
  assertEquals((await queue('candidate.notice', id)).payload.from, 'interviewed');
  const iv = (await hr('GET', '/data')).data.interviews.find((i: Any) => i.candidate_id === id);
  assertEquals([iv.status, iv.result], ['completed', 'fail']);
});
Deno.test('nhận việc bị sót thì hôm sau giao lại một lần', async () => {
  const db = postgres('postgres://postgres@127.0.0.1:5432/postgres', { max: 1 });
  try {
    const id = await interviewed('sot@example.com');
    await hr('POST', `/candidates/${id}/hire`, {}); await queue('candidate.hired', id); // n8n nhận việc nhưng không tạo được nhân viên
    const again = async () => (await n8n('POST', '/events/claim', { limit: 20 })).events.filter((e: Any) => e.type === 'candidate.hired' && e.entity_id === id).length;
    assertEquals(await again(), 0); // trong ngày thì chưa giao lại
    await db`update public.outbox_events set created_at = now() - interval '25 hours' where entity_id = ${id}`;
    assertEquals([await again(), await again()], [1, 0]);
  } finally { await db.end(); }
});
Deno.test('cài đặt chạy thử và thư mục Drive', async () => {
  const db = postgres('postgres://postgres@127.0.0.1:5432/postgres', { max: 1 });
  const read = async () => { const { data } = await hr('GET', '/data'), t = await n8n('GET', `/tasks/${data.tasks[0].task_id}`); return [t.dry_run, t.drive_folder_id, (await n8n('GET', '/reminders')).dry_run, (await n8n('GET', '/probation')).dry_run]; };
  try {
    assertEquals(await read(), [false, 'root', false, false]);
    await db`insert into public.app_settings (key, value) values ('wf2_dry_run', 'true'), ('proof_drive_folder_id', '"thu-muc-1"') on conflict (key) do update set value = excluded.value`;
    assertEquals(await read(), [true, 'thu-muc-1', true, true]);
  } finally { await db.end(); }
});
Deno.test('báo cáo tuần tính đúng số liệu tuần trước', async () => {
  const r = await n8n('GET', '/feedback/weekly-report'), { data } = await hr('GET', '/data');
  const rows = data.feedback.filter((f: Any) => f.period === r.period);
  assertEquals([r.status, r.received, r.topics.reduce((n: number, t: Any) => n + t.count, 0)], [200, rows.length, rows.length]);
  assert(r.kpi_low.every((k: Any) => k.rate < 70));
});
Deno.test('điểm cao thì đặt lịch duyệt, tắt công tắc thì thôi', async () => {
  const score = async (email: string) => {
    const { candidate_id: id } = await apply({ email }), { rubric } = await n8n('GET', `/candidates/${id}`);
    const ai = { readable: true, summary: 'Tốt', cv_text: 'Năm năm làm dự án thực tế', skills_to_verify: [], criteria: rubric.map((r: Any) => ({ criterion_id: r.id, level: 2, evidence_quote: 'làm dự án thực tế', reason: '', question: '' })) };
    return await n8n('PUT', `/candidates/${id}/analysis`, { ai: { content: { parts: [{ text: JSON.stringify(ai) }] } } });
  };
  const on = await score('cao1@example.com'); assertEquals([on.score, on.book_review, workday(on.review_on)], [100, true, true]);
  const set = (v: unknown) => hr('POST', '/commands/hr_save_settings', { p_values: { auto_review_calendar: v } });
  assertEquals([(await set('tắt')).status, (await set(false)).status], [400, 200]);
  assertEquals((await score('cao2@example.com')).book_review, false);
});
Deno.test('sổ tay: nạp, tìm theo nghĩa, lỗi thì giữ bản cũ', async () => {
  const v = (i: number) => Array.from({ length: 1024 }, (_, k) => k === i ? 1 : 0);
  const chunk = (i: number, section: string) => ({ section, content: 'Nội dung ' + section, embedding: v(i) });
  assertEquals((await n8n('PUT', '/handbook', { version: 'a1', chunks: [chunk(0, 'Nghỉ phép'), chunk(1, 'Lương'), chunk(2, 'VPN')] })).count, 3);
  const near = v(1); near[2] = 0.3;
  const r = await n8n('POST', '/handbook/search', { embedding: near, limit: 2 });
  assertEquals(r.passages.map((p: Any) => p.section), ['Lương', 'VPN']);
  assertEquals((await n8n('PUT', '/handbook', { version: 'a2', chunks: [chunk(0, 'Mới'), { section: 'Hỏng', content: 'x', embedding: [1, 2] }] })).status, 400);
  const now = await n8n('GET', '/handbook'); assertEquals([now.version, now.count], ['a1', 3]);
  assertEquals((await call('POST', '/n8n/handbook/search', { embedding: near })).status, 401); // không có API key
});
Deno.test('trợ lý HR: vé vào, tìm người, soạn KPI nhưng không tự ghi', async () => {
  assertEquals((await call('POST', '/hr/assistant/ticket', {})).status, 401); // chưa đăng nhập
  const { ticket } = await hr('POST', '/assistant/ticket', {});
  assertEquals((await n8n('POST', '/assistant/open', { ticket })).status, 200);
  assertEquals((await n8n('POST', '/assistant/open', { ticket: { ...ticket, until: ticket.until + 1 } })).status, 403); // sửa hạn
  assertEquals((await n8n('POST', '/assistant/open', {})).status, 403);
  const data = async () => (await hr('GET', '/data')).data;
  const before = await data(), k = before.kpi.at(-1), e = before.employees.find((x: Any) => x.employee_id === k.employee_id && x.employment_status !== 'resigned');
  assert(e, 'Dữ liệu mẫu cần một nhân viên có KPI');
  const plain = e.full_name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const f = await n8n('GET', '/assistant/employees?q=' + encodeURIComponent(plain));
  assert(f.employees.some((x: Any) => x.employee_id === e.employee_id && x.metrics.length > 0));
  assertEquals((await n8n('GET', '/assistant/employees?q=' + encodeURIComponent('Khong Ai Ten Vay'))).found, 0);
  const draft = (over: Any) => n8n('POST', '/assistant/drafts/kpi', { employee_id: e.employee_id, metric: k.metric, actual: '7,5', target: 0, period: '', ...over });
  const d = await draft({});
  assertEquals([d.accepted, d.draft.actual, d.draft.target > 0], [true, 7.5, true]);
  assertEquals([(await draft({ metric: 'Số lần cười' })).accepted, (await draft({ period: '2099-W01' })).accepted, (await draft({ actual: '' })).accepted, (await draft({ employee_id: 'EMP-9999' })).accepted], [false, false, false, false]);
  assertEquals(JSON.stringify((await data()).kpi), JSON.stringify(before.kpi)); // soạn không làm đổi dữ liệu
  const { draft: x } = d;
  assertEquals((await hr('POST', '/commands/hr_save_kpi', { p_employee_id: x.employee_id, p_period: x.period, p_metric: x.metric, p_target: x.target, p_actual: x.actual, p_unit: x.unit })).status, 200);
  assertEquals((await draft({ actual: 9 })).draft.old.actual, 7.5); // nhập lại thì báo số đang có
  assertEquals((await n8n('GET', '/assistant/overview')).ok, true);
});
Deno.test('web biết khi dữ liệu đổi', async () => {
  const v = async () => (await hr('GET', '/version')).version;
  const a = await v(); assertEquals(await v(), a);
  assertEquals((await apply({ email: 'thaydoi@example.com' })).status, 201);
  await new Promise((r) => setTimeout(r, 200));
  assert(await v() > a);
});
Deno.test('Gemini hết lượt thì đổi key', async () => {
  const used: string[] = [];
  const google = Deno.serve({ port: 9999, onListen: () => {} }, (q) => {
    const k = q.headers.get('x-goog-api-key')!; used.push(k);
    return k === 'het-luot' ? new Response('{"error":{"code":429}}', { status: 429 }) : Response.json({ ok: true, path: new URL(q.url).pathname });
  });
  const ask = (key: string, path = '/v1beta/models/gemini-x:generateContent') => call('POST', '/gemini' + path, {}, { 'x-goog-api-key': key });
  assertEquals((await ask(KEY)).status, 401); // key của n8n không gọi được Gemini
  const g = 'khoa-gemini-chi-dung-khi-test';
  assertEquals((await ask(g)).path, '/v1beta/models/gemini-x:generateContent');
  assertEquals((await ask(g)).status, 200);
  assertEquals(used, ['het-luot', 'con-luot', 'con-luot']); // key hết lượt được nghỉ
  assertEquals((await ask(g, '/v1beta/files')).status, 404);
  await google.shutdown();
});
Deno.test('tài khoản của backend không đổi được cấu trúc database', async () => {
  const db = postgres('postgres://hr_api@127.0.0.1:5432/postgres', { max: 1, onnotice: () => {} });
  const denied = async (q: string) => { try { await db.unsafe(q); return ''; } catch (e) { return (e as Any).code; } };
  assertEquals([await denied('drop table public.candidates'), await denied('truncate public.kpi_records'), await denied("update public.hr_users set password_hash = 'x'"), await denied('create table public.x (a int)')], ['42501', '42501', '42501', '42501']);
  await db.end();
});
