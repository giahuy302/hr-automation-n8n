// Cổng HR: đọc toàn bộ dữ liệu một lần và các thao tác chỉ đổi dữ liệu (không gửi thư).
import { Hono } from 'npm:hono@4.6.14';
import { ApiError, type Row, sql, type Tx } from './core.ts';

export const hrData = new Hono<{ Variables: { email: string } }>();

const list = (table: string, order: string, limit = 5000) => `(select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select * from public.${table} order by ${order} limit ${limit}) x)`;
const TABLES: Record<string, string> = {
  jobs: list('jobs', 'job_id'), skills: list('job_skills', 'job_id, position'), candidates: list('candidates', 'candidate_id'),
  analyses: list('cv_analyses', 'analyzed_at'), interviews: list('interviews', 'starts_at'), events: list('candidate_events', 'occurred_at, event_id'),
  employees: list('employees', 'employee_id'), tasks: list('onboarding_tasks', 'due_date, task_id'), trainings: list('trainings', 'due_on'),
  courses: list('courses', 'course_id'), kpi: list('kpi_records', 'period, employee_id'), feedback: list('feedback', 'submitted_on desc, feedback_id desc'),
  actions: list('support_actions', 'action_id'), logs: list('automation_logs', 'logged_at desc', 200),
  templates: list('onboarding_templates', 'due_offset_days, template_id'),
  settings: `(select jsonb_agg(to_jsonb(x)) from public.app_settings x where key <> 'link_secret')`,
};
const DATA_SQL = 'select ' + Object.entries(TABLES).map(([k, q]) => `${q} as "${k}"`).join(', ');
hrData.get('/data', async (c) => c.json({ ok: true, data: (await sql.unsafe(DATA_SQL))[0] }));

// Dấu thay đổi: database báo mỗi khi dữ liệu đổi (kênh data_changed), web hỏi số này vài giây một lần và chỉ tải lại khi số khác đi.
let version = Date.now();
await sql.listen('data_changed', () => { version++; }, () => { version++; }); // nối lại sau khi mất kết nối cũng tính là có thay đổi
hrData.get('/version', (c) => c.json({ ok: true, version }));

// Mỗi thao tác ứng với một hàm trong database; hàm tự kiểm tra dữ liệu và quyền HR.
const COMMANDS: Record<string, (tx: Tx, a: Row) => Promise<Row[]>> = {
  hr_mark_interviewed: (tx, a) => tx`select public.hr_mark_interviewed(${a.p_candidate_id}, ${a.p_note ?? null}) as r`,
  hr_reopen_candidate: (tx, a) => tx`select public.hr_reopen_candidate(${a.p_candidate_id}, ${a.p_note ?? null}) as r`,
  hr_save_settings: (tx, a) => tx`select public.hr_save_settings(${tx.json(a.p_values)}) as r`,
  hr_save_job: (tx, a) => tx`select public.hr_save_job(${a.p_job_id ?? null}, ${a.p_title}, ${a.p_department}, ${a.p_headcount}, ${a.p_description ?? null}, ${a.p_hiring_manager ?? null}, ${tx.array((a.p_skills || []).map(String))}, ${a.p_copy_templates_from ?? null}) as r`,
  hr_set_job_status: (tx, a) => tx`select public.hr_set_job_status(${a.p_job_id}, ${a.p_status}) as r`,
  hr_save_kpi: (tx, a) => tx`select public.hr_save_kpi(${a.p_employee_id}, ${a.p_period}, ${a.p_metric}, ${a.p_target}, ${a.p_actual}, ${a.p_unit}) as r`,
  hr_delete_kpi: (tx, a) => tx`select public.hr_delete_kpi(${a.p_kpi_id}) as r`,
  hr_set_action_status: (tx, a) => tx`select public.hr_set_action_status(${a.p_action_id}, ${a.p_status}, ${a.p_note ?? null}) as r`,
  hr_save_template: (tx, a) => tx`select public.hr_save_template(${a.p_template_id ?? null}, ${a.p_job_id}, ${a.p_task_name}, ${a.p_category}, ${a.p_owner_role}, ${a.p_due_offset_days}, ${a.p_course_id ?? null}, ${a.p_required ?? true}) as r`,
  hr_retire_template: (tx, a) => tx`select public.hr_retire_template(${a.p_template_id}) as r`,
};
hrData.post('/commands/:name', async (c) => {
  const run = COMMANDS[c.req.param('name')];
  if (!run) throw new ApiError(404, 'Không có thao tác này.');
  const args = await c.req.json();
  const result = await sql.begin(async (tx: Tx) => {
    await tx`select set_config('app.hr_email', ${c.get('email')}, true), set_config('app.actor', 'hr', true)`;
    return (await run(tx, args))[0].r;
  });
  return c.json({ ok: true, data: result });
});
