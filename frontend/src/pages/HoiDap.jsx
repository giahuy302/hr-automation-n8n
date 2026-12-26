import { useEffect, useRef, useState } from 'react';
import { ArrowSquareOut, BookOpenText, PaperPlaneTilt } from '@phosphor-icons/react';
import { useStore } from '../store.jsx';
import { Btn, Card, CardHead, Empty, PageHeader, Tag } from '../components/ui.jsx';
import { when } from '../format.js';
import { Page } from './CongKhai.jsx';

// Chat cần trả lời ngay nên web gọi thẳng luồng HD2 trên n8n, không qua hàng đợi của backend.
const CHAT = import.meta.env.VITE_CHAT_URL || '';
const GOI_Y = ['Em được nghỉ phép mấy ngày?', 'Làm sao để thành nhân viên chính thức?', 'VPN bị rớt thì làm gì?', 'Muốn làm việc từ xa thì đăng ký thế nào?'];

async function ask(question, session) {
  let res;
  try {
    res = await fetch(CHAT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'sendMessage', sessionId: session, chatInput: question }), signal: AbortSignal.timeout(90000) });
  } catch { throw new Error('Không gọi được trợ lý. Bạn kiểm tra mạng rồi thử lại.'); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.output) throw new Error('Trợ lý chưa trả lời được. Bạn thử lại sau ít phút.');
  // Dòng cuối "Nguồn: mục …" được tách ra để hiện thành nhãn
  const m = json.output.match(/^([\s\S]*?)\s*Nguồn:\s*(?:mục\s+)?(.+?)\.?\s*$/i);
  return m && m[1].trim() ? { from: 'ai', text: m[1].trim(), source: m[2].trim() } : { from: 'ai', text: json.output };
}

// Khung chat dùng chung: `ask(câu hỏi, mã phiên)` trả về một tin nhắn, `extra` vẽ thêm phần dưới tin nhắn đó
export function Chat({ ask: call, hello, ideas, placeholder, waiting, extra }) {
  const [list, setList] = useState([{ from: 'ai', text: hello }]), [draft, setDraft] = useState(''), [busy, setBusy] = useState(false);
  const session = useRef(crypto.randomUUID()), log = useRef(null), input = useRef(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [list, busy]);

  const send = async (text) => {
    const q = text.trim();
    if (!q || busy) return;
    setDraft(''); setBusy(true); setList((l) => [...l, { from: 'mine', text: q }]);
    let reply;
    try { reply = await call(q, session.current); } catch (e) { reply = { from: 'ai', text: e.message, failed: true }; }
    setList((l) => [...l, reply]); setBusy(false); input.current?.focus();
  };

  return (
    <Card className="chat">
      <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="Cuộc trò chuyện">
        {list.map((m, i) => (
          <div key={i} className={`chat-msg ${m.from} ${m.failed ? 'failed' : ''}`}>
            <p>{m.text}</p>
            {m.source && <Tag tone="accent"><BookOpenText size={14} aria-hidden="true" /> {m.source}</Tag>}
            {extra?.(m)}
          </div>
        ))}
        {busy && <div className="chat-msg ai" role="status"><p className="muted">{waiting}</p></div>}
      </div>
      {list.length === 1 && <div className="topics">{ideas.map((q) => <button key={q} type="button" className="chip-toggle" onClick={() => send(q)}>{q}</button>)}</div>}
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <input ref={input} className="input" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={500} placeholder={placeholder} aria-label={placeholder} autoComplete="off" />
        <Btn type="submit" kind="primary" icon={PaperPlaneTilt} disabled={busy || !draft.trim()}>Gửi</Btn>
      </form>
    </Card>
  );
}

const ChatSoTay = () => (CHAT
  ? <Chat ask={ask} ideas={GOI_Y} waiting="Đang tra sổ tay…" placeholder="Gõ câu hỏi về quy định công ty" hello="Chào bạn! Mình trả lời các câu hỏi về quy định công ty theo sổ tay nhân viên. Bạn cần hỏi gì?" />
  : <Card><Empty>Chưa cài địa chỉ trợ lý (VITE_CHAT_URL).</Empty></Card>);

// Trang cho nhân viên, mở không cần đăng nhập
export function HoiDapCongKhai() {
  return <Page title="Hỏi đáp, tra cứu" sub="Trợ lý trả lời theo sổ tay nhân viên ABC Tech và ghi rõ lấy từ mục nào."><ChatSoTay /></Page>;
}

// Trong cổng HR: thử trợ lý và xem sổ tay còn thiếu gì
export default function HoiDap() {
  const { logs, settings } = useStore();
  const gaps = logs.filter((l) => l.event === 'handbook_gap').slice(0, 8), last = logs.find((l) => l.event === 'handbook_updated');
  return (
    <>
      <PageHeader eyebrow="Onboarding" title="Hỏi đáp, tra cứu" sub="Nhân viên hỏi, trợ lý AI trả lời theo sổ tay. Câu nào sổ tay chưa ghi sẽ hiện ở đây để bạn bổ sung.">
        {settings.handbook_file_id && <Btn as="a" href={`https://docs.google.com/document/d/${settings.handbook_file_id}/edit`} target="_blank" rel="noreferrer" icon={ArrowSquareOut}>Mở sổ tay</Btn>}
      </PageHeader>
      <div className="bento">
        <div className="s-8"><ChatSoTay /></div>
        <Card className="s-4">
          <CardHead title="Sổ tay chưa trả lời được" meta={last ? `Sổ tay nạp gần nhất ${when(last.at)}` : 'Từ 200 dòng nhật ký gần nhất'} />
          {gaps.length ? <ul className="gap-list">{gaps.map((g) => <li key={g.id}>{g.msg.replace(/^Sổ tay chưa có câu trả lời cho:\s*/, '')}<small>{when(g.at)}</small></li>)}</ul> : <Empty>Chưa có câu nào.</Empty>}
        </Card>
      </div>
    </>
  );
}
