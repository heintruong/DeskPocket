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
import { createRemote, DEVICE_AGE } from './remote.js';
import { createStore } from './store.js';
import { createPages } from './pages.js';
import { createNews } from './notify.js';
import { sweep } from './rundir.js';
import { claim, portOf, publish } from './lock.js';
import { byteRange } from './made.js';
import { WATCH } from './watch.js';
import { createClaudeCode } from './claude-code.js';
import { createUpdates } from './updates.js';
import { createAutostart } from './autostart.js';
import { createRemove } from './remove.js';
import { checkSandbox } from './sandbox.js';
import { KEY } from './release-key.js';
import { baseOf } from '../scripts/launch.mjs';

const args = process.argv.slice(2);
/** @param {string} msg */
const quit = (msg, code = 1) => { console.error(msg); process.exit(code); };
/** Chữ đi sau một cờ; không có cờ thì undefined. @param {string} name */
const flag = (name) => args.includes(name) ? args[args.indexOf(name) + 1] ?? '' : undefined;
/** @param {number} n */
const isPort = (n) => Number.isInteger(n) && n >= 1 && n <= 65535;
const PORT = Number(flag('--port') ?? 5180);
if (!isPort(PORT)) quit('--port phải là số nguyên từ 1 đến 65535.');
const REMOTE_PORT = Number(flag('--remote-port') ?? (PORT < 65535 ? PORT + 1 : PORT - 1)); // cổng từ xa, chỉ mở khi Kết nối bật
if (!isPort(REMOTE_PORT) || REMOTE_PORT === PORT) quit('--remote-port phải là số nguyên từ 1 đến 65535 và khác --port.');
/** Ngưỡng canh lượt (daemon/watch.js), phút → ms; không có cờ thì theo mặc định. @param {string} name @param {number} def */
const minutes = (name, def) => {
  const v = flag(name), n = Number(v);
  if (v !== undefined && !(/^\d+(\.\d+)?$/.test(v) && n <= 1440)) quit(`${name} phải là số phút từ 0 đến 1440; 0 là tắt.`);
  return v === undefined ? def : n * 60_000;
};
const watch = { step: minutes('--watch-step', WATCH.step), tool: minutes('--watch-tool', WATCH.tool), check: minutes('--watch-check', WATCH.check) };
// Trước khi đọc kho: daemon thứ hai cùng nhà không được chạy, dù ở cổng khác
const lock = claim();
if (!lock.ok) {
  const port = lock.busy && portOf();
  console.error(!lock.busy ? `Không giữ được file khóa nên DeskPocket chưa chạy. ${lock.why}` : port ? `DeskPocket đang chạy sẵn: http://localhost:${port}` : 'DeskPocket đang chạy nhưng không rõ ở cổng nào.');
  process.exit(lock.busy ? 3 : 1); // 3: đã có daemon khác
}
const ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webm': 'video/webm', '.webmanifest': 'application/manifest+json' };
const MAX_BODY = 1024 * 1024, MAX_PAIR = 1024, MAX_CONNS = 64; // `MAX_CONNS`: kết nối cùng lúc ở một cửa từ xa, dư cho 5 thiết bị mỗi cái 6 kết nối; người lạ gõ cửa liên tục cũng không ăn hết tài nguyên của daemon
/**
 * CSP của app: script chỉ từ chính daemon, không gửi được gì ra ngoài. Style viết thẳng còn nhiều nên phải cho 'unsafe-inline';
 * phông lấy từ Google Fonts. `frame-src 'self'` là thứ chặn trang HTML do agent tạo tự chuyển hướng (location, meta refresh, link) để
 * mang dữ liệu ra ngoài: CSP của chính trang đó không cấm được việc này, sandbox cũng không. Đừng nới. Sản phẩm HTML của agent chạy trong src/frame.html, có CSP riêng, không dùng chung quyền của trang.
 */
const APP = {
  'Content-Security-Policy': ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
    "img-src 'self' data:", "connect-src 'self'", "manifest-src 'self'", "media-src 'self' https://purrplecat-audio.pages.dev", "frame-src 'self'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'"].join('; '),
  'X-Frame-Options': 'DENY',
};
const FRAME = {
  'Content-Security-Policy': ['sandbox allow-scripts', "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:',
    "form-action 'none'", "base-uri 'none'", "frame-ancestors 'self'"].join('; '),
  'X-Frame-Options': 'SAMEORIGIN',
};

