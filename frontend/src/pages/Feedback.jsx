import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from '@phosphor-icons/react';
import { TOPIC } from '../constants.js';
import { satisfaction } from '../derive.js';
import { useStore } from '../store.jsx';
import { Avatar, Btn, Card, CardHead, Empty, PageHeader, Tag, useRun } from '../components/ui.jsx';
import { SatisfactionArea } from '../components/charts.jsx';
import { date, shortDate } from '../format.js';

const STATE = { pending_hr: ['Chờ bạn duyệt', 'accent'], action_open: ['Đang hỗ trợ', 'warn'], reviewed: ['Đã xem', 'neutral'], declined: ['Không cần hỗ trợ', 'neutral'] };
const one = (v) => v.toLocaleString('vi-VN', { maximumFractionDigits: 1 });

function Sat({ n }) {
  return <span className="sat" role="img" aria-label={`Hài lòng ${n}/5`}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= n ? 'on' : ''} />)}</span>;
}

function Inbox() {
  const { feedback, employeeById, decideFeedback } = useStore();
  const [run, busy] = useRun();
  const list = [...feedback].sort((a, b) => (b.status === 'pending_hr') - (a.status === 'pending_hr') || b.submitted.localeCompare(a.submitted) || b.id.localeCompare(a.id));
  const [sel, setSel] = useState(list[0]?.id);
  const [note, setNote] = useState('');
  const f = feedback.find((x) => x.id === sel) || list[0];
  if (!f) return <Card span={12}><Empty>Chưa có phản hồi nào của nhân viên.</Empty></Card>;
  const e = employeeById[f.emp] || { name: f.emp };
  const decide = async (ok) => {
    const done = await run(() => decideFeedback(f, ok ? 'approve' : 'decline', note.trim()),
      ok ? `Đã duyệt và tạo việc hỗ trợ cho ${e.name}` : 'Đã ghi nhận, không tạo việc hỗ trợ', 'Chưa ghi nhận được quyết định');
    if (done) setNote('');
  };
  return (
    <Card span={12} className="flush">
      <div className="inbox">
        <div className="inbox-list" role="listbox" aria-label="Phản hồi của nhân viên">
          {list.map((x) => {
            const [label, tone] = STATE[x.status] || [x.status, 'neutral'];
            return (
              <button key={x.id} className="inbox-item" role="option" aria-selected={x.id === f.id} onClick={() => { setSel(x.id); setNote(''); }}>
                <span className="inbox-top"><b>{employeeById[x.emp]?.name || x.emp}</b><time>Tuần {x.period.slice(6)} · {shortDate(x.submitted)}</time></span>
                <span className="inbox-text">{x.text}</span>
                <span className="topics"><Tag tone={tone}>{label}</Tag><Tag>{TOPIC[x.topic] || x.topic}</Tag></span>
              </button>
            );
          })}
        </div>
        <div className="inbox-detail">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Avatar name={e.name} size={48} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{e.name}</div>
              <div className="muted" style={{ fontSize: 13 }}>{f.id} · tuần {f.period.slice(6)} · gửi {date(f.submitted)}{f.satisfaction ? <> · hài lòng <Sat n={f.satisfaction} /> {f.satisfaction}/5</> : null}</div>
            </div>
            <Tag tone={STATE[f.status]?.[1]}>{STATE[f.status]?.[0] || f.status}</Tag>
          </div>
          <blockquote className="said">“{f.text}”</blockquote>
          <div className="ai-box">
            <h3>Tóm tắt và gợi ý của AI</h3>
            <p>{f.summary || 'Chưa có tóm tắt.'}</p>
            {f.action && <p><b>Nên làm:</b> {f.action}</p>}
          </div>
          {f.status === 'pending_hr' ? (
            <>
              <label className="field">
                <span>Ghi chú của HR <small>(không gửi cho nhân viên)</small></span>
                <textarea className="input" value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Ví dụ: đã trao đổi với quản lý, giao IT xử lý trong tuần" style={{ minHeight: 64 }} />
              </label>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Btn kind="primary" icon={Check} disabled={busy} onClick={() => decide(true)}>{busy ? 'Đang gửi…' : 'Duyệt và tạo việc hỗ trợ'}</Btn>
                <Btn icon={X} disabled={busy} onClick={() => decide(false)}>Không cần hỗ trợ</Btn>
              </div>
              <p className="muted" style={{ fontSize: 13 }}>Duyệt thì hệ thống tạo việc hỗ trợ (hạn 3 ngày) và gửi email cho nhân viên về bước tiếp theo.</p>
            </>
          ) : <p className="muted">{{
            action_open: <>HR đã duyệt. Việc hỗ trợ được theo dõi ở trang <Link className="link" to="/viec-ho-tro">Việc hỗ trợ</Link>.</>,
            declined: 'HR đã ghi nhận phản hồi này không cần tạo việc hỗ trợ.',
          }[f.status] || (f.support ? 'Nhân viên đã yêu cầu HR liên hệ.' : 'Nhân viên không yêu cầu HR liên hệ; phản hồi chỉ để ghi nhận.')}</p>}
        </div>
      </div>
    </Card>
  );
}

export default function Feedback() {
  const { feedback } = useStore();
  const sat = satisfaction(feedback, TOPIC);
  const pending = feedback.filter((x) => x.status === 'pending_hr').length;
  const last = sat.data.at(-1);

  return (
    <>
      <PageHeader eyebrow="Phản hồi & KPI" title="Phản hồi" sub={<>{pending ? <><b>{pending} phản hồi</b> đang cần hỗ trợ và chờ bạn duyệt. </> : 'Không còn đề xuất hỗ trợ nào chờ duyệt. '}{last?.avg != null && <>Mức hài lòng tuần {last.p.slice(1)} là <b>{one(last.avg)}/5</b>. </>}Nhân viên nhận thư mời gửi phản hồi vào 15:00 thứ Sáu.</>} />

      <div className="bento">
        <Inbox />
        <Card span={7}>
          <CardHead title="Mức hài lòng" meta="Trung bình mỗi tuần, thang 1–5" />
          {sat.data.length ? <SatisfactionArea data={sat.data} height={220} /> : <Empty>Chưa có phản hồi nào.</Empty>}
        </Card>
        <Card span={5}>
          <CardHead title="Chủ đề phản hồi" meta="AI xếp chủ đề cho từng phản hồi" />
          {sat.topics.length === 0 && <Empty>Chưa có phản hồi nào.</Empty>}
          <div className="list">
            {sat.topics.map((t) => (
              <div className="item" key={t.label} style={{ minHeight: 44, padding: '8px 0' }}>
                <span className="item-main">{t.label}</span>
                <span style={{ width: '45%' }}><span className="progress"><span className="progress-track"><span style={{ width: `${(t.n / sat.topics[0].n) * 100}%` }} /></span><span className="progress-figure">{t.n}</span></span></span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
