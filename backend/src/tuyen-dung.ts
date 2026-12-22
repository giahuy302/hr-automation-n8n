// Tuyển dụng: nhận hồ sơ, kết quả AI, mời phỏng vấn, chốt lịch, quyết định của HR.
import { Hono } from 'npm:hono@4.6.14';
import { ApiError, checkLink, emit, execId, getSettings, inTx, isEmail, log, nextWorkday, portalLink, publicLink, type Row, sql, text, type Tx } from './core.ts';
import { fileUrl, fileUrlN8n, putFile, readUpload } from './kho-tep.ts';
import { chamDiem, rubricOf } from './cham-diem.ts';

// ---------- quy tắc chuyển trạng thái hồ sơ, chỉ nằm ở một chỗ này ----------
const NEXT: Record<string, string[]> = {
  received: ['awaiting_hr', 'rejected'],
  awaiting_hr: ['hr_overdue', 'on_hold', 'awaiting_candidate', 'rejected'],
  hr_overdue: ['on_hold', 'awaiting_candidate', 'rejected'],
  on_hold: ['awaiting_candidate', 'rejected'],
  awaiting_candidate: ['needs_scheduling', 'interview_scheduled', 'rejected', 'withdrawn'],
  needs_scheduling: ['awaiting_candidate', 'on_hold', 'rejected'],
  interview_scheduled: ['interviewed', 'rejected'],
  interviewed: ['hired', 'rejected'],
};
export async function moveCandidate(tx: Tx, id: string, to: string, note = ''): Promise<Row> {
  const [c] = await tx`select * from public.candidates where candidate_id = ${id} for update`;
  if (!c) throw new ApiError(404, `Không tìm thấy hồ sơ ${id}.`);
  if (!NEXT[c.status]?.includes(to)) {
    const labels = Object.fromEntries((await tx`select code, label_vi from public.candidate_statuses`).map((x: Row) => [x.code, x.label_vi]));
    throw new ApiError(409, `Hồ sơ ${id} đang ở trạng thái “${labels[c.status]}”, không chuyển sang “${labels[to]}” được.`);
  }
  await tx`update public.candidates set status = ${to},
             hr_note = case when ${note}::text = '' then hr_note else concat_ws(E'\n', hr_note, ${note}::text) end
            where candidate_id = ${id}`;
  return { ...c, status: to, from: c.status };
}

const openInvitation = async (tx: Tx, id: string): Promise<Row | undefined> =>
  (await tx`select * from public.interview_invitations where candidate_id = ${id} order by invitation_id desc limit 1`)[0];
const scheduleLink = (s: Row, id: string, invitation: Row) =>
  publicLink(s, 'chon-lich', { t: id }, `chon-lich|${id}|${invitation.invitation_id}`);

async function invite(tx: Tx, id: string) {
  await tx`update public.interview_invitations set status = 'cancelled' where candidate_id = ${id} and status in ('preparing', 'sent')`;
  await tx`insert into public.interview_invitations (candidate_id) values (${id})`;
  await emit(tx, 'candidate.invited', id);
}

// ================= Trang công khai =================
export const publicTuyenDung = new Hono();

publicTuyenDung.get('/jobs', async (c) => {
  const jobs = await sql`
    select j.job_id, j.title, j.department, j.headcount, j.description,
           coalesce((select jsonb_agg(k.skill order by k.position) from public.job_skills k where k.job_id = j.job_id), '[]') as skills
      from public.jobs j where j.status = 'open' order by j.job_id`;
  return c.json({ ok: true, jobs });
});