/**
 * Một cửa vào daemon. Yêu cầu thuộc cửa nào là do nó tới cổng nào, không do nó tự khai; `host`, `origin` là lớp kiểm thêm ở cửa đó. `token`: giá trị cookie `dp`, mỗi phía một cái,
 * nên cookie lấy được ở phía từ xa không dùng được ở cổng chính. `at`: tên của cửa, để biết một trang vào bằng cửa nào. `secure`: thiết bị tới bằng HTTPS, cookie chỉ đi trên HTTPS.
 * @typedef {{side: 'local'|'remote', at: string, host: (h: string|undefined) => boolean, origin: (o: string|undefined) => boolean, token: string, secure: boolean}} Door
 */
/** Cổng chính: chỉ máy này. @type {Door} */
const LOCAL = { side: 'local', at: 'local', host: (h) => checkHost(h, PORT), origin: (o) => checkOrigin(o, PORT), token: newToken(), secure: false };
const REMOTE_TOKEN = newToken();
/** Cửa của cổng từ xa cho đúng một địa chỉ mà thiết bị gõ. @param {string} base `http://<địa chỉ mạng>:<cổng>` hoặc địa chỉ HTTPS đã khai @returns {Door} */
function remoteDoor(base) {
  const u = new URL(base);
  return { side: 'remote', at: base, host: (h) => h?.toLowerCase() === u.host, origin: (o) => o === u.origin, token: REMOTE_TOKEN, secure: u.protocol === 'https:' };
}

/** @param {import('node:http').ServerResponse} res @param {object} msg */
const send = (res, msg) => res.write(`data: ${JSON.stringify(msg)}\n\n`);
const pages = createPages();
const news = createNews({ alone: () => !pages.size() });
const crowd = () => pages.emit({ t: 'pages', n: pages.size() }); // mỗi khi một trang vào hay rời

const HERE = path.dirname(fileURLToPath(import.meta.url));
const base = baseOf(ROOT), appVersion = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version; // base: chỗ cài, null khi là bản clone hay bản zip nhẹ
const agent = createClaudeCode({ dir: HERE, base, emit: pages.emit, ready: () => accounts.refresh(), query });
const accounts = createAccounts({
  home: os.homedir(), // các instance Claude Code nằm ở đây (~/.claude, ~/.claude-<tên>); danh sách tab ở ~/.deskpocket
  claude: agent.file,
  query: agent.query,
  emit: (/** @type {any} */ m) => { pages.emit(m); news.hear(m); }, spawn, watch,
});
agent.get();
accounts.refresh();
accounts.keep(); // phiên của card không bị Claude Code ở terminal dọn sau 30 ngày; mỗi giờ một lần, vì daemon có thể chạy nhiều ngày
setInterval(accounts.keep, 3600_000).unref();
const updates = createUpdates({
  root: ROOT, version: appVersion, key: KEY, own: path.join(os.homedir(), '.deskpocket'), emit: pages.emit, busy: accounts.busy, leave: (o) => { if (!closing) shutdown(o); },
  // Bản zip nhẹ chuyển sang bản cài: daemon này thoát xong thì file khởi động ở chỗ cài mở bản mới, cùng cổng
  open: (to) => { spawn(path.join(to, process.platform === 'win32' ? 'node.exe' : 'node'), [path.join(to, 'launch.mjs'), ...args.filter((a) => a !== '--no-open'), '--no-open'], { cwd: os.homedir(), detached: true, windowsHide: true, stdio: 'ignore' }).on('error', console.error).unref(); },
});
const failed = flag('--update-failed');
if (failed) updates.back(failed);
const autostart = createAutostart({ base });
const removal = createRemove({ base, autostart: autostart.autostart, leave: (o) => { if (!closing) shutdown(o); } });
const sandbox = checkSandbox(); // hỏi một lần lúc mở: sửa máy xong thì mở lại DeskPocket
const remote = createRemote({
  store: createStore(path.join(os.homedir(), '.deskpocket')), port: REMOTE_PORT, main: PORT, emit: pages.emit,
  listen: (url, host) => new Promise((ok, no) => {
    const s = serve(remoteDoor(url));
    s.maxConnections = MAX_CONNS;
    s.once('error', no);
    s.listen(REMOTE_PORT, host, () => {
      s.off('error', no).on('error', console.error);
      ok(() => new Promise((r) => { s.close(() => r(undefined)); s.closeAllConnections(); }));
    });
  }),
});

