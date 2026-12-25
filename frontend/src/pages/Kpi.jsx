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
