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