/** Trang ở cổng khác trên cùng địa chỉ vẫn gửi được cookie (SameSite không xét cổng). Trên đường http từ xa trình duyệt không gửi `Sec-Fetch-*`. @param {import('node:http').IncomingMessage} req @param {Door} door */
const fromOtherSite = (req, door) => (req.headers.origin !== undefined && !door.origin(req.headers.origin)) ||
  (req.headers['sec-fetch-site'] !== undefined && req.headers['sec-fetch-site'] !== 'same-origin');

/** @param {import('node:http').IncomingMessage} req @param {Door} door */
const hasCookie = (req, door) => (req.headers.cookie ?? '').split(/;\s*/).includes(`dp=${door.token}`);
/** Cookie HttpOnly, SameSite=Strict của cửa này. @param {Door} door @param {string} pair `tên=giá trị` @param {string} [more] */
const cookie = (door, pair, more = '') => `${pair}; HttpOnly; SameSite=Strict; Path=/${more}${door.secure ? '; Secure' : ''}`;

/** @param {import('node:http').ServerResponse} res @param {number} code @param {object} [body] */
function json(res, code, body) {
  if (res.headersSent) return;
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(body ? JSON.stringify(body) : undefined);
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {Door} door @param {string} who xem `createPages` @param {(page: string) => void} live gửi tin `remote` cho trang vừa vào */
function events(req, res, door, who, live) {
  const page = pages.join((m) => send(res, m.t !== 'remote' ? m : door.side === 'local' ? { ...m, side: 'local' }
    : { ...m, side: 'remote', devices: m.devices.map((/** @type {any} */ { from, ...d }) => d) }), who);
  if (!page) return json(res, 503); // `EventSource` không cho trang thấy mã này: trang hỏi lại bằng `POST /msg` và nhận `pages-full`
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  send(res, { t: 'welcome', version: VERSION, page, accounts: accounts.list(), auto: accounts.auto(), ext: path.join(base ?? ROOT, 'extension'), app: { version: appVersion, kind: updates.kind, root: ROOT, sandbox } }); // `ext`: chỗ của tiện ích trên máy này, để trang đưa cho người dùng chép
  for (const m of [agent.view(), updates.view()]) if (m) send(res, m);
  updates.check();
  // Điện thoại mất sóng không đóng kết nối: hệ điều hành dò sau 10 giây im lặng, trước nhịp ping. ponytail: mất đúng lúc ping còn chưa được nhận thì phải chờ TCP gửi lại tới hết hạn (có thể hơn 10 phút),
  // trong lúc đó trang vẫn chiếm một chỗ và hiện là đang mở; cần nhanh hơn thì cho trang báo sống theo nhịp.
  req.socket.setKeepAlive(true, 10_000);
  live(page); crowd();
  accounts.play(page); // bản chụp của mọi bàn, chỉ cho trang này. Tin về bàn tới trước nó thì bị chính nó thay
  accounts.refresh(3600_000); // tab chưa đăng nhập thì hỏi lại ngay (có thể vừa đăng nhập trong terminal); còn lại mỗi giờ, để thấy model mới
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  res.on('close', () => {
    clearInterval(ping);
    pages.leave(page); crowd();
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
const err = (code) => ({ t: 'err', req: null, message: code, code }); // lời do giao diện chọn
/** Trang gửi yêu cầu này. Phải đang nối: không thì không chạy gì, vì nó không thấy được kết quả. @param {import('node:http').IncomingMessage} req */
const pageOf = (req) => String(req.headers['dp-page'] ?? '');

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {Door} door @param {string} who */
function msg(req, res, door, who) {
  if (!door.origin(req.headers.origin)) return json(res, 403);
  read(req, res, MAX_BODY, (body) => {
    const page = pageOf(req);
    const max = pages.full(who);
    if (!pages.has(page, who)) return json(res, 409, max ? { ...err('pages-full'), max } : err('page-gone')); // xét trước khi đọc tin: trang không vào được `/events` gửi `{}` để hỏi vì sao
    let m;
    try { m = JSON.parse(body.toString()); } catch { return json(res, 400, { t: 'err', req: null, message: 'Tin không phải JSON' }); }
    const error = check(FROM_UI, m);
    if (error) return json(res, 400, { t: 'err', req: m?.req ?? null, message: error });
    m.by = page; // từ header, không tin trường cùng tên trong thân
    const link = m.t.startsWith('remote-'); // cầm được một thiết bị đã ghép thì không mở thêm được cửa hay ghép thêm được thiết bị. `notify`: thông báo hiện trên máy này, nên theo cài đặt của trang ở máy này
    const app = m.t.startsWith('update-') ? updates.handle : m.t === 'autostart' ? autostart : m.t.startsWith('remove') ? removal.handle : m.t === 'agent-get' ? agent.handle : undefined; // cài, cập nhật, tự chạy, gỡ: việc của chính máy này
    if ((link || app || m.t === 'notify' || m.t === 'quit') && door.side !== 'local') return json(res, 200, { t: 'err', req: m.req, message: 'remote-local', code: 'remote-local' });
    if (m.t === 'quit') { res.once('close', () => { if (!closing) shutdown(); }); return json(res, 200, { t: 'ok', req: m.req }); } // trả lời xong mới tắt. Đang tắt rồi thì thôi: lần thứ hai không được thoát ngang như tín hiệu thứ hai
    /** Tin về tài khoản, bản riêng và công tắc `auto` tới `accounts`; `notify` tới `news`; `files`, `dirs` chạy ở tab đầu danh sách; còn lại tới tài khoản của tin. @type {Record<string, (m: any) => Promise<{ok: boolean, message?: string, code?: string, id?: string, list?: any[], cards?: any[], url?: string, until?: number, files?: any, on?: boolean}>>|undefined} */
    const fns = link ? remote.handle : app ?? (m.t === 'notify' ? news.handle : m.t.startsWith('acct-') || m.t.startsWith('own-') || m.t === 'auto' ? accounts.handle : m.t === 'files' || m.t === 'dirs' ? accounts.first() : accounts.of(m.acct));
    if (!fns) return json(res, 200, { t: 'err', req: m.req, message: 'Tab này không còn.' });
    fns[m.t](m).then(
      (/** @type {any} */ r) => { if (r.last) res.once('close', r.last); json(res, 200, r.ok ? { t: 'ok', req: m.req, ...(r.id ? { id: r.id } : {}), ...(r.list ? { list: r.list } : {}), ...(r.cards ? { cards: r.cards } : {}), ...(r.url ? { url: r.url, until: r.until } : {}), ...(typeof r.on === 'boolean' ? { on: r.on } : {}) } : { t: 'err', req: m.req, message: r.message, ...(r.code ? { code: r.code } : {}), ...(r.files ? { files: r.files } : {}) }); },
      (e) => { console.error(e); json(res, 500, { t: 'err', req: m.req, message: 'Daemon gặp lỗi.' }); },
    );
  });
}

const ATT_HTTP = /** @type {Record<string, number>} */ ({ 'att-too-big': 413, 'att-huge': 413, 'att-full': 507, 'att-disk': 507, 'att-offline': 409, 'att-tab': 404 });
/**
 * Nhận một file đính kèm: thân là byte thô, `dp-acct` là tab, `dp-name` là tên file. Cùng các lớp với /msg (Host và cookie ở `handle`,
 * Origin và `dp-page` ở đây), xét trước khi nhận byte nào vì file có thể được ghi ra đĩa. Kho, loại và trần: daemon/blobs.js.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {Door} door @param {string} who
 */
function blob(req, res, door, who) {
  if (!door.origin(req.headers.origin)) return json(res, 403);
  const page = pageOf(req), store = accounts.blobs(req.headers['dp-acct']);
  let name = '', dead = false;
  try { name = decodeURIComponent(String(req.headers['dp-name'] ?? '')); } catch {} // tên hỏng: dùng tên chung
  const w = pages.has(page, who) && store ? store.receive(name) : null;
  const no = (/** @type {string} */ code) => { dead = true; w?.abort(); json(res.setHeader('Connection', 'close'), ATT_HTTP[code] ?? 400, err(code)); };
  req.on('data', (c) => { const code = dead || !w ? null : w.write(c); if (code) no(code); }); // bị từ chối: đọc bỏ phần còn lại để bên gửi nhận được mã lỗi
  req.on('end', () => {
    if (dead || !w) return;
    if (!pages.has(page, who) || accounts.blobs(req.headers['dp-acct']) !== store) return no(pages.has(page, who) ? 'att-tab' : 'att-offline'); // đổi trong lúc nhận
    dead = true;
    const r = w.end();
    json(res, r.code ? ATT_HTTP[r.code] ?? 400 : 200, r.code ? err(r.code) : r);
  });
  req.on('close', () => { if (!dead) { dead = true; w?.abort(); } }); // bên gửi bỏ đi giữa chừng
  if (!w) no(pages.has(page, who) ? 'att-tab' : 'att-offline');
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

/**
 * Thiết bị chưa ghép, đã bị gỡ hoặc quá hạn: chỉ có trang ghép và `POST /pair`, mọi thứ khác là 401.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {Door} door @param {string} url @param {string|null} from
 */
function lobby(req, res, door, url, from) {
  if (req.method === 'GET' && url === '/') return file(req, res, door, path.join(ROOT, 'src', 'pair.html'));
  if (req.method === 'GET' && url === '/src/pair.js') return file(req, res, door, path.join(ROOT, 'src', 'pair.js'));
  if (req.method !== 'POST' || url !== '/pair') return json(res, 401);
  if (!door.origin(req.headers.origin)) return json(res, 403);
  read(req, res, MAX_PAIR, async (body) => {
    let m;
    try { m = JSON.parse(body.toString()); } catch { return json(res, 400); }
    const key = await remote.claim(m?.code, m?.name, from);
    if (!key) return json(res, 403);
    json(res.setHeader('Set-Cookie', cookie(door, `dpd=${key}`, `; Max-Age=${DEVICE_AGE}`)), 200, {});
  });
}

/** Header mà proxy thêm vào. */
const PROXY = ['x-forwarded-for', 'x-forwarded-host', 'forwarded'];

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {Door} door */
function handle(req, res, door) {
  if (!door.host(req.headers.host)) return json(res, 403);
  if (door.side === 'local' && PROXY.some((h) => req.headers[h] !== undefined)) return json(res, 403); // proxy trỏ nhầm vào cổng chính: ở đây không có khóa thiết bị nên ai tới được proxy cũng vào được bàn
  let who = door.at;
  const url = (req.url ?? '/').split('?')[0]; // không dùng `new URL`: đường dẫn như `//` làm nó ném lỗi
  let live = (/** @type {string} */ page) => pages.emit({ to: page, ...remote.view() });
  if (door.side === 'remote') { // khóa thiết bị đứng trước mọi thứ, kể cả file tĩnh
    const from = door.secure ? null : req.socket.remoteAddress ?? ''; // sau proxy thì mọi thiết bị đều tới từ 127.0.0.1, nên không xét được
    const d = remote.device(req.headers.cookie, from);
    if (!d) return lobby(req, res, door, url, from);
    who += ' ' + d.id;
    remote.hold(d, res, false);
    live = () => remote.hold(d, res, true); // báo mọi trang, gồm cả nó
  }
  if (req.method === 'GET' && url === '/events') return !hasCookie(req, door) ? json(res, 401) : fromOtherSite(req, door) ? json(res, 403) : events(req, res, door, who, live);
  if (req.method === 'POST' && url === '/msg') return hasCookie(req, door) ? msg(req, res, door, who) : json(res, 401);
  if (req.method === 'POST' && url === '/blob') return hasCookie(req, door) ? blob(req, res, door, who) : json(res, 401);
  if (req.method !== 'GET') return json(res, 404);
  if (url.startsWith('/shot/')) return !hasCookie(req, door) ? json(res, 401) : fromOtherSite(req, door) || framed(req) ? json(res, 403) : shot(res, url.slice(6));
  if (url.startsWith('/made/')) return !hasCookie(req, door) ? json(res, 401) : fromOtherSite(req, door) ? json(res, 403) : made(req, res, url.slice(6));
  const found = staticPath(ROOT, url);
  return found ? file(req, res, door, found) : json(res, 404);
}

/** Phục vụ một file của giao diện. @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {Door} door @param {string} file */
function file(req, res, door, file) {
  const frame = file === path.join(ROOT, 'src', 'frame.html');
  if (!frame && framed(req)) return json(res, 403);
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404);
    /** @type {Record<string, string>} */
    const headers = { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(frame ? FRAME : APP) };
    if (file === path.join(ROOT, 'index.html')) headers['Set-Cookie'] = cookie(door, `dp=${door.token}`);
    if (file === path.join(ROOT, 'src', 'sw.js')) headers['Service-Worker-Allowed'] = '/'; // nó nằm ở /src mà phải thấy việc mở trang `/`. Riêng file này
    res.writeHead(200, headers);
    res.end(data);
  });
}

/** @param {Door} door */
const serve = (door) => http.createServer((req, res) => {
  // không yêu cầu nào được làm chết daemon: bên kia bỏ đi giữa chừng, hay lỗi chưa lường tới
  req.on('error', () => {});
  res.on('error', () => {});
  try { handle(req, res, door); } catch (e) { console.error(e); try { json(res, 500); } catch { res.destroy(); } }
});

const server = serve(LOCAL);
let closing = false;
/** Tắt: dừng mọi lượt, ngừng nhận kết nối, chờ Claude Code thoát (tối đa 4 giây). Tín hiệu thứ hai thì thoát ngay. `next`: bản sắp mở, khi tắt để cập nhật · `removed`: đang gỡ khỏi máy, `left` là thứ không xóa được · `after`: việc cuối cùng trước khi thoát với mã `code`. */
async function shutdown({ code = 0, next = '', removed = /** @type {{left: string[]}|null} */ (null), after = () => {} } = {}) {
  if (closing) process.exit(1);
  closing = true;
  pages.emit({ t: 'quitting', ...(next && { next }), ...(removed && { removed }) });
  pages.shut(); // trước hết: tin đang đọc dở cũng không giao thêm được việc
  await new Promise((r) => setImmediate(r)); // `quitting` ra khỏi tiến trình rồi mới cắt kết nối: cắt trong cùng nhịp là mất nó
  server.close();
  remote.stop();
  news.stop();
  accounts.disconnectAll();
  accounts.stopLogins();
  accounts.stopCopies();
  server.closeAllConnections();
  await Promise.race([accounts.idle(), new Promise((r) => setTimeout(r, 4000))]);
  after();
  process.exit(code);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => shutdown());

server.on('error', (e) => /** @type {any} */ (e).code === 'EADDRINUSE' ? quit(`Cổng ${PORT} đang bận. Chạy với --port <số khác>.`, base ? 4 : 1) : quit(String(e))); // 4: nói với trông coi của bản cài rằng đây không phải lỗi của bản này, đừng quay về bản cũ
server.listen(PORT, '127.0.0.1', async () => {
  publish({ port: PORT, version: appVersion });
  sweep(); sweep(path.join(os.homedir(), '.deskpocket-wt'), '.git'); console.log(`DeskPocket: http://localhost:${PORT}`);
  // Hai cờ cho máy không có trình duyệt, cùng luật với `remote-set` và `remote-pair`
  await remote.start();
  const https = flag('--remote-https');
  if (https !== undefined) { const r = await remote.set({ on: true, addr: null, https }); if (!r.ok) quit(`Chưa bật được Kết nối ở ${https || '(thiếu địa chỉ)'}: ${r.code}`); }
  if (args.includes('--pair')) { const r = remote.pair(); console.log(r.ok ? `Mở trên thiết bị trong 5 phút, dùng một lần: ${r.url}` : `Chưa có đường dẫn ghép: ${r.code}`); }
});
