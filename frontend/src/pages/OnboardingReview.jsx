import { useState } from 'react';
import { ArrowUUpLeft, BellRinging, CaretDown, Check, Paperclip } from '@phosphor-icons/react';
import { onboarding } from '../derive.js';
import { useStore } from '../store.jsx';
import { openPrivateFile } from '../lib/api.js';
import { Avatar, Btn, Card, CardHead, Dialog, Empty, PageHeader, useToast } from '../components/ui.jsx';
import { daysBetween, shortDate, today, when } from '../format.js';
import { useRemindEmployee } from './Employees.jsx';

const lateText = (t) => (t.state === 'blocked' ? 'đang vướng' : `trễ ${daysBetween(t.due, today())} ngày`);

// Một người có việc trễ: hiện 2 việc trễ nhất, bấm để xem hết
function LatePerson({ p, onRemind, reminding }) {
  const [open, setOpen] = useState(false);
  const list = p.tasks.filter((t) => t.state === 'late' || t.state === 'blocked').sort((a, b) => a.due.localeCompare(b.due));
  const shown = open ? list : list.slice(0, 2);
  return (
    <div className="item late-person">
      <Avatar name={p.name} size={36} />
      <div className="item-main">
        <div className="item-title">{p.name} <span className="muted">· {list.length} việc</span></div>
        <ul className="late-list">
          {shown.map((t) => <li key={t.id}><span>{t.name}</span><b className={t.state}>{lateText(t)}</b></li>)}
        </ul>
        {list.length > 2 && (
          <button type="button" className={`link link-btn more ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
            {open ? 'Thu gọn' : `Xem cả ${list.length} việc`} <CaretDown size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <Btn size="sm" icon={BellRinging} disabled={reminding} onClick={onRemind}>{reminding ? 'Đang gửi…' : 'Nhắc'}</Btn>
    </div>
  );
}

export default function OnboardingReview() {
  const { employees, employeeById, tasks, reviewTask } = useStore();
  const toast = useToast();
  const [remind, reminding] = useRemindEmployee();
  const [busy, setBusy] = useState(null);
  const [returning, setReturning] = useState(null);
  const [note, setNote] = useState('');
  const submitted = tasks.filter((t) => t.status === 'submitted').sort((a, b) => (a.submitted || '').localeCompare(b.submitted || ''));
  const lateBy = onboarding(employees, tasks).filter((p) => p.late + p.blocked > 0).sort((a, b) => b.late + b.blocked - (a.late + a.blocked));
  const late = lateBy.reduce((n, p) => n + p.late + p.blocked, 0);

  const review = async (t, ok, comment = '') => {
    const e = employeeById[t.emp];
    setBusy(t.id);
    try {
      const r = await reviewTask(t, ok ? 'approved' : 'returned', comment);
      toast({ title: r?.message || (ok ? `Đã duyệt “${t.name}” của ${e.name}` : `Đã trả lại báo cáo cho ${e.name}`) });
      setReturning(null);
    } catch (err) {
      toast({ tone: 'error', title: 'Chưa cập nhật được đầu việc', detail: err.message });
    } finally { setBusy(null); }
  };

  return (
    <>
      <PageHeader eyebrow="Onboarding" title="Duyệt báo cáo" sub={<>{submitted.length ? <><b>{submitted.length} báo cáo</b> đang chờ bạn duyệt. </> : 'Không còn báo cáo nào chờ duyệt. '}{late > 0 ? <><b>{late} đầu việc</b> của {lateBy.length} người bị trễ hoặc vướng. </> : 'Không có việc nào bị trễ. '}Hệ thống tự nhắc lúc 08:30 các ngày làm việc.</>} />

      <div className="bento top">
        <Card span={7}>
          <CardHead title="Báo cáo chờ duyệt" meta="Nhân viên bấm “Báo cáo đầu việc” trong email nhắc việc và nộp kết quả" />
          {submitted.length === 0 && <Empty>Bạn đã duyệt hết. Báo cáo mới sẽ hiện ở đây.</Empty>}
          <div className="list">
            {submitted.map((t) => {
              const e = employeeById[t.emp];
              return (
                <div className="item" key={t.id} style={{ alignItems: 'flex-start', padding: '16px 0' }}>
                  <Avatar name={e?.name || t.emp} size={40} />
                  <div className="item-main">
                    <div className="item-title">{t.name}</div>
                    <div className="item-sub">{e?.name} · {t.submitted ? `nộp ${when(t.submitted)}` : 'đã nộp'}{t.note ? ` · “${t.note}”` : ''}</div>
                    {t.proofs.map((p) => <a key={p.url} className="link" href={p.url} target="_blank" rel="noreferrer" style={{ marginTop: 6 }}><Paperclip size={14} /> {p.name}</a>)}
                    {t.proofFiles.map((p, i) => <button key={p.path} type="button" className="link link-btn" onClick={() => openPrivateFile('proof', t.id, i).catch((x) => toast({ tone: 'error', title: 'Chưa mở được tệp', detail: x.message }))}><Paperclip size={14} /> {p.name}</button>)}
                    <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                      <Btn kind="primary" size="sm" icon={Check} disabled={busy === t.id} onClick={() => review(t, true)}>{busy === t.id ? 'Đang gửi…' : 'Duyệt'}</Btn>
                      <Btn size="sm" icon={ArrowUUpLeft} disabled={busy === t.id} onClick={() => { setNote(''); setReturning(t); }}>Trả lại</Btn>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card span={5}>
          <CardHead title="Việc bị trễ" meta="Bấm Nhắc để gửi thư ngay, không cần đợi 08:30" />
          {lateBy.length === 0 && <Empty>Không có việc nào bị trễ.</Empty>}
          <div className="list">
            {lateBy.map((p) => <LatePerson key={p.id} p={p} reminding={reminding === p.id} onRemind={() => remind(p)} />)}
          </div>
        </Card>
      </div>

      <Dialog
        open={!!returning}
        onClose={() => !busy && setReturning(null)}
        title={returning ? `Trả lại “${returning.name}”?` : ''}
        actions={<>
          <Btn kind="plain" onClick={() => setReturning(null)} disabled={!!busy}>Huỷ</Btn>
          <Btn kind="primary" disabled={!!busy || !note.trim()} onClick={() => review(returning, false, note.trim())}>{busy ? 'Đang gửi…' : 'Gửi nhận xét'}</Btn>
        </>}
      >
        <p>Nhân viên nhận email kèm nhận xét này để làm lại và nộp lại. Đầu việc quay về trạng thái đang làm.</p>
        <label className="field">
          <span>Nhận xét cho nhân viên</span>
          <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Cần bổ sung gì, sửa ở đâu…" />
        </label>
      </Dialog>
    </>
  );
}
