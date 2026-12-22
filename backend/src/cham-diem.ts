// Tính điểm CV từ câu trả lời của AI. AI chỉ xếp mức từng kỹ năng kèm trích dẫn;
// backend kiểm tra trích dẫn có thật trong CV rồi mới cộng điểm theo trọng số của vị trí.
import type { Row } from './core.ts';

const SENSITIVE = /giới tính|nam nữ|tuổi|ngày sinh|hôn nhân|tôn giáo|dân tộc|quốc tịch|khuyết tật|sức khỏe|mang thai|gender|marital|religion|ethnicity|nationality|disability/i;

// Chia 100 điểm theo trọng số, làm tròn sao cho tổng đúng 100
export function rubricOf(skills: Row[]) {
  const list = skills.filter((s) => s.skill && !SENSITIVE.test(s.skill)).slice(0, 20);
  const total = list.reduce((n, s) => n + (Number(s.weight) || 1), 0) || 1;
  const raw = list.map((s) => 100 * (Number(s.weight) || 1) / total);
  const points = raw.map(Math.floor);
  let rest = list.length ? 100 - points.reduce((a, b) => a + b, 0) : 0;
  raw.map((x, i) => [x - points[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest > 0) { points[i]++; rest--; } });
  return list.map((s, i) => ({ id: 'R' + (i + 1), criterion: s.skill as string, max_points: points[i] }));
}

// Tìm object kết quả trong phản hồi của node Gemini, dù là JSON sẵn hay chuỗi JSON
function readAi(ai: unknown): Row | null {
  if (typeof ai === 'string') {
    const a = ai.indexOf('{'), b = ai.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    // Mô hình đôi khi viết dở mã ký tự (\\u1eb thiếu số) làm hỏng cả JSON: bỏ phần dở rồi đọc lại.
    const json = ai.slice(a, b + 1).replace(/\\u(?![0-9a-f]{4})[0-9a-f]{0,3}/gi, '');
    try { return readAi(JSON.parse(json)); } catch { return null; }
  }
  if (!ai || typeof ai !== 'object') return null;
  const o = ai as Row;
  if (typeof o.readable === 'boolean' && Array.isArray(o.criteria)) return o;
  for (const v of Object.values(o)) { const r = readAi(v); if (r) return r; }
  return null;
}

const fold = (s: unknown) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const strings = (v: unknown, n = 20) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x).trim().slice(0, 500)).filter(Boolean))].slice(0, n);

export function chamDiem(skills: Row[], raw: unknown) {
  const a = readAi(raw);
  const cv_text = String(a?.cv_text || '').slice(0, 20000), source = fold(cv_text);
  const readable = !!a?.readable && source.length > 0;
  // Trích dẫn có thể nối bằng dấu …; từng đoạn đều phải nằm trong CV.
  const real = (q: string) => { const parts = q.split(/\.{3,}|…+/u).map(fold).filter(Boolean); return parts.length > 0 && parts.every((p) => p.length >= 3 && source.includes(p)); };
  const criteria = rubricOf(skills).map((r) => {
    const found = (a?.criteria || []).filter((f: Row) => f.criterion_id === r.id), f = found[0] || {};
    const evidence = String(f.evidence_quote || '').trim().slice(0, 1000);
    const verified = readable && found.length === 1 && [0, 1, 2].includes(f.level) && (f.level === 0 || real(evidence));
    const level = verified ? f.level : 0;
    return { skill: r.criterion, level, points: r.max_points * level / 2, max_points: r.max_points, verified, evidence,
      reason: String(f.reason || 'Chưa đủ thông tin.').slice(0, 500), question: String(f.question || '').slice(0, 500) };
  });
  const score = criteria.some((r) => r.verified) ? Math.round(criteria.reduce((n, r) => n + r.points, 0)) : null;
  const issue = a ? (readable ? '' : String(a.limitations || 'AI không đọc được tệp.')) : 'AI không trả kết quả đúng định dạng.';
  let summary = String(a?.summary || '').replace(/\s+/g, ' ').trim();
  if (summary.length > 400) summary = summary.slice(0, 397).replace(/\s+\S*$/, '') + '…';
  return {
    cv_text, score, criteria, issue, summary: readable && summary ? summary : `Cần HR đọc trực tiếp CV. ${issue}`.trim(),
    skills_to_verify: strings(a?.skills_to_verify), questions: strings(criteria.map((r) => r.question)),
    cv_email: String(a?.cv_email || '').slice(0, 254), declared_role: String(a?.declared_role || '').slice(0, 200),
  };
}
