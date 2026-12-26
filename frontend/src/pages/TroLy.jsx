import { useRef, useState } from 'react';
import { CheckCircle, FloppyDisk, PaperPlaneTilt, WarningCircle } from '@phosphor-icons/react';
import { useStore } from '../store.jsx';
import { Btn, Card, CardHead, Empty, PageHeader, Tag, useRun } from '../components/ui.jsx';
import { when } from '../format.js';
import { assistantTicket } from '../lib/api.js';
import { Chat } from './HoiDap.jsx';

const URL_TRO_LY = import.meta.env.VITE_ASSISTANT_URL || '';
const GOI_Y = ['Hôm nay có việc gì cần tôi xử lý?', 'Nhập KPI tuần này cho Vũ Hải Yến 9 task', 'Ai đang trễ việc onboarding?', 'Nhắc việc onboarding cho Hồ Anh Tú'];

// Thẻ xác nhận: AI chỉ soạn, bấm nút ở đây mới ghi, bằng phiên đăng nhập của chính người HR
function Draft({ d }) {
  const { saveKpi, remindEmployee } = useStore();
  const [run, busy] = useRun(), [state, setState] = useState('open');
  const kpi = d.type === 'kpi';
  const confirm = async () => {
    const ok = kpi
      ? await run(() => saveKpi({ emp: d.employee_id, period: d.period, metric: d.metric, target: d.target, actual: d.actual, unit: d.unit }), `Đã lưu KPI của ${d.full_name}`, 'Chưa lưu được KPI')
      : await run(() => remindEmployee({ id: d.employee_id }), `Đang gửi thư nhắc việc của ${d.full_name}`, 'Chưa gửi được thư nhắc');
    if (ok) setState('done');
  };
  return (
    <div className="draft" role="group" aria-label={`${kpi ? 'Nhập KPI' : 'Nhắc việc'} cho ${d.full_name}`}>
      <div className="draft-head"><b>{d.full_name}</b><small>{d.employee_id} · {d.job_title}</small></div>
      {kpi ? (
        <>
          <div>{d.metric}, tuần {d.period.slice(6)}/{d.period.slice(0, 4)}</div>
          <div className="draft-num">{d.actual}/{d.target} <small>{d.unit}, đạt {d.rate}%</small></div>
          {d.old && <div className="warn-line">Tuần này đang có {d.old.actual}/{d.old.target}, lưu sẽ ghi đè.</div>}
        </>
      ) : <div>Gửi thư nhắc việc onboarding. Còn {d.open} việc chưa xong{d.late > 0 ? `, ${d.late} việc đã trễ` : ''}. Thư chỉ gồm việc trễ, đang vướng hoặc sắp tới hạn.</div>}
      {d.warnings?.map((w) => <div key={w} className="warn-line"><WarningCircle size={16} aria-hidden="true" /> {w}</div>)}
      <div className="draft-actions">
        {state === 'open' && <><Btn kind="primary" size="sm" icon={kpi ? FloppyDisk : PaperPlaneTilt} onClick={confirm} disabled={busy}>{busy ? 'Đang thực hiện…' : kpi ? 'Lưu KPI' : 'Gửi thư nhắc'}</Btn><Btn kind="plain" size="sm" onClick={() => setState('dropped')} disabled={busy}>Bỏ</Btn></>}
        {state === 'done' && <Tag tone="pos"><CheckCircle size={14} weight="fill" aria-hidden="true" /> {kpi ? 'Đã lưu' : 'Đã gửi yêu cầu'}</Tag>}
        {state === 'dropped' && <Tag>Đã bỏ</Tag>}
      </div>
    </div>
  );
}

export default function TroLy() {
  const { logs } = useStore();
  const ticket = useRef(null);
  const recent = logs.filter((l) => l.event === 'assistant_draft').slice(0, 6);

  const call = async (question, session, again = false) => {
    if (!ticket.current || ticket.current.until < Date.now() + 60000) ticket.current = await assistantTicket();
    let res;
    try {
      res = await fetch(URL_TRO_LY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket: ticket.current, phien: session, cau_hoi: question }), signal: AbortSignal.timeout(120000) });
    } catch { throw new Error('Không gọi được trợ lý. Bạn kiểm tra mạng rồi thử lại.'); }
    const json = await res.json().catch(() => ({}));
    if (json.het_phien && !again) { ticket.current = null; return call(question, session, true); }
    if (!res.ok || !json.output) throw new Error('Trợ lý chưa trả lời được. Bạn thử lại sau ít phút.');
    return { from: json.viec?.length ? 'ai has-drafts' : 'ai', text: json.output, drafts: json.viec || [] };
  };

  return (
    <>
      <PageHeader eyebrow="Phòng Nhân sự" title="Trợ lý HR" sub="Gõ yêu cầu bằng lời. Trợ lý tra dữ liệu và soạn sẵn, bạn bấm nút thì hệ thống mới lưu hoặc gửi." />
      <div className="bento">
        <div className="s-8">
          {URL_TRO_LY ? (
            <Chat ask={call} ideas={GOI_Y} waiting="Đang xử lý…" placeholder="Ví dụ: Nhập KPI tuần này cho Vũ Hải Yến 9 task" hello="Chào bạn! Mình có thể nhập KPI, nhắc việc onboarding và tóm tắt những gì đang chờ bạn xử lý."
              extra={(m) => m.drafts?.map((d) => <Draft key={[d.type, d.employee_id, d.period, d.metric].join('|')} d={d} />)} />
          ) : <Card><Empty>Chưa cài địa chỉ trợ lý (VITE_ASSISTANT_URL).</Empty></Card>}
        </div>
        <div className="s-4" style={{ display: 'grid', gap: 'var(--gap)', alignContent: 'start' }}>
          <Card>
            <CardHead title="Trợ lý làm được gì" />
            <ul className="gap-list">
              <li>Soạn dòng KPI cho một hoặc nhiều người</li>
              <li>Soạn thư nhắc việc onboarding</li>
              <li>Tóm tắt hồ sơ, báo cáo, phản hồi đang chờ</li>
              <li>Tra quy định trong sổ tay</li>
              <li>Không nhận hay loại ứng viên, không xoá dữ liệu, không đổi cài đặt</li>
            </ul>
          </Card>
          <Card>
            <CardHead title="Việc trợ lý đã soạn" />
            {recent.length ? <ul className="gap-list">{recent.map((l) => <li key={l.id}>{l.msg.replace(/^Trợ lý HR soạn, chờ HR xác nhận:\s*/, '')}<small>{when(l.at)}</small></li>)}</ul> : <Empty>Chưa có việc nào.</Empty>}
          </Card>
        </div>
      </div>
    </>
  );
}