publicTuyenDung.post('/applications', async (c) => {
  const f = await c.req.formData();
  if (text(f.get('website'))) return c.json({ ok: true, candidate_id: '' }); // ô ẩn chỉ robot mới điền
  const name = text(f.get('full_name'), 120), email = text(f.get('email'), 254).toLowerCase(), job = text(f.get('job_id'), 20);
  const cv = f.get('cv');
  if (name.length < 2) throw new ApiError(400, 'Bạn nhập họ và tên giúp chúng tôi.');
  if (!isEmail(email)) throw new ApiError(400, 'Email liên hệ chưa đúng.');
  if (f.get('consent') !== 'true') throw new ApiError(400, 'Bạn cần đồng ý cho ABC Tech xử lý hồ sơ.');
  if (!(cv instanceof File) || !cv.size) throw new ApiError(400, 'Bạn đính kèm CV dạng PDF, JPG hoặc PNG.');
  const file = await readUpload(cv, ['application/pdf', 'image/png', 'image/jpeg']);

  const id = await inTx('candidate', async (tx) => {
    const [open] = await tx`select 1 from public.jobs where job_id = ${job} and status = 'open'`;
    if (!open) throw new ApiError(409, 'Vị trí này đã ngừng nhận hồ sơ. Bạn chọn vị trí khác.');
    // Gửi trùng (bấm hai lần, mạng chập chờn): chỉ mục duy nhất trong database chặn, không tạo hồ sơ thứ hai.
    const [row] = await tx`
      insert into public.candidates (job_id, full_name, email, phone, cover_letter, consent_at, cv_mime)
      values (${job}, ${name}, ${email}, ${text(f.get('phone'), 30) || null}, ${text(f.get('cover_letter'), 4000) || null}, now(), ${file.mime})
      on conflict do nothing returning candidate_id`;
    if (!row) throw new ApiError(409, 'Email này đã có hồ sơ đang được xem xét cho vị trí này. Bạn không cần nộp lại.');
    const path = `${row.candidate_id}/cv.${file.ext}`;
    await putFile('cv', path, file.bytes);
    await tx`update public.candidates set cv_path = ${path} where candidate_id = ${row.candidate_id}`;
    await emit(tx, 'application.received', row.candidate_id);
    await log(tx, 'WF1', row.candidate_id, 'application_received', 'info', `${name} nộp hồ sơ vị trí ${job}.`);
    return row.candidate_id;
  });
  return c.json({ ok: true, candidate_id: id }, 201);
});

// Trang chọn giờ phỏng vấn, mở từ link trong email
async function loadSchedule(tx: Tx, id: string, k: string) {
  const s = await getSettings(tx);
  const inv = await openInvitation(tx, id);
  await checkLink(s, `chon-lich|${id}|${inv?.invitation_id || 0}`, k);
  const [c] = await tx`select c.candidate_id, c.full_name, c.status, j.title as job_title from public.candidates c join public.jobs j using (job_id) where c.candidate_id = ${id}`;
  const expired = inv!.status === 'expired' || (inv!.status === 'sent' && new Date(inv!.expires_at) < new Date());
  const state = inv!.status === 'answered' ? 'answered' : expired ? 'expired' : inv!.status === 'sent' && c.status === 'awaiting_candidate' ? 'open' : 'closed';
  return { s, inv: inv!, c, state };
}
publicTuyenDung.get('/schedule', async (c) => {
  const { s, inv, c: cand, state } = await loadSchedule(sql, text(c.req.query('t'), 20), text(c.req.query('k'), 64));
  return c.json({
    ok: true, state, full_name: cand.full_name, job_title: cand.job_title, candidate_id: cand.candidate_id, minutes: Number(s.interview_minutes) || 45,
    expires_at: inv.expires_at, choice: inv.choice, chosen_start: inv.chosen_start,
    slots: state === 'open' ? inv.slots.filter((x: Row) => Date.parse(x.start) > Date.now() + 3600000) : [],
  });
});
publicTuyenDung.post('/schedule', async (c) => {
  const b = await c.req.json(), id = text(b.t, 20);
  const message = await inTx('candidate', async (tx) => {
    await tx`select 1 from public.candidates where candidate_id = ${id} for update`;
    const { inv, state } = await loadSchedule(tx, id, text(b.k, 64));
    if (state === 'answered') throw new ApiError(409, 'Bạn đã gửi lựa chọn rồi.');
    if (state !== 'open') throw new ApiError(409, 'Lời mời này không còn hiệu lực. Bạn trả lời email để được hỗ trợ.');
    const slot = inv.slots.find((x: Row) => x.start === b.choice);
    if (b.choice !== 'other' && b.choice !== 'withdraw' && !slot) throw new ApiError(400, 'Bạn chọn một khung giờ trong danh sách.');
    if (slot && Date.parse(slot.start) < Date.now() + 3600000) throw new ApiError(409, 'Khung giờ này đã sát giờ, bạn chọn giờ khác.');
    await tx`update public.interview_invitations set status = 'answered', answered_at = now(), choice = ${slot ? 'slot' : b.choice},
               chosen_start = ${slot?.start || null}, chosen_end = ${slot?.end || null}, note = ${text(b.note, 2000) || null}
              where invitation_id = ${inv.invitation_id}`;
    if (slot) { await emit(tx, 'interview.slot_chosen', id); return 'Đã nhận lựa chọn của bạn. Thư xác nhận kèm link Google Meet sẽ tới trong ít phút.'; }
    const out = b.choice === 'withdraw';
    await moveCandidate(tx, id, out ? 'withdrawn' : 'needs_scheduling');
    await emit(tx, 'candidate.notice', id, { kind: out ? 'withdrawn' : 'reschedule', note: text(b.note, 2000) });
    return out ? 'Đã rút hồ sơ theo đề nghị của bạn.' : 'Đã ghi nhận. Bộ phận Tuyển dụng sẽ liên hệ qua email để hẹn giờ khác.';
  });
  return c.json({ ok: true, message });
});

