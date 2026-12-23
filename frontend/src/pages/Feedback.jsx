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

