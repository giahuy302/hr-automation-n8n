// Phiên đăng nhập của HR: trình duyệt giữ mã phiên do backend cấp. Mở nhiều tab thì các tab dùng chung một phiên.
const KEY = 'hr-session';
const listeners = new Set();

export function getSession() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s?.token && new Date(s.expires_at) > new Date() ? s : null;
  } catch { return null; }
}
export function setSession(s) {
  if (s) localStorage.setItem(KEY, JSON.stringify({ token: s.token, email: s.email, expires_at: s.expires_at }));
  else localStorage.removeItem(KEY);
  listeners.forEach((fn) => fn(s || null));
}
// Báo khi đăng nhập hoặc đăng xuất, kể cả ở tab khác
export function onSession(fn) {
  const other = (e) => { if (e.key === KEY || e.key === null) fn(getSession()); };
  listeners.add(fn); window.addEventListener('storage', other);
  return () => { listeners.delete(fn); window.removeEventListener('storage', other); };
}