// ================= Dành cho n8n =================
export const tuyenDung = new Hono();

// Đủ dữ liệu cho một luồng xử lý hồ sơ
tuyenDung.get('/candidates/:id', async (c) => {
  const id = c.req.param('id'), s = await getSettings();
  const [x] = await sql`
    select c.candidate_id, c.full_name, c.email, c.status, c.cover_letter, c.cv_path, c.cv_mime, c.cv_url, c.job_id, j.title as job_title, j.description as job_description
      from public.candidates c join public.jobs j using (job_id) where c.candidate_id = ${id}`;
  if (!x) throw new ApiError(404, `Không tìm thấy hồ sơ ${id}.`);
  const skills = await sql`select skill, weight from public.job_skills where job_id = ${x.job_id} order by position`;
  const inv = await openInvitation(sql, id);
  const { cv_path, cv_mime, ...candidate } = x;
  const cvUrl = cv_path ? await fileUrlN8n('cv', cv_path).catch(() => '') : ''; // kho tệp lỗi thì vẫn gửi được thư
  return c.json({
    ok: true, ...candidate, rubric: rubricOf(skills as unknown as Row[]), hr_email: s.hr_notify_email,
    cv: cvUrl ? { url: cvUrl, mime: cv_mime, name: `${id} - ${x.full_name}.${cv_path.split('.').pop()}` } : null,
    interview_minutes: Number(s.interview_minutes) || 45, choice_hours: Number(s.candidate_choice_hours) || 24, window_days: s.interview_window_days || [2, 15],
    slot: inv?.chosen_start ? { start: inv.chosen_start, end: inv.chosen_end } : null, note: inv?.note || '', expires_at: inv?.expires_at || null,
    choose_url: inv?.status === 'sent' ? await scheduleLink(s, id, inv) : '', portal_url: portalLink(s, `ung-vien/${id}`),
  });
});

// Nhận câu trả lời thô của AI. Backend tự đối chiếu trích dẫn và tính điểm; AI lỗi thì hồ sơ vẫn sang HR.
tuyenDung.put('/candidates/:id/analysis', async (c) => {
  const id = c.req.param('id'), b = await c.req.json();
  const result = await inTx('system', async (tx) => {
    const [x] = await tx`select c.*, j.title as job_title from public.candidates c join public.jobs j using (job_id) where candidate_id = ${id} for update of c`;
    if (!x) throw new ApiError(404, `Không tìm thấy hồ sơ ${id}.`);
    const s = await getSettings(tx);
    const r = chamDiem(await tx`select skill, weight from public.job_skills where job_id = ${x.job_id} order by position`, b.ai);
    await tx`insert into public.cv_analyses (candidate_id, cv_text, summary, score, criteria, skills_to_verify, interview_questions, cv_email, declared_role, model, rubric_version)
             values (${id}, ${r.cv_text}, ${r.summary}, ${r.score}, ${tx.json(r.criteria)}, ${tx.array(r.skills_to_verify)}, ${tx.array(r.questions)},
                     ${r.cv_email || null}, ${r.declared_role || null}, ${text(b.model, 80) || null}, 'job-skills-weighted-v1')`;
    await tx`update public.candidates set cv_url = coalesce(${text(b.cv_url, 500) || null}, cv_url), n8n_execution_id = ${execId(c)} where candidate_id = ${id}`;
    if (x.status === 'received') await moveCandidate(tx, id, 'awaiting_hr');
    await log(tx, 'WF1', id, r.score === null ? 'ai_unavailable' : 'cv_scored', r.score === null ? 'warning' : 'success',
      r.score === null ? `AI chưa chấm được, HR đọc trực tiếp CV. ${r.issue}` : `AI chấm ${r.score}/100.`, execId(c));
    const priority = r.score === null ? 'CẦN ĐỌC CV' : r.score >= (Number(s.priority_score) || 70) ? 'ƯU TIÊN XEM' : 'XEM XÉT';
    return { candidate_id: id, full_name: x.full_name, email: x.email, job_title: x.job_title, hr_email: s.hr_notify_email, hr_review_hours: Number(s.hr_review_hours) || 72,
      score: r.score, priority, summary: r.summary, criteria: r.criteria, questions: r.questions.slice(0, 3), portal_url: portalLink(s, `ung-vien/${id}`),
      // Hồ sơ đạt ngưỡng ưu tiên và HR đang bật công tắc trong Cài đặt thì n8n đặt lịch nhắc duyệt
      book_review: s.auto_review_calendar !== false && priority === 'ƯU TIÊN XEM', review_on: nextWorkday() };
  });
  return c.json({ ok: true, ...result });
});

