import { getSession, setSession } from './session.js';

// Mọi dữ liệu đi qua backend (thư mục backend/). Web không đọc hay ghi thẳng vào database.
const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

async function send(method, path, { body, token } = {}) {
  const form = body instanceof FormData;
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { ...(body && !form ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw Object.assign(new Error(json.message || `Máy chủ báo lỗi ${res.status}.`), { status: res.status });
  return json;
}

// ---------- cổng HR: kèm phiên đăng nhập, backend kiểm tra quyền HR ----------
async function hr(method, path, body) {
  const token = getSession()?.token;
  if (!token) { setSession(null); throw new Error('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.'); }
  try { return await send(method, '/hr' + path, { body, token }); }
  catch (e) { if (e.status === 401 && getSession()?.token === token) setSession(null); throw e; } // backend không nhận phiên này nữa thì về trang đăng nhập
}
export const login = async (email, password) => setSession(await send('POST', '/auth/login', { body: { email, password } }));
export async function logout() {
  const token = getSession()?.token;
  setSession(null);
  if (token) await send('POST', '/auth/logout', { body: {}, token }).catch(() => {}); // mất mạng thì phiên tự hết hạn
}
export const dataVersion = async () => (await hr('GET', '/version')).version;
export const fetchData = async () => (await hr('GET', '/data')).data;
export const decideCandidate = (id, decision, note) => hr('POST', `/candidates/${id}/decision`, { decision, note });
export const remindCandidate = (id) => hr('POST', `/candidates/${id}/reminder`, {});
export const hireCandidate = (id, note) => hr('POST', `/candidates/${id}/hire`, { note });
export const reviewTask = (id, decision, note) => hr('POST', `/tasks/${id}/review`, { decision, note });
export const remindEmployee = (id) => hr('POST', `/employees/${id}/reminder`, {});
export const assistantTicket = async () => (await hr('POST', '/assistant/ticket', {})).ticket;
export const decideFeedback = (id, decision, note) => hr('POST', `/feedback/${id}/decision`, { decision, note });
// Thao tác chỉ đổi dữ liệu, ứng với một hàm hr_* trong database
export const command = async (name, args) => (await hr('POST', `/commands/${name}`, args)).data;

// Tệp gốc nằm trong kho riêng: xin link tạm rồi mở ở tab mới (mở tab trước để trình duyệt không chặn)
export async function openPrivateFile(kind, id, index = 0) {
  const tab = window.open('', '_blank');
  try {
    const r = await hr('GET', kind === 'cv' ? `/candidates/${id}/cv` : `/tasks/${id}/proof`);
    const url = kind === 'cv' ? r.url : r.files[index]?.url;
    if (!url) throw new Error('Không tìm thấy tệp này.');
    if (tab) tab.location = url; else window.location = url;
  } catch (e) { tab?.close(); throw e; }
}

// ---------- trang công khai: ứng viên và nhân viên, không cần tài khoản ----------
export const publicGet = (path, params) => send('GET', `/public${path}${params ? '?' + new URLSearchParams(params) : ''}`);
export const publicPost = (path, body) => send('POST', `/public${path}`, { body });
