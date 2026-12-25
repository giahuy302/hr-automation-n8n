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
