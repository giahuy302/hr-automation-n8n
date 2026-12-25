import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, CheckCircle, FilePdf, PaperPlaneTilt, Star, WarningCircle } from '@phosphor-icons/react';
import { Mark } from '../auth.jsx';
import { Btn, Card, CardHead, Tag } from '../components/ui.jsx';
import { HR_EMAIL } from '../constants.js';
import { publicGet, publicPost } from '../lib/api.js';
import { date, shortDate, time, weekday } from '../format.js';

// Trang cho ứng viên và nhân viên, mở không cần đăng nhập.
// Ba trang sau mở từ link có chữ ký trong email; backend kiểm tra chữ ký rồi mới trả dữ liệu.

export function Page({ title, sub, wide, children }) {
  useEffect(() => { document.title = `${title} · ABC Tech`; }, [title]);
  return (
    <main className={`public ${wide ? 'wide' : ''}`}>
      <div className="brand"><Mark /><span><b>ABC Tech</b><small>Phòng Nhân sự</small></span></div>
      <header><h1>{title}</h1>{sub && <p className="page-sub">{sub}</p>}</header>
      {children}
      <p className="public-foot">Cần hỗ trợ? Viết cho chúng tôi: <a className="link" href={`mailto:${HR_EMAIL}`}>{HR_EMAIL}</a></p>
    </main>
  );
}
function Notice({ tone = 'pos', title, children }) {
  const Icon = tone === 'pos' ? CheckCircle : WarningCircle;
  return <Card><div className={`notice ${tone}`} role="status"><Icon size={28} weight="fill" aria-hidden="true" /><div><b>{title}</b>{children && <p>{children}</p>}</div></div></Card>;
}
// Tải dữ liệu theo link rồi gửi biểu mẫu, dùng chung cho các trang
function useLinked(path) {
  const [params] = useSearchParams();
  const auth = useMemo(() => Object.fromEntries(params), [params]);
  const [state, setState] = useState({ loading: true });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState('');
  useEffect(() => {
    let live = true;
    publicGet(path, auth).then((data) => live && setState({ data }), (e) => live && setState({ failed: e.message }));
    return () => { live = false; };
  }, [path, auth]);
  const submit = async (body) => {
    setBusy(true); setError('');
    try { setDone((await publicPost(path, body)).message || 'Đã gửi.'); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return { ...state, auth, busy, error, setError, done, submit };
}
const Err = ({ children }) => (children ? <p className="login-error" role="alert">{children}</p> : null);

// ================= Nộp hồ sơ =================
export function UngTuyen() {
  const [params, setParams] = useSearchParams();
  const [jobs, setJobs] = useState(null), [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(null), [file, setFile] = useState(null);
  const picked = params.get('vi-tri');
  useEffect(() => { publicGet('/jobs').then((r) => setJobs(r.jobs), (e) => setFailed(e.message)); }, []);
  const job = jobs?.find((j) => j.job_id === picked) || jobs?.[0];

  const submit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set('job_id', job.job_id); form.set('consent', String(form.get('consent') === 'on'));
    if (!file) { setError('Bạn đính kèm CV dạng PDF, JPG hoặc PNG.'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('CV tối đa 10 MB.'); return; }
    form.set('cv', file);
    setBusy(true); setError('');
    try { setSent({ id: (await publicPost('/applications', form)).candidate_id, email: form.get('email'), job: job.title }); window.scrollTo(0, 0); }
    catch (x) { setError(x.message); } finally { setBusy(false); }
  };

  if (sent) return (
    <Page title="Đã nhận hồ sơ của bạn">
      <Notice title={`Mã hồ sơ ${sent.id} · ${sent.job}`}>Thư xác nhận sẽ tới {sent.email} trong ít phút. Bộ phận Tuyển dụng xem xét hồ sơ và báo bước tiếp theo qua email này.</Notice>
    </Page>
  );
  if (failed || (jobs && !jobs.length)) return <Page title="Ứng tuyển"><Notice tone="warn" title={failed || 'Hiện chưa có vị trí nào đang tuyển.'} /></Page>;
  if (!jobs) return <Page title="Ứng tuyển"><p className="muted">Đang tải các vị trí…</p></Page>;
  return (
    <Page wide title="Ứng tuyển tại ABC Tech" sub="Chọn vị trí, để lại email và đính kèm một tệp CV.">
      <div className="apply">
        <section aria-label="Vị trí đang tuyển" className="job-list">
          {jobs.map((j) => (
            <button key={j.job_id} type="button" className="job-option" aria-pressed={j.job_id === job.job_id} onClick={() => setParams({ 'vi-tri': j.job_id }, { replace: true })}>
              <b>{j.title}</b><small>{j.department} · tuyển {j.headcount} người</small>
              {j.job_id === job.job_id && <>{j.description && <p>{j.description}</p>}<span className="skills">{j.skills.map((s) => <Tag key={s}>{s}</Tag>)}</span></>}
            </button>
          ))}
        </section>
        <Card>
          <CardHead title={`Hồ sơ cho vị trí ${job.title}`} />
          <form className="public-form" onSubmit={submit}>
            <div className="form-grid">
              <label className="field wide"><span>Họ và tên</span><input className="input" name="full_name" required minLength={2} maxLength={120} autoComplete="name" /></label>
              <label className="field"><span>Email liên hệ</span><input className="input" type="email" name="email" required maxLength={254} autoComplete="email" /></label>
              <label className="field"><span>Số điện thoại <small>(không bắt buộc)</small></span><input className="input" type="tel" name="phone" maxLength={30} autoComplete="tel" /></label>
            </div>
            <label className="file-drop">
              <FilePdf size={26} weight="light" aria-hidden="true" />
              <span><b>{file ? file.name : 'Chọn tệp CV'}</b><small>{file ? `${(file.size / 1048576).toFixed(1)} MB, bấm để đổi tệp` : 'PDF, JPG hoặc PNG, tối đa 10 MB'}</small></span>
              <input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => { setFile(e.target.files[0] || null); setError(''); }} />
            </label>
            <label className="field"><span>Lời giới thiệu <small>(không bắt buộc)</small></span><textarea className="input" name="cover_letter" maxLength={4000} style={{ minHeight: 96 }} /></label>
            <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            <label className="check consent"><input type="checkbox" name="consent" required /> <span>Tôi đồng ý để ABC Tech lưu và xử lý hồ sơ cho mục đích tuyển dụng. AI hỗ trợ đối chiếu kỹ năng trong CV; người của phòng Tuyển dụng quyết định kết quả.</span></label>
            <Err>{error}</Err>
            <Btn type="submit" kind="primary" className="block" icon={PaperPlaneTilt} disabled={busy}>{busy ? 'Đang gửi hồ sơ…' : 'Gửi hồ sơ'}</Btn>
          </form>
        </Card>
      </div>
    </Page>
  );
}

// ================= Chọn giờ phỏng vấn =================
export function ChonLich() {
  const { data: d, loading, failed, auth, busy, error, setError, done, submit } = useLinked('/schedule');
  const [choice, setChoice] = useState(''), [note, setNote] = useState('');
  const title = 'Chọn giờ phỏng vấn';
  if (loading) return <Page title={title}><p className="muted">Đang mở lời mời…</p></Page>;
  if (failed) return <Page title={title}><Notice tone="warn" title={failed}>Hãy mở lại link trong thư mời mới nhất.</Notice></Page>;
  if (done) return <Page title={title}><Notice title={done} /></Page>;
  if (d.state !== 'open') {
    const text = {
      answered: d.choice === 'slot' ? `Bạn đã chọn ${time(d.chosen_start)}, ${weekday(d.chosen_start)} ${date(d.chosen_start)}.` : 'Bạn đã gửi lựa chọn cho lời mời này.',
      expired: 'Lời mời này đã hết hạn.', closed: 'Lời mời này không còn hiệu lực.',
    }[d.state];
    return <Page title={title}><Notice tone={d.state === 'answered' ? 'pos' : 'warn'} title={text}>{d.state === 'answered' ? 'Cần đổi, bạn trả lời email xác nhận giúp chúng tôi.' : 'Nếu vẫn quan tâm đến vị trí này, bạn trả lời email để được hẹn giờ khác.'}</Notice></Page>;
  }
  const days = Object.entries(Object.groupBy ? Object.groupBy(d.slots, (s) => date(s.start)) : d.slots.reduce((o, s) => ({ ...o, [date(s.start)]: [...(o[date(s.start)] || []), s] }), {}));
  return (
    <Page title={title} sub={`Chào ${d.full_name}, buổi phỏng vấn vị trí ${d.job_title} dài ${d.minutes} phút, qua Google Meet.`}>
      <Card>
        <form className="public-form" onSubmit={(e) => { e.preventDefault(); if (!choice) { setError('Bạn chọn một khung giờ.'); return; } submit({ ...auth, choice, note }); }}>
          <fieldset className="slots"><legend>Giờ Việt Nam (UTC+7). Trả lời trước {time(d.expires_at)}, {shortDate(d.expires_at)}.</legend>
            {days.map(([day, slots]) => (
              <div className="slot-day" key={day}><b>{weekday(slots[0].start)}<small>{day}</small></b>
                {slots.map((s) => <button type="button" key={s.start} className="chip-toggle" aria-pressed={choice === s.start} onClick={() => { setChoice(s.start); setError(''); }}>{time(s.start)} – {time(s.end)}</button>)}
              </div>
            ))}
            <div className="slot-day"><b>Khác</b>
              <button type="button" className="chip-toggle" aria-pressed={choice === 'other'} onClick={() => setChoice('other')}>Tôi cần giờ khác</button>
              <button type="button" className="chip-toggle" aria-pressed={choice === 'withdraw'} onClick={() => setChoice('withdraw')}>Tôi xin rút hồ sơ</button>
            </div>
          </fieldset>
          <label className="field"><span>Lời nhắn <small>(không bắt buộc)</small></span><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={choice === 'other' ? 'Ví dụ: tôi rảnh sau 17:00 các ngày trong tuần' : ''} /></label>
          <Err>{error}</Err>
          <Btn type="submit" kind="primary" className="block" icon={CalendarCheck} disabled={busy}>{busy ? 'Đang gửi…' : choice === 'withdraw' ? 'Rút hồ sơ' : choice === 'other' ? 'Gửi đề nghị' : 'Xác nhận giờ này'}</Btn>
        </form>
      </Card>
    </Page>
  );
}

// ================= Báo cáo đầu việc onboarding =================
export function BaoCao() {
  const { data: t, loading, failed, auth, busy, error, setError, done, submit } = useLinked('/task');
  const [files, setFiles] = useState([]), [note, setNote] = useState(''), [link, setLink] = useState('');
  const title = 'Báo cáo đầu việc';
  if (loading) return <Page title={title}><p className="muted">Đang mở đầu việc…</p></Page>;
  if (failed) return <Page title={title}><Notice tone="warn" title={failed}>Hãy mở lại link trong thư nhắc việc mới nhất.</Notice></Page>;
  if (done) return <Page title={title}><Notice title={done} /></Page>;
  if (t.status === 'done') return <Page title={title}><Notice title="HR đã duyệt xong đầu việc này.">{t.task_name}</Notice></Page>;
  if (t.status === 'submitted') return <Page title={title}><Notice title="Bạn đã nộp, HR đang kiểm tra.">Kết quả sẽ gửi về email của bạn.</Notice></Page>;
  const go = (result) => {
    if (result === 'done' && t.require_proof && !files.length && !link.trim()) { setError('Báo hoàn thành thì cần ít nhất một tệp hoặc một link để HR kiểm tra.'); return; }
    if (files.length > 3) { setError('Tối đa 3 tệp mỗi lần nộp.'); return; }
    const f = new FormData();
    for (const [k, v] of Object.entries({ ...auth, result, note, link })) f.append(k, v);
    files.forEach((x) => f.append('files', x));
    submit(f);
  };
  return (
    <Page title={t.task_name} sub={`${t.full_name} · ${t.task_id}`}>
      <Card>
        <div className="public-form">
          <div><Tag tone={t.days_left < 0 ? 'neg' : t.days_left <= 1 ? 'warn' : 'accent'}>{t.days_left < 0 ? `Quá hạn ${-t.days_left} ngày` : t.days_left === 0 ? 'Hết hạn hôm nay' : `Còn ${t.days_left} ngày`} · hạn {t.due_date.split('-').reverse().join('/')}</Tag></div>
          {t.hr_review === 'returned' && t.hr_note && <p className="login-error">HR đã trả lại lần trước: {t.hr_note}</p>}
          <label className="field"><span>Kết quả, hoặc lý do nếu chưa xong</span><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={3000} style={{ minHeight: 96 }} placeholder="Ví dụ: đã đọc tài liệu quy trình và ghi lại 5 điểm chính" /></label>
          <label className="file-drop">
            <FilePdf size={26} weight="light" aria-hidden="true" />
            <span><b>{files.length ? files.map((f) => f.name).join(', ') : 'Chọn tệp bằng chứng'}</b><small>Ảnh chụp, PDF hoặc tài liệu. Tối đa 3 tệp, mỗi tệp 10 MB</small></span>
            <input type="file" multiple onChange={(e) => { setFiles([...e.target.files]); setError(''); }} />
          </label>
          <label className="field"><span>Hoặc dán link kết quả</span><input className="input" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label>
          <Err>{error}</Err>
          <div className="public-actions">
            <Btn kind="primary" icon={CheckCircle} disabled={busy} onClick={() => go('done')}>{busy ? 'Đang gửi…' : 'Đã hoàn thành'}</Btn>
            <Btn disabled={busy} onClick={() => go('not_yet')}>Chưa xong</Btn>
          </div>
        </div>
      </Card>
    </Page>
  );
}

// ================= Phản hồi hằng tuần =================
const STARS = ['', 'Rất không hài lòng', 'Chưa hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'];
export function PhanHoiTuan() {
  const { data: d, loading, failed, auth, busy, error, setError, done, submit } = useLinked('/feedback');
  const [stars, setStars] = useState(0), [message, setMessage] = useState(''), [support, setSupport] = useState(false);
  const title = 'Tuần làm việc của bạn';
  if (loading) return <Page title={title}><p className="muted">Đang mở biểu mẫu…</p></Page>;
  if (failed) return <Page title={title}><Notice tone="warn" title={failed}>Hãy mở lại link trong thư mới nhất.</Notice></Page>;
  if (done) return <Page title={title}><Notice title={done} /></Page>;
  if (d.sent) return <Page title={title}><Notice title={`Bạn đã gửi phản hồi cho tuần ${d.period}.`} /></Page>;
  return (
    <Page title={title} sub={`Chào ${d.full_name}, đây là phản hồi cho tuần ${d.period}. Chỉ phòng Nhân sự đọc được.`}>
      <Card>
        <form className="public-form" onSubmit={(e) => { e.preventDefault(); if (!stars) { setError('Bạn chọn mức độ hài lòng.'); return; } submit({ ...auth, satisfaction: stars, message, support }); }}>
          <fieldset className="stars"><legend>Mức độ hài lòng</legend>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} sao, ${STARS[n]}`} aria-pressed={stars === n} onClick={() => { setStars(n); setError(''); }}><Star size={34} weight={n <= stars ? 'fill' : 'light'} /></button>)}
            <span className="muted">{STARS[stars]}</span>
          </fieldset>
          <label className="field"><span>Điều gì đang tốt, điều gì đang vướng?</span><textarea className="input" required minLength={5} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} style={{ minHeight: 120 }} /></label>
          <label className="check"><input type="checkbox" checked={support} onChange={(e) => setSupport(e.target.checked)} /> Tôi muốn HR trao đổi trực tiếp</label>
          <Err>{error}</Err>
          <Btn type="submit" kind="primary" className="block" icon={PaperPlaneTilt} disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi phản hồi'}</Btn>
        </form>
      </Card>
    </Page>
  );
}
