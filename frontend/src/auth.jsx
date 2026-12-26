import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { SignIn } from '@phosphor-icons/react';
import { login, logout } from './lib/api.js';
import { getSession, onSession } from './lib/session.js';
import { Btn } from './components/ui.jsx';
import { HR_EMAIL } from './constants.js';

// Đăng nhập bằng tài khoản của phòng Nhân sự (bảng hr_users, không có đăng ký).
// Backend kiểm tra mật khẩu và phiên ở mọi yêu cầu; phiên hết hạn thì tự quay về trang đăng nhập.
const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="10" fill="var(--navy)" />
      <path d="M9 22 16 9l7 13" fill="none" stroke="#dce8f2" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11.8 17.5h8.4" stroke="#dce8f2" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Splash({ children }) {
  return <div className="splash"><Mark /><p>{children}</p></div>;
}

function Login() {
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    const name = user.trim();
    if (!name || !password) { setError('Nhập tài khoản và mật khẩu.'); return; }
    const email = name.toLowerCase() === 'admin' ? HR_EMAIL : name;
    setBusy(true); setError('');
    try { await login(email, password); } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-core">
          <div className="brand"><Mark /><span><b>ABC Tech</b><small>Phòng Nhân sự</small></span></div>
          <h1>Đăng nhập cổng HR</h1>
          <label className="field"><span>Tài khoản</span>
            <input className="input" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" placeholder="admin hoặc email" autoFocus />
          </label>
          <label className="field"><span>Mật khẩu</span>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          {error && <p className="login-error" role="alert">{error}</p>}
          <Btn as="button" type="submit" kind="primary" className="block" icon={SignIn} disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</Btn>
        </div>
      </form>
    </main>
  );
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(getSession);
  useEffect(() => onSession(setSession), []);
  const value = useMemo(() => session && { session, email: session.email, signOut: logout }, [session]);
  if (!session) return <Login />;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
