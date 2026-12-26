// Hàng đợi việc: n8n nhận việc, làm xong thì báo lại. Kèm phần rà các hạn đã quá.
import { Hono } from 'npm:hono@4.6.14';
import { emit, execId, FLOW_OF, getSettings, inTx, log, sql, text, type Tx } from './core.ts';
import { moveCandidate } from './tuyen-dung.ts';

const MAX_ATTEMPTS = 3;
export const events = new Hono();

// Hết hạn chọn giờ, quá hạn HR duyệt, nhận việc bị sót: trạng thái đổi ở đây, n8n chỉ gửi thư báo.
async function sweep() {
  const s = await getSettings();
  await inTx('system', async (tx) => {
    const late = await tx`update public.interview_invitations set status = 'expired' where status = 'sent' and expires_at < now() returning candidate_id`;
    for (const { candidate_id } of late) {
      await moveCandidate(tx, candidate_id, 'needs_scheduling');
      await emit(tx, 'candidate.notice', candidate_id, { kind: 'expired' });
    }
    const hours = Number(s.hr_review_hours) || 72;
    const overdue = await tx`
      select c.candidate_id from public.candidates c
       where c.status = 'awaiting_hr'
         and coalesce((select max(e.occurred_at) from public.candidate_events e where e.candidate_id = c.candidate_id and e.to_status = 'awaiting_hr'), c.applied_at)
             < now() - make_interval(hours => ${hours})
       for update of c skip locked`;
    for (const { candidate_id } of overdue) {
      await moveCandidate(tx, candidate_id, 'hr_overdue');
      await emit(tx, 'candidate.notice', candidate_id, { kind: 'hr_overdue' });
    }
    // Đã nhận việc mà chưa có hồ sơ nhân viên (việc trước lỗi hẳn): mỗi ngày giao lại một lần.
    const missed = await tx`
      select c.candidate_id from public.candidates c
       where c.status = 'hired'
         and not exists (select 1 from public.employees e where e.candidate_id = c.candidate_id or lower(e.email) = lower(c.email))
         and not exists (select 1 from public.outbox_events o where o.type = 'candidate.hired' and o.entity_id = c.candidate_id
                            and (o.status in ('pending', 'processing') or o.created_at > now() - interval '24 hours'))
       for update of c skip locked`;
    for (const { candidate_id } of missed) await emit(tx, 'candidate.hired', candidate_id, { catch_up: true });
    const stuck = await tx`
      update public.outbox_events set status = 'failed', finished_at = now(), last_error = 'n8n nhận việc nhưng không báo kết quả'
       where status = 'processing' and attempts >= ${MAX_ATTEMPTS} and claimed_at < now() - interval '10 minutes' returning *`;
    for (const e of stuck) await giveUp(tx, e.type, e.entity_id, e.last_error, null);
  });
}

// Thử đủ số lần vẫn lỗi: trả hồ sơ về cho HR xử lý tay, không để hồ sơ mắc kẹt.
async function giveUp(tx: Tx, type: string, entity: string, error: string, exec: string | null) {
  const back: Record<string, string> = { 'application.received': 'awaiting_hr', 'candidate.invited': 'needs_scheduling', 'interview.slot_chosen': 'needs_scheduling' };
  if (back[type]) {
    const [c] = await tx`select status from public.candidates where candidate_id = ${entity}`;
    if (c && ['received', 'awaiting_candidate'].includes(c.status)) await moveCandidate(tx, entity, back[type]);
    await tx`update public.interview_invitations set status = 'cancelled' where candidate_id = ${entity} and status in ('preparing', 'sent')`;
  }
  await log(tx, FLOW_OF[type] || 'system', entity, 'event_failed', 'error', `Việc ${type} lỗi ${MAX_ATTEMPTS} lần, cần HR xử lý tay: ${error}`, exec);
}

events.post('/claim', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const limit = Math.min(Math.max(Number(body.limit) || 5, 1), 20);
  await sweep();
  const rows = await sql`
    update public.outbox_events set status = 'processing', attempts = attempts + 1, claimed_at = now()
     where event_id in (
       select event_id from public.outbox_events
        where (status = 'pending' and available_at <= now())
           or (status = 'processing' and claimed_at < now() - interval '10 minutes' and attempts < ${MAX_ATTEMPTS})
        order by event_id limit ${limit} for update skip locked)
     returning event_id, type, entity_id, payload, attempts`;
  return c.json({ ok: true, events: rows.map((e) => ({ ...e, event_id: Number(e.event_id) })) });
});

events.post('/:id/done', async (c) => {
  const [e] = await sql`update public.outbox_events set status = 'done', finished_at = now(), last_error = null
                         where event_id = ${c.req.param('id')} and status = 'processing' returning type, entity_id`;
  if (e) await log(sql, FLOW_OF[e.type] || 'system', e.entity_id, e.type, 'success', `Đã làm xong việc ${e.type} cho ${e.entity_id}.`, execId(c));
  return c.json({ ok: true, updated: !!e });
});

events.post('/:id/failed', async (c) => {
  const error = text((await c.req.json().catch(() => ({}))).error, 500) || 'Không rõ lỗi';
  const again = await inTx('system', async (tx) => {
    const [e] = await tx`select * from public.outbox_events where event_id = ${c.req.param('id')} and status = 'processing' for update`;
    if (!e) return null; // việc này đã được báo kết quả từ trước
    const retry = e.attempts < MAX_ATTEMPTS;
    await tx`update public.outbox_events set status = ${retry ? 'pending' : 'failed'}, last_error = ${error},
               available_at = now() + make_interval(mins => ${e.attempts}), finished_at = ${retry ? null : new Date()}
              where event_id = ${e.event_id}`;
    if (!retry) await giveUp(tx, e.type, e.entity_id, error, execId(c));
    else await log(tx, FLOW_OF[e.type] || 'system', e.entity_id, 'event_retry', 'warning', `Việc ${e.type} lỗi lần ${e.attempts}, sẽ thử lại sau ${e.attempts} phút: ${error}`, execId(c));
    return retry;
  });
  return c.json({ ok: true, will_retry: again });
});
