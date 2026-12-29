// @ts-check
// Daemon DeskPocket: phục vụ giao diện và nhận tin qua SSE + POST. Bảo mật: docs/ARCHITECTURE.md mục 6–7.
import http from 'node:http';
import fs, { realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VERSION, FROM_UI, check } from '../src/wire.js';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { checkHost, checkOrigin, newToken, staticPath } from './security.js';
import { createAccounts } from './accounts.js';
import { sweep } from './rundir.js';
import { byteRange } from './made.js';

const args = process.argv.slice(2);
const portAt = args.indexOf('--port');
const PORT = portAt >= 0 ? Number(args[portAt + 1]) : 5180;
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) { console.error('--port phải là số nguyên từ 1 đến 65535.'); process.exit(1); }
const ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webm': 'video/webm' };
const TOKEN = newToken();
const MAX_BODY = 1024 * 1024;
/**
 * CSP của app: script chỉ từ chính daemon, không gửi được gì ra ngoài. Style viết thẳng còn nhiều nên phải cho 'unsafe-inline';
 * phông lấy từ Google Fonts. `frame-src 'self'` là thứ chặn trang HTML do agent tạo tự chuyển hướng (location, meta refresh, link) để
 * mang dữ liệu ra ngoài: CSP của chính trang đó không cấm được việc này, sandbox cũng không. Đừng nới. Sản phẩm HTML của agent chạy trong src/frame.html, có CSP riêng, không dùng chung quyền của trang.
 */
const APP = {
  'Content-Security-Policy': ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
    "img-src 'self' data:", "connect-src 'self'", "media-src 'self' https://purrplecat-audio.pages.dev", "frame-src 'self'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'"].join('; '),
  'X-Frame-Options': 'DENY',
};
const FRAME = {
  'Content-Security-Policy': ['sandbox allow-scripts', "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:',
    "form-action 'none'", "base-uri 'none'", "frame-ancestors 'self'"].join('; '),
  'X-Frame-Options': 'SAMEORIGIN',
};

/** @type {import('node:http').ServerResponse|null} */
let sse = null;
/** @param {import('node:http').ServerResponse} res @param {object} msg */
const send = (res, msg) => res.write(`data: ${JSON.stringify(msg)}\n\n`);
/** Gửi tới kết nối đang hoạt động; không có thì bỏ. @param {object} msg */
const emit = (msg) => { if (sse) send(sse, msg); };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const accounts = createAccounts({
  home: os.homedir(), // các instance Claude Code nằm ở đây (~/.claude, ~/.claude-<tên>); danh sách tab ở ~/.deskpocket
  claude: path.join(HERE, 'node_modules', '@anthropic-ai', `claude-agent-sdk-${process.platform}-${process.arch}`, process.platform === 'win32' ? 'claude.exe' : 'claude'), // đi kèm SDK
  query, emit, spawn,
});
accounts.refresh();

/** Trang ở cổng khác trên localhost vẫn gửi được cookie (SameSite không xét cổng). @param {import('node:http').IncomingMessage} req */
const fromOtherSite = (req) => (req.headers.origin !== undefined && !checkOrigin(req.headers.origin, PORT)) ||
  (req.headers['sec-fetch-site'] !== undefined && req.headers['sec-fetch-site'] !== 'same-origin');

/** @param {import('node:http').IncomingMessage} req */
const hasCookie = (req) => (req.headers.cookie ?? '').split(/;\s*/).includes(`dp=${TOKEN}`);