// n8n gửi các khoảng bận trong Google Calendar; backend chọn khung giờ trống theo cài đặt của HR
tuyenDung.post('/candidates/:id/invitation', async (c) => {
  const id = c.req.param('id'), b = await c.req.json();
  const out = await inTx('system', async (tx) => {
    const s = await getSettings(tx);
    const [x] = await tx`select c.*, j.title as job_title from public.candidates c join public.jobs j using (job_id) where candidate_id = ${id} for update of c`;
    const inv = await openInvitation(tx, id);
    if (!x || x.status !== 'awaiting_candidate' || !inv || !['preparing', 'sent'].includes(inv.status)) return { send: false };
    const base = { candidate_id: id, full_name: x.full_name, email: x.email, job_title: x.job_title, hr_email: s.hr_notify_email,
      minutes: Number(s.interview_minutes) || 45, choice_hours: Number(s.candidate_choice_hours) || 24 };
    const slots = inv.status === 'sent' ? inv.slots : freeSlots(s, Array.isArray(b.busy) ? b.busy : []);
    if (!slots.length) {
      await tx`update public.interview_invitations set status = 'cancelled' where invitation_id = ${inv.invitation_id}`;
      await moveCandidate(tx, id, 'needs_scheduling');
      await emit(tx, 'candidate.notice', id, { kind: 'no_slots' });
      return { send: false, ...base };
    }
    await tx`update public.interview_invitations set status = 'sent', slots = ${tx.json(slots)}, expires_at = now() + make_interval(hours => ${base.choice_hours})
              where invitation_id = ${inv.invitation_id}`;
    return { send: true, ...base, slots, choose_url: await scheduleLink(s, id, inv) };
  });
  return c.json({ ok: true, ...out });
});

export function freeSlots(s: Row, busy: Row[], now = Date.now()) {
  const minutes = Number(s.interview_minutes) || 45;
  const [from, to] = (Array.isArray(s.interview_window_days) ? s.interview_window_days : [2, 15]).map(Number);
  const starts = (Array.isArray(s.interview_slots) && s.interview_slots.length ? s.interview_slots : ['09:00', '10:00', '14:00', '15:00'])
    .map((t: string) => t.split(':').map(Number));
  const blocked = busy.map((x) => ({ a: Date.parse(x.start), b: Date.parse(x.end) })).filter((x) => x.a < x.b);
  const local = new Date(now + 7 * 3600000);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 7 * 3600000;
  const slots: Row[] = [];
  for (let day = from; day <= to && slots.length < 6; day++) {
    if ([0, 6].includes(new Date(midnight + day * 86400000 + 7 * 3600000).getUTCDay())) continue;
    const taken = new Set<string>(); // mỗi ngày một khung sáng, một khung chiều để ứng viên có nhiều lựa chọn
    for (const [h, m] of starts) {
      const a = midnight + day * 86400000 + h * 3600000 + (m || 0) * 60000, b = a + minutes * 60000;
      const half = h < 12 ? 'sáng' : 'chiều';
      if (taken.has(half) || blocked.some((x) => a < x.b && b > x.a)) continue;
      slots.push({ start: new Date(a).toISOString(), end: new Date(b).toISOString() });
      taken.add(half);
      if (slots.length === 6) break;
    }
  }
  return slots;
}

// n8n đã tạo lịch trên Google Calendar, hoặc báo khung giờ vừa bị trùng
tuyenDung.post('/candidates/:id/interview', async (c) => {
  const id = c.req.param('id'), b = await c.req.json();
  const booked = await inTx('system', async (tx) => {
    const inv = await openInvitation(tx, id);
    if (inv?.choice !== 'slot') throw new ApiError(409, `Hồ sơ ${id} chưa có khung giờ được chọn.`);
    if (b.conflict) {
      await moveCandidate(tx, id, 'needs_scheduling');
      await emit(tx, 'candidate.notice', id, { kind: 'conflict' });
      return false;
    }
    const event = text(b.calendar_event_id, 200);
    if (!event) throw new ApiError(400, 'Thiếu mã sự kiện Calendar.');
    const [done] = await tx`select 1 from public.interviews where calendar_event_id = ${event}`;
    if (done) return true;
    await moveCandidate(tx, id, 'interview_scheduled');
    await tx`insert into public.interviews (candidate_id, starts_at, ends_at, meet_url, calendar_event_id)
             values (${id}, ${inv.chosen_start}, ${inv.chosen_end}, ${text(b.meet_url, 300) || null}, ${event})`;
    await log(tx, 'WF1', id, 'interview_booked', 'success', 'Đã tạo lịch phỏng vấn và link Google Meet.', execId(c));
    return true;
  });
  return c.json({ ok: true, booked });
});

