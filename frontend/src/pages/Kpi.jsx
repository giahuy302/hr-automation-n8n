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