/** @param {import('node:http').ServerResponse} res @param {number} code @param {object} [body] */
function json(res, code, body) {
  if (res.headersSent) return;
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(body ? JSON.stringify(body) : undefined);
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
function events(req, res) {
  const old = sse;
  if (old) { send(old, { t: 'bye', reason: 'other-tab' }); old.end(); sse = null; accounts.disconnectAll(); } // tin "đã dừng" không tới trang cũ hay mới: bàn sắp được phát lại
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  sse = res;
  send(res, { t: 'welcome', version: VERSION, accounts: accounts.list(), ext: path.join(ROOT, 'extension') }); // `ext`: chỗ của tiện ích trên máy này, để trang đưa cho người dùng chép
  accounts.play(); // bàn đã lưu, tới trước mọi tin về card mới
  accounts.refresh(3600_000); // tab chưa đăng nhập thì hỏi lại ngay (có thể vừa đăng nhập trong terminal); còn lại mỗi giờ, để thấy model mới
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  res.on('close', () => {
    clearInterval(ping);
    if (sse === res) { sse = null; accounts.disconnectAll(); } // kết nối đã bị thay thì không đụng session của tab mới
  });
}

/**
 * Đọc thân yêu cầu, tối đa `max` byte, rồi gọi `done`; quá thì trả 413.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {number} max @param {(body: Buffer) => void} done
 */
function read(req, res, max, done) {
  let size = 0, dead = false;
  /** @type {Buffer[]} */ let chunks = [];
  req.on('data', (c) => {
    size += c.length;
    if (size > max) { if (!dead) { dead = true; chunks = []; json(res.setHeader('Connection', 'close'), 413); } return; } // đọc bỏ phần còn lại để bên gửi nhận được mã lỗi
    chunks.push(c);
  });
  req.on('end', () => { if (!dead) done(Buffer.concat(chunks)); });
}
/** @param {string} code */
const attErr = (code) => ({ t: 'err', req: null, message: code, code }); // lời do giao diện chọn

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
function msg(req, res) {
  if (!checkOrigin(req.headers.origin, PORT)) return json(res, 403);
  const mine = sse; // trang đang nối lúc tin tới
  read(req, res, MAX_BODY, (body) => {
    let m;
    try { m = JSON.parse(body.toString()); } catch { return json(res, 400, { t: 'err', req: null, message: 'Tin không phải JSON' }); }
    const error = check(FROM_UI, m);
    if (error) return json(res, 400, { t: 'err', req: m?.req ?? null, message: error });
    // không trang nào đang xem (hoặc trang khác vừa chiếm) thì không chạy gì: sẽ không có ai duyệt hay dừng nó
    if (!sse || sse !== mine) return json(res, 409, { t: 'err', req: m.req, message: 'Trang này chưa nối với DeskPocket. Hãy thử lại.' });
    /** Tin về tài khoản và công tắc `auto` tới `accounts`; `files`, `dirs` chạy ở tab đầu danh sách; còn lại tới tài khoản của tin. @type {Record<string, (m: any) => Promise<{ok: boolean, message?: string, code?: string, id?: string, list?: string[]}>>|undefined} */
    const fns = m.t.startsWith('acct-') || m.t === 'auto' ? accounts.handle : m.t === 'files' || m.t === 'dirs' ? accounts.first() : accounts.of(m.acct);
    if (!fns) return json(res, 200, { t: 'err', req: m.req, message: 'Tab này không còn.' });
    fns[m.t](m).then(
      (r) => json(res, 200, r.ok ? { t: 'ok', req: m.req, ...(r.id ? { id: r.id } : {}), ...(r.list ? { list: r.list } : {}) } : { t: 'err', req: m.req, message: r.message, ...(r.code ? { code: r.code } : {}) }),
      (e) => { console.error(e); json(res, 500, { t: 'err', req: m.req, message: 'Daemon gặp lỗi.' }); },
    );
  });
}

const ATT_HTTP = /** @type {Record<string, number>} */ ({ 'att-too-big': 413, 'att-huge': 413, 'att-full': 507, 'att-disk': 507, 'att-offline': 409, 'att-tab': 404 });
/**
 * Nhận một file đính kèm: thân là byte thô, `dp-acct` là tab, `dp-name` là tên file. Cùng các lớp với /msg (Host và cookie ở `handle`,
 * Origin ở đây, phải có trang đang nối), xét trước khi nhận byte nào vì file có thể được ghi ra đĩa. Kho, loại và trần: daemon/blobs.js.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 */
function blob(req, res) {
  if (!checkOrigin(req.headers.origin, PORT)) return json(res, 403);
  const mine = sse, store = accounts.blobs(req.headers['dp-acct']);
  let name = '', dead = false;
  try { name = decodeURIComponent(String(req.headers['dp-name'] ?? '')); } catch {} // tên hỏng: dùng tên chung
  const w = mine && store ? store.receive(name) : null;
  const no = (/** @type {string} */ code) => { dead = true; w?.abort(); json(res.setHeader('Connection', 'close'), ATT_HTTP[code] ?? 400, attErr(code)); };
  req.on('data', (c) => { const code = dead || !w ? null : w.write(c); if (code) no(code); }); // bị từ chối: đọc bỏ phần còn lại để bên gửi nhận được mã lỗi
  req.on('end', () => {
    if (dead || !w) return;
    if (sse !== mine || accounts.blobs(req.headers['dp-acct']) !== store) return no(sse !== mine ? 'att-offline' : 'att-tab'); // đổi trong lúc nhận
    dead = true;
    const r = w.end();
    json(res, r.code ? ATT_HTTP[r.code] ?? 400 : 200, r.code ? attErr(r.code) : r);
  });
  req.on('close', () => { if (!dead) { dead = true; w?.abort(); } }); // bên gửi bỏ đi giữa chừng
  if (!w) no(mine ? 'att-tab' : 'att-offline');
}

/** Ảnh gốc do công cụ trả về (daemon/shots.js). Nội dung là của người ngoài: đúng kiểu theo chữ ký, mở riêng ra cũng không chạy được gì. @param {import('node:http').ServerResponse} res @param {string} id */
function shot(res, id) {
  const x = accounts.shot(id);
  if (!x) return json(res, 404);
  res.writeHead(200, { 'Content-Type': x.mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  res.end(x.data);
}

/** Đang được nạp làm khung hay đối tượng nhúng trong trang khác. @param {import('node:http').IncomingMessage} req */
const framed = (req) => ['iframe', 'frame', 'embed', 'object', 'fencedframe'].includes(String(req.headers['sec-fetch-dest']));

/**
 * File mà một card tạo hoặc sửa: `/made/<id card>/<đường dẫn>`. Được phép xem gì: `made` trong daemon/sessions.js. Nội dung do agent hay người ngoài làm ra: kiểu theo chữ ký, mở riêng ra
 * không chạy được gì, không nạp được làm khung. Trừ PDF: trình xem của trình duyệt chỉ chạy trong khung không `sandbox`, nên nó chỉ được nằm trong trang của chính daemon.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {string} rest phần sau `/made/`
 */
function made(req, res, rest) {
  const cut = rest.indexOf('/');
  let file;
  try { file = decodeURIComponent(rest.slice(cut + 1)); } catch { return json(res, 404); }
  const f = cut > 0 ? accounts.made(rest.slice(0, cut), file) : null;
  if (!f) return json(res, 404);
  const pdf = f.kind === 'pdf', r = byteRange(req.headers.range, f.size);
  if ((!pdf && framed(req)) || r === 'none') {
    fs.closeSync(f.fd);
    return json(r === 'none' ? res.setHeader('Content-Range', `bytes */${f.size}`) : res, r === 'none' ? 416 : 403);
  }
  const { start, end } = r ?? { start: 0, end: f.size - 1 }, size = end - start + 1;
  res.writeHead(r ? 206 : 200, { 'Content-Type': f.mime, 'Content-Length': size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    ...(r ? { 'Content-Range': `bytes ${start}-${end}/${f.size}` } : {}), ...(pdf ? { 'X-Frame-Options': 'SAMEORIGIN' } : { 'Content-Security-Policy': "default-src 'none'; sandbox" }) });
  const from = fs.createReadStream('', { fd: f.fd, start, end });
  from.on('end', () => { if (from.bytesRead < size) res.destroy(); }); // file vừa bị cắt ngắn: bên kia không chờ mãi phần còn lại
  pipeline(from, res, () => {}); // bên kia bỏ đi giữa chừng (tua video) thì file được đóng
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
function handle(req, res) {
  if (!checkHost(req.headers.host, PORT)) return json(res, 403);
  const url = (req.url ?? '/').split('?')[0]; // không dùng `new URL`: đường dẫn như `//` làm nó ném lỗi
  if (req.method === 'GET' && url === '/events') return !hasCookie(req) ? json(res, 401) : fromOtherSite(req) ? json(res, 403) : events(req, res);
  if (req.method === 'POST' && url === '/msg') return hasCookie(req) ? msg(req, res) : json(res, 401);
  if (req.method === 'POST' && url === '/blob') return hasCookie(req) ? blob(req, res) : json(res, 401);
  if (req.method !== 'GET') return json(res, 404);
  if (url.startsWith('/shot/')) return !hasCookie(req) ? json(res, 401) : fromOtherSite(req) || framed(req) ? json(res, 403) : shot(res, url.slice(6));
  if (url.startsWith('/made/')) return !hasCookie(req) ? json(res, 401) : fromOtherSite(req) ? json(res, 403) : made(req, res, url.slice(6));
  const file = staticPath(ROOT, url);
  if (!file) return json(res, 404);
  const frame = file === path.join(ROOT, 'src', 'frame.html');
  if (!frame && framed(req)) return json(res, 403);
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404);
    /** @type {Record<string, string>} */
    const headers = { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(frame ? FRAME : APP) };
    if (file === path.join(ROOT, 'index.html')) headers['Set-Cookie'] = `dp=${TOKEN}; HttpOnly; SameSite=Strict; Path=/`;
    res.writeHead(200, headers);
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  // không yêu cầu nào được làm chết daemon: bên kia bỏ đi giữa chừng, hay lỗi chưa lường tới
  req.on('error', () => {});
  res.on('error', () => {});
  try { handle(req, res); } catch (e) { console.error(e); try { json(res, 500); } catch { res.destroy(); } }
});

let closing = false;
/** Tắt: dừng mọi lượt, ngừng nhận kết nối, chờ Claude Code thoát (tối đa 4 giây). Tín hiệu thứ hai thì thoát ngay. */
async function shutdown() {
  if (closing) process.exit(1);
  closing = true;
  server.close();
  accounts.disconnectAll();
  accounts.stopLogins();
  accounts.stopCopies();
  server.closeAllConnections();
  await Promise.race([accounts.idle(), new Promise((r) => setTimeout(r, 4000))]);
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, shutdown);

server.on('error', (e) => {
  console.error(/** @type {any} */ (e).code === 'EADDRINUSE' ? `Cổng ${PORT} đang bận. Chạy với --port <số khác>.` : String(e));
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => { sweep(); sweep(path.join(os.homedir(), '.deskpocket-wt'), '.git'); console.log(`DeskPocket: http://localhost:${PORT}`); });