// ================= Cổng HR =================
export const hrTuyenDung = new Hono();

hrTuyenDung.post('/candidates/:id/decision', async (c) => {
  const id = c.req.param('id'), b = await c.req.json(), note = text(b.note);
  const to = ({ invite: 'awaiting_candidate', hold: 'on_hold', reject: 'rejected' } as Record<string, string>)[b.decision];
  if (!to) throw new ApiError(400, 'Quyết định không hợp lệ.');
  const message = await inTx('hr', async (tx) => {
    const x = await moveCandidate(tx, id, to, note);
    if (to === 'awaiting_candidate') { await invite(tx, id); return `Đã duyệt mời ${x.full_name}. Thư kèm các khung giờ trống sẽ được gửi trong ít phút.`; }
    if (to === 'on_hold') return `Đã tạm giữ hồ sơ ${x.full_name}.`;
    await tx`update public.interview_invitations set status = 'cancelled' where candidate_id = ${id} and status in ('preparing', 'sent')`;
    // Loại sau phỏng vấn: ghi kết quả không đạt. Loại trước đó: huỷ lịch còn treo.
    if (x.from === 'interviewed') await tx`update public.interviews set result = 'fail' where candidate_id = ${id} and status = 'completed' and result is null`;
    const [iv] = await tx`update public.interviews set status = 'cancelled' where candidate_id = ${id} and status = 'scheduled' returning calendar_event_id`;
    await emit(tx, 'candidate.notice', id, { kind: 'rejected', from: x.from, calendar_event_id: iv?.calendar_event_id || '' });
    return `Đã đóng hồ sơ ${x.full_name}. Thư báo kết quả sẽ được gửi trong ít phút.`;
  });
  return c.json({ ok: true, message });
});

hrTuyenDung.post('/candidates/:id/reminder', async (c) => {
  const id = c.req.param('id');
  const message = await inTx('hr', async (tx) => {
    const [x] = await tx`select full_name, status from public.candidates where candidate_id = ${id} for update`;
    if (x?.status !== 'awaiting_candidate') throw new ApiError(409, 'Chỉ nhắc được ứng viên đang chờ chọn giờ.');
    const inv = await openInvitation(tx, id);
    if (inv?.status === 'answered') throw new ApiError(409, `${x.full_name} vừa chọn giờ, hệ thống đang tạo lịch.`);
    if (inv?.status === 'sent') { await emit(tx, 'candidate.notice', id, { kind: 'reminder' }); return `Sẽ gửi thư nhắc ${x.full_name} trong ít phút.`; }
    if (inv?.status !== 'preparing') await invite(tx, id); // lời mời từ bản cũ: gửi lại bằng link mới
    return `Sẽ gửi lại lời mời với các khung giờ mới cho ${x.full_name}.`;
  });
  return c.json({ ok: true, message });
});

hrTuyenDung.post('/candidates/:id/hire', async (c) => {
  const id = c.req.param('id'), b = await c.req.json().catch(() => ({}));
  const name = await inTx('hr', async (tx) => {
    const x = await moveCandidate(tx, id, 'hired', text(b.note));
    await tx`update public.interviews set result = 'pass' where candidate_id = ${id} and status = 'completed' and result is null`;
    await emit(tx, 'candidate.hired', id);
    return x.full_name;
  });
  return c.json({ ok: true, message: `Đã xác nhận ${name} nhận việc. Hồ sơ nhân viên và checklist sẽ có trong ít phút.` });
});

// Mở CV gốc trong kho riêng, không cần chờ n8n chép sang Drive
hrTuyenDung.get('/candidates/:id/cv', async (c) => {
  const [x] = await sql`select cv_path, cv_url from public.candidates where candidate_id = ${c.req.param('id')}`;
  if (!x?.cv_path && !x?.cv_url) throw new ApiError(404, 'Hồ sơ này chưa có tệp CV.');
  return c.json({ ok: true, url: x.cv_path ? await fileUrl('cv', x.cv_path) : x.cv_url });
});
