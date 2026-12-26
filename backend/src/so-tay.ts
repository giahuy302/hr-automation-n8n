// Sổ tay nhân viên cho trợ lý hỏi đáp (RAG). n8n đổi chữ thành dãy số ý nghĩa, backend lưu và tìm mục gần nghĩa nhất.
import { Hono } from 'npm:hono@4.6.14';
import { ApiError, execId, getSettings, inTx, log, type Row, sql, text } from './core.ts';

const SIZE = 1024; // số chiều của bge-m3
function vector(v: unknown) {
  if (!Array.isArray(v) || v.length !== SIZE || v.some((n) => typeof n !== 'number' || !Number.isFinite(n))) throw new ApiError(400, `Dãy số ý nghĩa phải có đúng ${SIZE} số.`);
  return `[${v.join(',')}]`;
}

export const soTay = new Hono();

// Đang dùng bản nào, đọc từ tệp nào
soTay.get('/handbook', async (c) => {
  const s = await getSettings(), [n] = await sql`select count(*)::int as count from public.handbook_chunks`;
  return c.json({ ok: true, file_id: text(s.handbook_file_id, 200), version: text(s.handbook_version, 100), count: n.count, hr_email: s.hr_notify_email });
});

// Thay toàn bộ sổ tay trong một lần lưu: lỗi giữa chừng thì bản cũ vẫn còn nguyên
soTay.put('/handbook', async (c) => {
  const b = await c.req.json(), version = text(b.version, 100), list = (Array.isArray(b.chunks) ? b.chunks : []) as Row[];
  if (!version) throw new ApiError(400, 'Thiếu dấu nhận biết phiên bản.');
  if (!list.length || list.length > 300) throw new ApiError(400, 'Sổ tay cần từ 1 đến 300 mục.');
  const rows = list.map((x) => ({ section: text(x.section, 200), content: text(x.content, 4000), embedding: vector(x.embedding) }));
  if (rows.some((x) => !x.section || !x.content)) throw new ApiError(400, 'Có mục sổ tay thiếu tên hoặc nội dung.');
  await inTx('system', async (tx) => {
    await tx`delete from public.handbook_chunks`;
    for (const x of rows) await tx`insert into public.handbook_chunks (section, content, embedding) values (${x.section}, ${x.content}, ${x.embedding}::text::vector)`;
    await tx`update public.app_settings set value = ${tx.json(version)} where key = 'handbook_version'`;
    await log(tx, 'WF2', null, 'handbook_updated', 'success', `Đã nạp sổ tay nhân viên: ${rows.length} mục.`, execId(c));
  });
  return c.json({ ok: true, count: rows.length });
});

// Các mục gần nghĩa nhất với câu hỏi
soTay.post('/handbook/search', async (c) => {
  const b = await c.req.json(), v = vector(b.embedding), limit = Math.min(Math.max(Number(b.limit) || 4, 1), 8);
  const rows = await sql`select section, content, 1 - (embedding <=> ${v}::text::vector) as similarity
                           from public.handbook_chunks order by embedding <=> ${v}::text::vector limit ${limit}`;
  return c.json({ ok: true, count: rows.length, passages: rows.map((x) => ({ section: x.section, content: x.content, similarity: Math.round(Number(x.similarity) * 1000) / 1000 })) });
});
