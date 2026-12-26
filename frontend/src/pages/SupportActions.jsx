import { useState } from 'react';
import { Check } from '@phosphor-icons/react';
import { useStore } from '../store.jsx';
import { Avatar, Btn, Card, Dialog, Empty, PageHeader, Segmented, Tag, useRun } from '../components/ui.jsx';
import { shortDate, today } from '../format.js';

const ACTION_STATE = { pending_approval: ['Chờ duyệt', 'accent'], in_progress: ['Đang làm', 'warn'], done: ['Đã xong', 'pos'], cancelled: ['Đã huỷ', 'neutral'] };
export default function SupportActions() {
  const { actions, employeeById, setActionStatus } = useStore();
  const [run, busy] = useRun();
  const [pending, setPending] = useState(null);
  const [note, setNote] = useState('');
  const open = (a, status) => { setNote(''); setPending({ a, status }); };
  const isOpen = (a) => ['pending_approval', 'in_progress'].includes(a.status);
  const isLate = (a) => isOpen(a) && a.due && a.due < today();
  const active = actions.filter(isOpen), lateList = actions.filter(isLate), closed = actions.filter((a) => !isOpen(a));
  const [show, setShow] = useState(active.length ? 'open' : 'closed');
  const list = [...{ open: active, late: lateList, closed }[show]].sort((a, b) => (show === 'closed' ? (b.due || '').localeCompare(a.due || '') : (a.due || '').localeCompare(b.due || '')) || a.id.localeCompare(b.id));
  return (
    <>
      <PageHeader eyebrow="Phản hồi & KPI" title="Việc hỗ trợ" sub={<>{active.length ? <><b>{active.length} việc</b> đang làm{lateList.length ? <>, trong đó <b>{lateList.length} việc</b> đã trễ hạn</> : ''}. </> : 'Không còn việc nào đang làm. '}Mỗi việc được tạo khi HR duyệt đề xuất từ phản hồi của nhân viên.</>}>
        <Segmented label="Lọc việc hỗ trợ" value={show} onChange={setShow} options={[{ value: 'open', label: `Đang làm (${active.length})` }, { value: 'late', label: `Trễ hạn (${lateList.length})` }, { value: 'closed', label: `Đã đóng (${closed.length})` }]} />
      </PageHeader>
      <Card>
        {list.length === 0 && <Empty>{actions.length === 0 ? 'Chưa có việc hỗ trợ nào. Duyệt một đề xuất ở trang Phản hồi thì việc sẽ hiện ở đây.' : { open: 'Không còn việc nào đang làm.', late: 'Không có việc nào trễ hạn.', closed: 'Chưa có việc nào đã đóng.' }[show]}</Empty>}
        <div className="list">
          {list.map((a) => {
            const [label, tone] = isLate(a) ? ['Trễ hạn', 'neg'] : ACTION_STATE[a.status] || [a.status, 'neutral'];
            const e = employeeById[a.emp] || { name: a.emp };
            return (
              <div className="item support-item" key={a.id}>
                <Avatar name={e.name} size={36} />
                <div className="item-main"><div className="item-title">{a.title}</div><div className="item-sub">{a.id} · {e.name} · phụ trách: {a.owner}{a.due ? ` · hạn ${shortDate(a.due)}` : ''}{a.fb ? ` · từ ${a.fb}` : ''}</div></div>
                <Tag tone={tone}>{label}</Tag>
                {isOpen(a) && <>
                  <Btn size="sm" icon={Check} onClick={() => open(a, 'done')}>Xong</Btn>
                  <Btn size="sm" kind="plain" onClick={() => open(a, 'cancelled')}>Huỷ</Btn>
                </>}
              </div>
            );
          })}
        </div>
        <Dialog open={!!pending} onClose={() => !busy && setPending(null)} title={pending ? (pending.status === 'done' ? `Đánh dấu xong ${pending.a.id}?` : `Huỷ ${pending.a.id}?`) : ''}
          actions={<><Btn kind="plain" onClick={() => setPending(null)} disabled={busy}>Đóng</Btn>
            <Btn kind={pending?.status === 'done' ? 'primary' : 'danger'} disabled={busy}
              onClick={async () => { if (await run(() => setActionStatus(pending.a, pending.status, note.trim()), pending.status === 'done' ? `Đã đánh dấu xong ${pending.a.id}` : `Đã huỷ ${pending.a.id}`, 'Chưa cập nhật được việc hỗ trợ')) setPending(null); }}>
              {busy ? 'Đang lưu…' : pending?.status === 'done' ? 'Đánh dấu xong' : 'Huỷ việc này'}</Btn></>}>
          {pending && <>
            <p>{pending.a.title}</p>
            <p className="muted" style={{ fontSize: 13 }}>Chỉ cập nhật trong hệ thống, không gửi email.</p>
            <label className="field"><span>Ghi chú <small>(không bắt buộc)</small></span><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} style={{ minHeight: 64 }} /></label>
          </>}
        </Dialog>
      </Card>
    </>
  );
}
