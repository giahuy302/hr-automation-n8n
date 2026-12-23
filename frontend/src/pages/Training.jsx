import { useState } from 'react';
import { useStore } from '../store.jsx';
import { Avatar, Card, CardHead, Empty, PageHeader, Progress, Segmented, Tag } from '../components/ui.jsx';
import { shortDate, today } from '../format.js';

const isLate = (t) => t.status !== 'completed' && t.due && t.due < today();
function CourseTag({ t }) {
  if (t.status === 'completed') return <Tag tone="pos">{t.done ? `Xong ${shortDate(t.done)}` : 'Đã xong'}</Tag>;
  if (isLate(t)) return <Tag tone="neg">Trễ từ {shortDate(t.due)}</Tag>;
  return <Tag>{t.due ? `Hạn ${shortDate(t.due)}` : 'Không có hạn'}</Tag>;
}

export default function Training() {
  const { trainings, employeeById, courses, courseById, jobById } = useStore();
  const [show, setShow] = useState('open');
  const all = trainings.filter((t) => employeeById[t.emp] && employeeById[t.emp].status !== 'resigned');
  const open = all.filter((t) => t.status !== 'completed'), late = all.filter(isLate);
  const picked = show === 'late' ? late : show === 'open' ? open : all;
  const people = [...new Set(picked.map((t) => t.emp))].map((id) => {
    const mine = all.filter((t) => t.emp === id);
    return { ...employeeById[id], done: mine.filter((t) => t.status === 'completed').length, total: mine.length, list: picked.filter((t) => t.emp === id).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')) };
  }).sort((a, b) => b.list.filter(isLate).length - a.list.filter(isLate).length || a.name.localeCompare(b.name));
  const catalog = courses.map((c) => ({ ...c, learning: open.filter((t) => t.course === c.id).length, finished: all.filter((t) => t.course === c.id && t.status === 'completed').length }))
    .sort((a, b) => b.learning + b.finished - (a.learning + a.finished) || a.id.localeCompare(b.id));

  return (
    <>
      <PageHeader eyebrow="Onboarding" title="Đào tạo" sub={<><b>{open.length} khoá học</b> chưa hoàn thành{late.length ? <>, trong đó <b>{late.length} khoá</b> đã trễ hạn</> : ''}. Khoá học tự hoàn thành khi HR duyệt xong các đầu việc của khoá đó.</>}>
        <Segmented label="Lọc khoá học" value={show} onChange={setShow} options={[{ value: 'open', label: `Chưa xong (${open.length})` }, { value: 'late', label: `Trễ hạn (${late.length})` }, { value: 'all', label: `Tất cả (${all.length})` }, { value: 'catalog', label: 'Danh mục' }]} />
      </PageHeader>

      <div className="bento top">
        {show !== 'catalog' && people.length === 0 && <Card span={12}><Empty>{show === 'late' ? 'Không có khoá học nào trễ hạn.' : 'Mọi khoá học đã hoàn thành.'}</Empty></Card>}
        {show !== 'catalog' && people.map((p) => (
          <Card span={6} key={p.id}>
            <div className="person" style={{ marginBottom: 14 }}>
              <Avatar name={p.name} size={40} />
              <div style={{ flex: 1, minWidth: 0 }}><b>{p.name}</b><small className="muted">{jobById[p.job]?.title} · xong {p.done}/{p.total} khoá</small></div>
              <div style={{ width: 120, flex: 'none' }}><Progress value={p.done} total={p.total} /></div>
            </div>
            <div className="list">
              {p.list.map((t) => {
                const c = courseById[t.course];
                return (
                  <div className="item" key={t.id} style={{ minHeight: 52, padding: '8px 0' }}>
                    <div className="item-main"><div className="item-title" style={{ fontWeight: 500 }}>{c?.name || t.course}</div>{c?.hours ? <div className="item-sub">{c.hours} giờ</div> : null}</div>
                    <CourseTag t={t} />
                  </div>
                );
              })}
            </div>
          </Card>
        ))}

        {show === 'catalog' && <Card span={12}>
          <CardHead title="Danh mục khoá học" meta="AI chỉ được gợi ý thêm khoá có trong danh mục này" />
          <div className="table-wrap">
            <table>
              <thead><tr><th style={{ paddingLeft: 0 }}>Khoá học</th><th className="n">Thời lượng</th><th className="n">Đang học</th><th className="n" style={{ paddingRight: 0 }}>Đã xong</th></tr></thead>
              <tbody>
                {catalog.map((c) => (
                  <tr key={c.id}>
                    <td style={{ paddingLeft: 0 }}><b style={{ fontWeight: 600 }}>{c.name}</b> <small className="muted">· {c.id}</small></td>
                    <td className="n num">{c.hours ? `${c.hours} giờ` : '—'}</td>
                    <td className="n num">{c.learning || '—'}</td>
                    <td className="n num" style={{ paddingRight: 0 }}>{c.finished || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>}
      </div>
    </>
  );
}
