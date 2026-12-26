// Kho tệp riêng nằm trên ổ đĩa của máy chủ. Muốn mở tệp phải có link do backend ký, link tự hết hạn.
import { Hono } from 'npm:hono@4.6.14';
import { ApiError, checkLink, INTERNAL, sign, text } from './core.ts';

const ROOT = Deno.env.get('FILES_DIR') || '/data/files';
const base = (name: string) => (Deno.env.get(name) || 'http://localhost:8000/api').replace(/\/+$/, '');
const PUBLIC_API = base('PUBLIC_API_URL'), INTERNAL_API = base('INTERNAL_API_URL');
const BUCKETS = ['cv', 'proofs'];
const MIME: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg' };

// Chỉ nhận đường dẫn dạng thu-muc/ten-tep.duoi, không cho đi ngược ra ngoài kho
function place(bucket: string, path: string) {
  if (!BUCKETS.includes(bucket) || !/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(path) || path.includes('..')) throw new ApiError(404, 'Không tìm thấy tệp này.');
  return `${ROOT}/${bucket}/${path}`;
}
const scope = (bucket: string, path: string, until: number) => `tep|${bucket}/${path}|${until}`;

// ---------- nhận tệp tải lên ----------
const TYPES: [string, string, number[]][] = [
  ['application/pdf', 'pdf', [0x25, 0x50, 0x44, 0x46]], ['image/png', 'png', [0x89, 0x50, 0x4e, 0x47]], ['image/jpeg', 'jpg', [0xff, 0xd8, 0xff]],
];
// Nhận loại tệp theo nội dung thật, không tin phần đuôi tên tệp
export async function readUpload(file: File, only?: string[]) {
  if (file.size > 10 * 1024 * 1024) throw new ApiError(413, 'Mỗi tệp tối đa 10 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const known = TYPES.find(([, , magic]) => magic.every((b, i) => bytes[i] === b));
  if (only && !(known && only.includes(known[0]))) throw new ApiError(400, 'Chỉ nhận tệp PDF, JPG hoặc PNG.');
  const ext = (file.name.match(/\.([a-z0-9]{1,8})$/i)?.[1] || 'bin').toLowerCase();
  return { bytes, mime: known?.[0] || 'application/octet-stream', ext: known?.[1] || ext };
}

export async function putFile(bucket: string, path: string, bytes: Uint8Array) {
  const file = place(bucket, path);
  try {
    await Deno.mkdir(file.slice(0, file.lastIndexOf('/')), { recursive: true });
    await Deno.writeFile(file + '.tam', bytes); await Deno.rename(file + '.tam', file); // ghi xong mới đổi tên, không để lại tệp dở dang
  } catch (e) { console.error('kho tệp', e); throw new ApiError(502, 'Chưa lưu được tệp. Bạn thử lại sau ít phút.'); }
}

// Link cho người dùng mở bằng trình duyệt; n8n thì tải qua mạng nội bộ, không phụ thuộc tên miền
export const fileUrlN8n = (bucket: string, path: string) => fileUrl(bucket, path, 900, INTERNAL_API);
export async function fileUrl(bucket: string, path: string, seconds = 300, api = PUBLIC_API): Promise<string> {
  await Deno.stat(place(bucket, path)).catch(() => { throw new ApiError(502, 'Chưa mở được tệp trong kho lưu trữ.'); });
  const until = Date.now() + seconds * 1000, k = await sign(INTERNAL.link_secret, scope(bucket, path, until));
  return `${api}/files/${bucket}/${path}?until=${until}&k=${k}`;
}

// ---------- mở tệp bằng link đã ký ----------
export const files = new Hono();
files.get('/:bucket/:path{.+}', async (c) => {
  const { bucket, path } = c.req.param(), until = Number(c.req.query('until')) || 0, file = place(bucket, path);
  await checkLink(INTERNAL, scope(bucket, path, until), text(c.req.query('k'), 64));
  if (until < Date.now()) throw new ApiError(403, 'Link mở tệp đã hết hạn. Mở lại từ cổng HR.');
  const bytes = await Deno.readFile(file).catch(() => { throw new ApiError(404, 'Không tìm thấy tệp này.'); });
  const mime = MIME[path.split('.').at(-1)!.toLowerCase()];
  return new Response(bytes, { headers: {
    'content-type': mime || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store',
    'content-disposition': `${mime ? 'inline' : 'attachment'}; filename="${path.split('/').at(-1)}"`,
  } });
});
