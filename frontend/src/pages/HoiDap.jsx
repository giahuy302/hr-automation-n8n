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

