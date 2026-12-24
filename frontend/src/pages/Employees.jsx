import { useState } from 'react';
import { BellRinging, MagnifyingGlass } from '@phosphor-icons/react';
import { kpiRate, onboarding } from '../derive.js';
import { useStore } from '../store.jsx';
import { Avatar, Btn, Card, Drawer, PageHeader, Progress, Select, Tag, useToast } from '../components/ui.jsx';
import { date, daysBetween, shortDate, today } from '../format.js';

export const STATE_LABEL = { done: 'Xong', submitted: 'Chờ HR duyệt', late: 'Quá hạn', blocked: 'Bị vướng', pending: 'Đang làm' };
export const STATE_TONE = { done: 'pos', submitted: 'accent', late: 'neg', blocked: 'warn', pending: 'neutral' };
const EMPLOYMENT = { probation: ['Thử việc', 'accent'], official: ['Chính thức', 'pos'], resigned: ['Đã nghỉ', 'neutral'] };
const TRAINING = { completed: ['Hoàn thành', 'pos'], in_progress: ['Đang học', 'neutral'], not_started: ['Chưa bắt đầu', 'neutral'] };

export function useRemindEmployee() {
  const { remindEmployee } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const remind = async (e) => {
    setBusy(e.id);
    try { const r = await remindEmployee(e); toast({ title: r?.message || `Đã nhắc ${e.name}` }); }
    catch (err) { toast({ tone: 'error', title: `Chưa nhắc được ${e.name}`, detail: err.message }); }
    finally { setBusy(null); }
  };
  return [remind, busy];
}

function Profile({ e }) {
  const { jobById, kpi, trainings, courseById } = useStore();
  const [remind, busy] = useRemindEmployee();
  const job = jobById[e.job];
  const lastPeriod = kpi.filter((k) => k.emp === e.id).map((k) => k.period).sort().at(-1);
  const rate = lastPeriod ? kpiRate(kpi, e.id, lastPeriod) : null;
  const learning = trainings.filter((t) => t.emp === e.id);
  const [label, tone] = EMPLOYMENT[e.status] || [e.status, 'neutral'];
  return (
    <div>
      <div className="profile-head">
        <Avatar name={e.name} size={56} />
        <div style={{ flex: 1, minWidth: 0 }}><h2>{e.name}</h2><p>{job?.title} · {job?.department} · {e.id}</p></div>
        <Tag tone={tone}>{label}</Tag>
      </div>
      <dl className="kv">
        <div><dt>Email</dt><dd>{e.email}</dd></div>
        <div><dt>Ngày vào làm</dt><dd>{date(e.start)}</dd></div>
        {e.status === 'official'
          ? <div><dt>Chính thức từ</dt><dd>{date(e.probationEnd)}</dd></div>
          : <div><dt>Hết thử việc</dt><dd>{date(e.probationEnd)}{daysBetween(today(), e.probationEnd) >= 0 ? ` · còn ${daysBetween(today(), e.probationEnd)} ngày` : ' · chờ xét chính thức'}</dd></div>}
        <div><dt>Quản lý trực tiếp</dt><dd>{e.manager || <span className="dash">—</span>}</dd></div>
        <div><dt>Buddy</dt><dd>{e.buddy || <span className="dash">—</span>}</dd></div>
        <div><dt>Công cụ làm việc</dt><dd>{e.tools === 'confirmed' ? 'Đã cấp đủ' : 'Chờ IT xác nhận'}</dd></div>
        <div><dt>KPI gần nhất</dt><dd>{rate != null ? `${rate}% · ${lastPeriod.slice(5)}` : <span className="dash">Chưa có</span>}</dd></div>
      </dl>
      <div className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ flex: 1 }}>Checklist onboarding · {e.done}/{e.total}</span>
        {e.done < e.total && <Btn size="sm" icon={BellRinging} disabled={busy === e.id} onClick={() => remind(e)}>{busy === e.id ? 'Đang gửi…' : 'Nhắc việc'}</Btn>}
      </div>
      <div className="list">
        {e.tasks.map((t) => (
          <div className="item" key={t.id} style={{ minHeight: 52 }}>
            <div className="item-main"><div className="item-title" style={{ fontWeight: 500 }}>{t.name}</div><div className="item-sub">{t.owner} · hạn {shortDate(t.due)}{t.note ? ` · ${t.note}` : ''}</div></div>
            <Tag tone={STATE_TONE[t.state]}>{STATE_LABEL[t.state]}</Tag>
          </div>
        ))}
      </div>
      {learning.length > 0 && <>
        <div className="section-title">Khoá học</div>
        <div className="list">
          {learning.map((t) => {
            const c = courseById[t.course];
            const late = t.status !== 'completed' && t.due && t.due < today();
            const [lb, tn] = late ? ['Quá hạn', 'neg'] : TRAINING[t.status] || [t.status, 'neutral'];
            return (
              <div className="item" key={t.id} style={{ minHeight: 52 }}>
                <div className="item-main"><div className="item-title" style={{ fontWeight: 500 }}>{c?.name || t.course}</div><div className="item-sub">{c?.hours ? `${c.hours} giờ · ` : ''}{t.due ? `hạn ${shortDate(t.due)}` : 'không có hạn'}</div></div>
                <Tag tone={tn}>{lb}</Tag>
              </div>
            );
          })}
        </div>
      </>}
    </div>
  );
