import { useState } from 'react';
import { PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { kpiSeries } from '../derive.js';
import { useStore } from '../store.jsx';
import { Btn, Card, CardHead, Dialog, Empty, PageHeader, Segmented, Select, useRun } from '../components/ui.jsx';
import { KpiLines, SERIES } from '../components/charts.jsx';
import { isoWeek } from '../format.js';

const rateOf = (k) => Math.round((k.actual / k.target) * 100);

const EMPTY_KPI = { emp: '', period: '', metric: '', target: '', actual: '', unit: '' };
function KpiDialog({ value, onClose, onSaved }) {
  const { employees, kpi, saveKpi } = useStore();
  const [run, busy] = useRun();
  const [f, setF] = useState(value);
  const editing = !!value.id;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const metrics = [...new Set(kpi.filter((k) => !f.emp || k.emp === f.emp).map((k) => k.metric))];
  const save = async () => {
    const row = { ...f, period: f.period.trim().toUpperCase(), metric: f.metric.trim(), unit: f.unit.trim(), target: Number(f.target), actual: Number(f.actual) };
    if (!row.emp || !row.metric || !row.unit || !(row.target > 0) || !(row.actual >= 0) || f.actual === '') return;
    if (await run(() => saveKpi(row), `Đã lưu KPI ${row.metric} tuần ${row.period.slice(6)}`, 'Chưa lưu được KPI')) { onSaved?.(row.period); onClose(); }
  };
  const people = employees.filter((e) => e.status !== 'resigned');
  return (
    <Dialog open onClose={() => !busy && onClose()} title={editing ? 'Sửa KPI' : 'Nhập KPI'}
      actions={<><Btn kind="plain" onClick={onClose} disabled={busy}>Huỷ</Btn><Btn kind="primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu KPI'}</Btn></>}>
      <p>Mỗi nhân viên một dòng cho mỗi chỉ tiêu trong một tuần; nhập lại cùng chỉ tiêu và tuần sẽ ghi đè số cũ. AI dùng số này khi phân tích phản hồi.</p>
      <div className="form-grid">
        <label className="field wide"><span>Nhân viên</span>
          <select className="input" value={f.emp} onChange={set('emp')} disabled={editing}>
            <option value="">Chọn nhân viên</option>
            {people.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.id}</option>)}
          </select>
        </label>
        <label className="field"><span>Tuần <small>(YYYY-Www)</small></span><input className="input" value={f.period} onChange={set('period')} disabled={editing} placeholder={isoWeek(Date.now())} /></label>
        <label className="field"><span>Đơn vị</span><input className="input" value={f.unit} onChange={set('unit')} placeholder="ticket, task, lượt…" /></label>
        <label className="field wide"><span>Chỉ tiêu</span>
          <input className="input" value={f.metric} onChange={set('metric')} disabled={editing} list="kpi-metrics" placeholder="Ví dụ: Ticket đã xử lý" />
          <datalist id="kpi-metrics">{metrics.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
        <label className="field"><span>Mục tiêu</span><input className="input" type="number" min="0" step="any" value={f.target} onChange={set('target')} /></label>
        <label className="field"><span>Thực tế</span><input className="input" type="number" min="0" step="any" value={f.actual} onChange={set('actual')} /></label>
      </div>
    </Dialog>
  );
}

export default function Kpi() {
  const { kpi, employeeById, deleteKpi } = useStore();
  const [run, busy] = useRun();
  const { names, data, periods } = kpiSeries(kpi, employeeById);
  const allPeriods = [...new Set(kpi.map((k) => k.period))].sort().reverse();
  const [period, setPeriod] = useState(allPeriods[0] || '');
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const shown = allPeriods.includes(period) ? period : allPeriods[0];
  const rows = kpi.filter((k) => k.period === shown).sort((a, b) => a.emp.localeCompare(b.emp) || a.metric.localeCompare(b.metric));
  const prevOf = (k) => kpi.filter((x) => x.emp === k.emp && x.metric === k.metric && x.period < k.period).sort((a, b) => b.period.localeCompare(a.period))[0];
  const below = rows.filter((k) => rateOf(k) < 100).length;
  const [only, setOnly] = useState('below');
  const list = only === 'below' && below ? rows.filter((k) => rateOf(k) < 100).sort((a, b) => rateOf(a) - rateOf(b)) : rows;

  return (
    <>
      <PageHeader eyebrow="Phản hồi & KPI" title="KPI" sub={shown ? <>Tuần {shown.slice(6)} có <b>{new Set(rows.map((k) => k.emp)).size} nhân viên</b> được nhập số liệu, <b>{below} chỉ tiêu</b> chưa đạt mục tiêu. AI đọc KPI cùng tuần khi phân tích phản hồi.</> : 'Chưa có số liệu KPI. AI đọc KPI cùng tuần khi phân tích phản hồi.'}>
        <Btn kind="primary" icon={Plus} onClick={() => setEditing({ ...EMPTY_KPI, period: isoWeek(Date.now()) })}>Nhập KPI</Btn>
      </PageHeader>
      <div className="bento">
        {data.length > 0 && <Card span={12}>
          <CardHead title="Xu hướng theo tuần" meta={`Tỷ lệ đạt mục tiêu ${periods[0].slice(5)}–${periods.at(-1).slice(5)}, tối đa 3 người có số liệu gần nhất`} />
          <KpiLines data={data} names={names} height={260} />
          <div className="legend" style={{ marginTop: 12 }}>
            {names.map((n, i) => <span key={n}><i style={{ background: SERIES[i] }} />{n}</span>)}
            <span>Nét đứt: mục tiêu 100%</span>
          </div>
        </Card>}
        <Card span={12}>
          {allPeriods.length > 0 ? (
            <>
              <CardHead title="Số liệu từng chỉ tiêu" meta="Mỗi dòng là một chỉ tiêu của một nhân viên trong tuần">
                {below > 0 && <Segmented label="Lọc chỉ tiêu" value={only} onChange={setOnly} options={[{ value: 'below', label: `Chưa đạt (${below})` }, { value: 'all', label: `Tất cả (${rows.length})` }]} />}
                <Select label="Chọn tuần" value={shown} onChange={setPeriod} options={allPeriods.map((p) => ({ value: p, label: `Tuần ${p.slice(6)} · ${p.slice(0, 4)}` }))} />
              </CardHead>
              <div className="table-wrap">
                <table>
                  <thead><tr><th style={{ paddingLeft: 0 }}>Nhân viên</th><th>Chỉ tiêu</th><th className="n">Thực tế</th><th className="n">Tỷ lệ</th><th className="n">So với kỳ trước</th><th className="n" style={{ paddingRight: 0 }}><span className="sr-only">Thao tác</span></th></tr></thead>
                  <tbody>
                    {list.map((k) => {
                      const p = prevOf(k), d = p ? rateOf(k) - rateOf(p) : null;
                      return (
                        <tr key={k.id}>
                          <td style={{ paddingLeft: 0, fontWeight: 600 }}>{employeeById[k.emp]?.name || k.emp}</td>
                          <td className="muted">{k.metric}</td>
                          <td className="n num">{k.actual}<small> /{k.target} {k.unit}</small></td>
                          <td className="n num" style={{ fontWeight: 700 }}>{rateOf(k)}%</td>
                          <td className="n num" style={{ fontWeight: 600, color: d > 0 ? 'var(--pos)' : d < 0 ? 'var(--neg)' : 'var(--ink-3)' }}>{d == null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)} điểm`}</td>
                          <td className="n" style={{ paddingRight: 0 }}>
                            <span className="row-actions">
                              <button className="icon-btn sm" onClick={() => setEditing({ ...k, target: String(k.target), actual: String(k.actual) })} aria-label={`Sửa KPI ${k.metric}`} title="Sửa"><PencilSimple size={16} /></button>
                              <button className="icon-btn sm" onClick={() => setRemoving(k)} aria-label={`Xoá KPI ${k.metric}`} title="Xoá"><Trash size={16} /></button>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : <Empty>Chưa có KPI nào. Bấm “Nhập KPI” để thêm số liệu tuần này.</Empty>}
        </Card>
      </div>
      {editing && <KpiDialog value={editing} onClose={() => setEditing(null)} onSaved={setPeriod} />}
      <Dialog open={!!removing} onClose={() => !busy && setRemoving(null)} title="Xoá dòng KPI này?"
        actions={<><Btn kind="plain" onClick={() => setRemoving(null)} disabled={busy}>Huỷ</Btn>
          <Btn kind="danger" disabled={busy} onClick={async () => { if (await run(() => deleteKpi(removing), 'Đã xoá dòng KPI', 'Chưa xoá được KPI')) setRemoving(null); }}>{busy ? 'Đang xoá…' : 'Xoá'}</Btn></>}>
        {removing && <p>{employeeById[removing.emp]?.name} · {removing.metric} · tuần {removing.period.slice(6)}: {removing.actual}/{removing.target} {removing.unit}. Không khôi phục được sau khi xoá.</p>}
      </Dialog>
    </>
  );
}
