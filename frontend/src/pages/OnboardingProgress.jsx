import { onboarding } from '../derive.js';
import { useStore } from '../store.jsx';
import { Avatar, Card, CardHead, Empty, PageHeader, Ring, Tag } from '../components/ui.jsx';
import { daysBetween, shortDate, today } from '../format.js';

const DOT_LABEL = { done: 'xong', submitted: 'chờ duyệt', late: 'quá hạn', blocked: 'bị vướng', pending: 'đang làm' };

export default function OnboardingProgress() {
  const { employees, tasks, jobById, settings } = useStore();
  const people = onboarding(employees, tasks).filter((p) => p.status === 'probation').sort((a, b) => b.start.localeCompare(a.start));
  const ending = people.filter((p) => daysBetween(today(), p.probationEnd) <= 30).sort((a, b) => a.probationEnd.localeCompare(b.probationEnd));
  const withTasks = people.filter((p) => p.total);
  const avg = withTasks.length ? Math.round((withTasks.reduce((n, p) => n + p.done / p.total, 0) / withTasks.length) * 100) : 0;

  return (
    <>
      <PageHeader eyebrow="Onboarding" title="Tiến độ" sub={<><b>{people.length} nhân viên</b> đang thử việc, {ending.length} người hết thử việc trong 30 ngày tới. Trung bình mỗi người đã xong <b>{avg}%</b> checklist.</>} />
      <div className="bento">
        <Card span={12}>
          <CardHead title="Tiến độ từng người" meta="Mỗi ô là một đầu việc trong checklist, đưa chuột vào để xem tên">
            <div className="legend">
              <span><i style={{ background: 'var(--navy)' }} />Xong</span>
              <span><i style={{ background: 'var(--sky)' }} />Chờ duyệt</span>
              <span><i style={{ background: 'var(--neg-bg)', boxShadow: 'inset 0 0 0 2px var(--neg)' }} />Quá hạn</span>
              <span><i style={{ background: 'var(--warn-bg)', boxShadow: 'inset 0 0 0 2px var(--warn)' }} />Bị vướng</span>
              <span><i style={{ background: 'var(--mist-2)' }} />Đang làm</span>
            </div>
          </CardHead>
          {people.length === 0 && <Empty>Không có ai đang thử việc. Xác nhận nhận việc ở trang Ứng viên thì hồ sơ tự tạo.</Empty>}
          {people.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th style={{ paddingLeft: 0 }}>Nhân viên</th><th>Checklist</th><th className="n">Hoàn thành</th><th>Quản lý · buddy</th><th>Công cụ</th></tr></thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.id}>
                      <td style={{ paddingLeft: 0 }}><div className="person"><Avatar name={p.name} /><div><b>{p.name}</b><small>{jobById[p.job]?.title} · vào {shortDate(p.start)}</small></div></div></td>
                      <td><div className="dots" style={{ flexWrap: 'wrap', maxWidth: 360 }}>{p.tasks.map((t) => <i key={t.id} className={t.state} title={`${t.name}: ${DOT_LABEL[t.state]}`} />)}</div></td>
                      <td className="n"><Ring value={p.total ? p.done / p.total : 0} size={48} stroke={5} label={`${p.done}/${p.total} đầu việc`} /></td>
                      <td className="muted">{p.manager || '—'} · {p.buddy || '—'}</td>
                      <td style={{ paddingRight: 0 }}>{p.tools === 'confirmed' ? <Tag tone="pos">Đã cấp đủ</Tag> : <Tag tone="warn">Chờ IT</Tag>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card span={12}>
          <CardHead title="Sắp hết thử việc" meta={`Trong 30 ngày tới, tính ${settings.probation_days || 90} ngày kể từ ngày vào làm. Đủ điều kiện thì hệ thống tự chuyển chính thức lúc 09:00.`} />
          {ending.length === 0 && <Empty>Không có ai hết thử việc trong 30 ngày tới.</Empty>}
          <div className="list two-col">
            {ending.map((p) => {
              const days = daysBetween(today(), p.probationEnd), rest = p.total - p.done;
              return (
                <div className="item" key={p.id}>
                  <Avatar name={p.name} size={36} />
                  <div className="item-main"><div className="item-title">{p.name}</div><div className="item-sub">{p.total && !rest ? 'Đã xong checklist' : `Còn ${rest} đầu việc checklist`}</div></div>
                  <span className="num item-end" style={{ fontWeight: 700 }}>{shortDate(p.probationEnd)}<small> · {days < 0 ? `quá ${-days} ngày` : days === 0 ? 'hôm nay' : `còn ${days} ngày`}</small></span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </>
  );
}
