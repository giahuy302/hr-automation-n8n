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

