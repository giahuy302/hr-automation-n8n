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

