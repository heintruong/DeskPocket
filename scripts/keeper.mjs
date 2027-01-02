// Trông coi: chạy nền, không cửa sổ, mở daemon của bản cài, ghi log, và đổi bản khi daemon vừa cập nhật. Chỉ dùng cho bản cài ở chỗ cố định (scripts/launch.mjs); scripts/start.mjs gọi nó.
// Không biết gì về trình duyệt. Bảng mã thoát của daemon: docs/plans/2027-01-01-zip-kem-node-pwa.md phần E.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { whatOf, wipe } from './remove.mjs';
import { NODE, back, baseOf, currentOf, previousOf, prune, settle, versions } from './launch.mjs';

const NEXT = 75; // daemon vừa cài xong bản mới: chạy bản mà `current` ghi
const FRESH = 20_000; // ms bản mới phải trả lời
const MAX_LOG = 1024 * 1024; // byte
const base = baseOf(fileURLToPath(new URL('..', import.meta.url))), args = process.argv.slice(2);
if (!base) { console.error('Chỉ chạy được từ bản cài.'); process.exit(1); }
const own = path.join(os.homedir(), '.deskpocket'), file = path.join(own, 'daemon.log');

/** Log chỉ chủ máy đọc được. Quá cỡ thì giữ thêm đúng một file cũ. ponytail: chỉ xét lúc mở daemon; daemon chạy liền nhiều tuần mà ghi nhiều thì file lớn hơn mức này. */
function openLog() {
  fs.mkdirSync(own, { recursive: true, mode: 0o700 });
  try { if (fs.statSync(file).size > MAX_LOG) fs.renameSync(file, file + '.1'); } catch {}
  const fd = fs.openSync(file, 'a', 0o600); if (process.platform !== 'win32') fs.fchmodSync(fd, 0o600);
  return fd;
}
const note = s => { try { const fd = openLog(); fs.writeSync(fd, `[${new Date().toISOString()}] ${s}\n`); fs.closeSync(fd); } catch {} };

/** Mở từ Finder hay lúc đăng nhập thì `PATH` chỉ còn các thư mục của hệ thống, Claude không thấy `git` của Homebrew, `npx`… Hỏi shell đăng nhập của người dùng, như họ mở một terminal. Mở từ terminal (có TERM) thì `PATH` đã đúng.
 * Shell không trả lời trong 3 giây, hay cấu hình của nó hỏng: thêm các chỗ hay gặp. Node đi kèm không được thêm vào. */
async function userPath() {
  const now = process.env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin';
  if (process.platform === 'win32' || process.env.TERM) return process.env.PATH;
  const said = await new Promise(r => {
    const c = spawn(process.env.SHELL || os.userInfo().shell || '/bin/sh', ['-ilc', '/usr/bin/printenv PATH'], { cwd: os.homedir(), detached: true, stdio: ['ignore', 'pipe', 'ignore'] }); let out = ''; // -i: nhiều người đặt PATH ở .zshrc, .bashrc · detached: nhóm riêng, để dừng được cả lệnh mà cấu hình của shell đang chờ
    const end = (ok, ms = 0) => { clearTimeout(late); setTimeout(() => { c.stdout.destroy(); r(ok ? out : ''); }, ms); }, late = setTimeout(() => { try { process.kill(-c.pid, 'SIGKILL'); } catch {} end(false); }, 3000);
    c.stdout.setEncoding('utf8').on('data', d => { out += d; }); c.once('error', () => end(false)).once('exit', code => end(code === 0, 50)); // không chờ stdout đóng: cấu hình có thể để lại một tiến trình nền giữ nó
  });
  const theirs = said.match(/^\/.*$/gm)?.at(-1); // dòng cuối: cấu hình có thể in gì đó trước
  if (!theirs) note('không hỏi được PATH của shell đăng nhập, dùng các chỗ hay gặp');
  return [...new Set((theirs ? `${theirs}:${now}` : `${now}:/opt/homebrew/bin:/usr/local/bin:${os.homedir()}/.local/bin`).split(':'))].join(':');
}

let child = null, stop = false; // stop: bị bảo dừng khi chưa mở daemon
/** Mở daemon của bản `v` → tiến trình, `gone`: mã thoát (null khi bị giết). */
function open(v, flags) {
  const at = path.join(base, 'versions', v), fd = openLog();
  child = spawn(path.join(at, NODE), [path.join(at, 'daemon', 'server.js'), ...flags], { cwd: os.homedir(), env, stdio: ['ignore', fd, fd], windowsHide: true }); // cwd ở nhà: đứng trong thư mục của bản thì Windows không cho xóa bản đó
  fs.closeSync(fd);
  child.gone = new Promise(r => { child.once('error', e => { note(`không mở được bản ${v}: ${e.message}`); r(1); }); child.once('exit', code => r(code)); });
  return child;
}
/** Daemon `c` đã nghe và trả lời được chưa: nó chỉ ghi daemon.json sau khi nghe. */
async function healthy(c) {
  try {
    const { pid, port } = JSON.parse(fs.readFileSync(path.join(own, 'daemon.json'), 'utf8'));
    return pid === c.pid && (await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(2000) })).ok;
  } catch { return false; }
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stop = true; child?.kill('SIGTERM'); }); // daemon tắt gọn rồi trông coi thoát theo

/** Thoát mà không phải lỗi của bản đó: người dùng tắt · đã có daemon khác · cổng bận. */
const FINE = [0, 3, 4];
let v = currentOf(base), was = previousOf(base), bad = null, flags = args; // was: bản để quay về khi `v` chưa lần nào chạy được · bad: bản vừa không chạy được, để daemon nói ra
const PATH = await userPath(), env = PATH ? { ...process.env, PATH } : process.env;
if (stop) process.exit(0);
prune(base, [v, was ?? versions(base).find(x => x !== v)]); // giữ bản đang dùng và một bản để quay về
for (;;) {
  note(`mở bản ${v}`);
  const c = open(v, bad ? [...flags, '--update-failed', bad] : flags); let over = false, ok = !was; bad = null; c.gone.then(() => { over = true; });
  for (const end = Date.now() + FRESH; !ok && !over && Date.now() < end; ok || await wait(200)) ok = await healthy(c);
  if (!ok) c.kill('SIGKILL'); else settle(base);
  const code = await c.gone; note(`bản ${v} thoát với mã ${code}`);
  const gone = whatOf(code); if (gone) { await wipe({ base, ...gone }); process.exit(0); } // người dùng bấm Gỡ. Từ đây không ghi log nữa: ghi là dựng lại thư mục vừa xóa
  flags = args.filter((a, n) => a !== '--pair' && a !== '--remote-https' && args[n - 1] !== '--remote-https'); // lời dặn cho đúng lần mở đầu: từ đó người dùng có thể đã đổi trong giao diện
  if (!ok && !FINE.includes(code)) { note(`bản ${v} không chạy được, quay về bản ${was}`); await back(base, was, v); bad = v; v = was; was = null; continue; }
  if (code !== NEXT) process.exit(code ?? 1);
  v = currentOf(base); was = previousOf(base);
}
