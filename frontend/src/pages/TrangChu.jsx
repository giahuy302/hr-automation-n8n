import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mark } from '../auth.jsx';
import { HR_EMAIL } from '../constants.js';
import { publicGet } from '../lib/api.js';
import '../trang-chu.css';

// Trang giới thiệu cho ứng viên, mở ở địa chỉ gốc. Vị trí tuyển dụng lấy từ hệ thống nên HR mở hay đóng vị trí thì trang tự đổi.
// Chỉ nói điều ứng viên cần biết; cách phòng Nhân sự xét hồ sơ không đưa lên đây.

const STEPS = [
  ['Vài phút', 'Bạn gửi CV', 'Chọn vị trí, để lại email và đính kèm một tệp.'],
  ['Qua email', 'Nhận phản hồi', 'Được mời hay chưa phù hợp, bạn đều nhận được thư.'],
  ['Một lần bấm', 'Chọn giờ hẹn', 'Thư mời có sẵn các khung giờ trống để bạn chọn.'],
  ['45 phút', 'Phỏng vấn', 'Qua Google Meet, link nằm trong thư xác nhận.'],
  ['9:00 sáng', 'Ngày đầu tiên', 'Nhận máy tính, tài khoản và gặp người đồng hành.'],
];
const BENEFITS = [
  ['Lương thử việc, 90 ngày', '85% lương chính thức'],
  ['Phụ cấp ăn trưa', '800.000 đồng mỗi tháng'],
  ['Nghỉ phép có lương', '12 ngày mỗi năm'],
  ['Làm từ xa, sau thử việc', '2 ngày mỗi tuần'],
  ['Khoá học bên ngoài', 'tới 5.000.000 đồng mỗi năm'],
];
const FAQ = [
  ['CV cần ở dạng nào?', 'Một tệp PDF, JPG hoặc PNG, tối đa 10 MB. Lời giới thiệu và số điện thoại không bắt buộc.'],
  ['Không khung giờ nào hợp thì sao?', 'Trong trang chọn giờ có mục “Tôi cần giờ khác”. Chúng tôi sẽ liên hệ để hẹn lại.'],
  ['Tôi nộp nhiều vị trí được không?', 'Được. Bạn nộp riêng cho từng vị trí, mỗi vị trí một lần.'],
  ['Tôi muốn rút hồ sơ?', 'Chọn “Tôi xin rút hồ sơ” trong trang chọn giờ, hoặc trả lời email của chúng tôi.'],
];

// Địa chỉ trang dùng dấu # nên không đặt link neo được, phải cuộn bằng lệnh
const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

function Roles({ jobs, failed }) {
  const [open, setOpen] = useState(null);
  const current = open === null ? jobs?.[0]?.job_id : open;
  if (failed) return <p className="lp-roles-note" role="alert">{failed}</p>;
  if (!jobs) return <p className="lp-roles-note">Đang tải các vị trí…</p>;
  if (!jobs.length) return <p className="lp-roles-note">Hiện chưa có vị trí nào đang tuyển. Bạn quay lại sau nhé.</p>;
  return jobs.map((j) => {
    const on = j.job_id === current;
    return (
      <div key={j.job_id} className="lp-role">
        <button type="button" aria-expanded={on} onClick={() => setOpen(on ? '' : j.job_id)}>
          <span><b>{j.title}</b><small>{j.department}</small></span><small>cần {j.headcount} người</small>
        </button>
        {on && (
          <div className="lp-role-more">
            {j.description && <p>{j.description}</p>}
            {j.skills.length > 0 && <p><b>Kỹ năng cần có:</b> {j.skills.join(', ')}</p>}
            <Link to={`/ung-tuyen?vi-tri=${encodeURIComponent(j.job_id)}`}>Nộp hồ sơ vị trí này</Link>
          </div>
        )}
      </div>
    );
  });
}

export default function TrangChu() {
  const [jobs, setJobs] = useState(null), [failed, setFailed] = useState('');
  useEffect(() => { publicGet('/jobs').then((r) => setJobs(r.jobs), (e) => setFailed(e.message)); }, []);
  useEffect(() => { const cu = document.title; document.title = 'ABC Tech tuyển dụng'; return () => { document.title = cu; window.scrollTo(0, 0); }; }, []);
  const apply = <Link to="/ung-tuyen" className="lp-cta">Nộp hồ sơ</Link>;

  return (
    <div className="lp">
      <header className="lp-wrap lp-top">
        <Link to="/" className="lp-brand"><Mark /><span>ABC Tech tuyển dụng</span></Link>
        <nav aria-label="Trong trang này">
          <button type="button" onClick={() => goTo('cac-buoc')}>Các bước</button>
          <button type="button" onClick={() => goTo('quyen-loi')}>Quyền lợi</button>
          <button type="button" onClick={() => goTo('hoi-dap')}>Hỏi đáp</button>
        </nav>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-wrap lp-two">
            <div className="lp-lead">
              <h1><span>Gửi một tệp CV.</span> <span>Tự chọn giờ phỏng vấn.</span></h1>
              <p>ABC Tech đang mở {jobs?.length ? `${jobs.length} vị trí` : 'nhiều vị trí'}. Bạn không cần tạo tài khoản, mọi cập nhật đều gửi qua email.</p>
              {apply}
            </div>
            <div className="lp-roles"><h2>Bạn quan tâm vị trí nào?</h2><Roles jobs={jobs} failed={failed} /></div>
          </div>
        </section>

        <section id="cac-buoc" className="lp-wrap lp-block">
          <h2>Từ lúc gửi CV đến ngày đầu đi làm</h2>
          <ol className="lp-steps">{STEPS.map(([when, name, note]) => <li key={name}><span>{when}</span><b>{name}</b><p>{note}</p></li>)}</ol>
        </section>

        <section id="quyen-loi" className="lp-dark">
          <div className="lp-wrap lp-two">
            <div><h2>Những điều bạn được nhận, ghi rõ từ đầu</h2><p>Gửi xe tại toà nhà và các khoá học trong danh mục đào tạo do công ty trả toàn bộ.</p></div>
            <dl>{BENEFITS.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
          </div>
        </section>

        <section id="hoi-dap" className="lp-wrap lp-block lp-two">
          <div className="lp-lead">
            <h2>Trước khi bạn gửi</h2>
            <p>Còn điều gì chưa rõ, bạn viết cho chúng tôi: <a href={`mailto:${HR_EMAIL}`}>{HR_EMAIL}</a></p>
            {apply}
          </div>
          <div className="lp-faq">{FAQ.map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </section>
      </main>

      <footer className="lp-foot"><div className="lp-wrap"><p>© {new Date().getFullYear()} ABC Tech</p><Link to="/tong-quan">Cổng Nhân sự</Link></div></footer>
    </div>
  );
}
