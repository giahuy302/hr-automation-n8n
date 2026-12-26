// Nạp credential và 16 luồng của đồ án vào n8n. Chạy mỗi lần n8n khởi động, nhưng chỉ nạp lại khi có thay đổi.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const { HR_EMAIL, PORTAL_URL, SO_TAY_FILE_ID, KHOA_BACKEND, KHOA_GEMINI } = process.env;
const NHOM = ['chung', 'tuyen-dung', 'onboarding', 'phan-hoi', 'hoi-dap']; // ban-cu là bản giữa kỳ, giữ để đối chiếu, không nạp
const NHO = '/home/node/.n8n/hr-automation.json', TAM = '/tmp/hr-nap';

// Trong repo để sẵn email và địa chỉ mẫu, tới đây mới thay bằng giá trị trong .env
const luong = NHOM.flatMap((n) => readdirSync(`/luong/${n}`).filter((f) => f.endsWith('.json')).map((f) => {
  const w = JSON.parse(readFileSync(`/luong/${n}/${f}`, 'utf8').replaceAll('hr@abctech.example', HR_EMAIL).replaceAll('http://localhost:5173', PORTAL_URL));
  return w;
}));
const bat = luong.map((w) => w.id).filter((id) => id !== 'hrHD1NapSoTay001' || SO_TAY_FILE_ID); // chưa khai báo sổ tay trên Google Docs thì để HD1 tắt
const credential = [
  ['hrBackendApiKey1', 'Backend HR (API key)', 'httpHeaderAuth', { name: 'x-api-key', value: KHOA_BACKEND }],
  ['hrGeminiXoayKey1', 'Gemini xoay 3 key (qua endpoint)', 'googlePalmApi', { host: 'http://api:8000/api/gemini', apiKey: KHOA_GEMINI }],
  ['hrOllamaNoiBo01', 'AI nội bộ (Ollama)', 'ollamaApi', { baseUrl: 'http://ollama:11434' }],
];
const google = [ // chỉ tạo ô trống ở lần đầu; bạn dán Client ID và bấm đăng nhập trong n8n, lần sau không ghi đè
  ['fw6f1aLTh9rJ2pbq', 'Gmail account', 'gmailOAuth2', {}],
  ['zS7x6xNhJMoIo83s', 'Google Calendar account', 'googleCalendarOAuth2Api', {}],
  ['7hF7yoih5CImFHH5', 'Google Drive account', 'googleDriveOAuth2Api', {}],
];

const cu = existsSync(NHO) ? JSON.parse(readFileSync(NHO, 'utf8')) : {};
const dau = createHash('sha256').update(JSON.stringify([luong, bat, credential])).digest('hex');
if (cu.dau === dau) { console.log('Luồng không đổi, mở n8n luôn.'); process.exit(0); }

const n8n = (...a) => new Promise((ok, loi) => execFile('n8n', a, (e, out, err) => (e ? loi(new Error(`Không chạy được n8n ${a.join(' ')}\n${out}${err}`)) : ok())));
rmSync(TAM, { recursive: true, force: true }); mkdirSync(`${TAM}/luong`, { recursive: true, mode: 0o700 });
try {
  const nap = [...credential, ...(cu.google ? [] : google)].map(([id, name, type, data]) => ({ id, name, type, data }));
  writeFileSync(`${TAM}/credential.json`, JSON.stringify(nap), { mode: 0o600 });
  luong.forEach((w) => writeFileSync(`${TAM}/luong/${w.id}.json`, JSON.stringify(w)));
  console.log('Đang nạp luồng vào n8n, lần đầu mất khoảng một phút...');
  await n8n('import:credentials', `--input=${TAM}/credential.json`);
  await n8n('import:workflow', '--separate', `--input=${TAM}/luong`);
  const cho = [...bat]; // bật ba luồng một lượt cho nhanh
  await Promise.all([1, 2, 3].map(async () => { for (let id; (id = cho.shift());) await n8n('publish:workflow', `--id=${id}`); }));
  writeFileSync(NHO, JSON.stringify({ dau, google: true }));
  console.log(`Đã nạp ${luong.length} luồng, bật ${bat.length}.`);
} finally { rmSync(TAM, { recursive: true, force: true }); }
