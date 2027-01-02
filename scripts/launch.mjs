// File khởi động cố định của bản cài, và việc cài: docs/plans/2027-01-01-zip-kem-node-pwa.md phần B.
// Trong zip nó nằm cạnh `app.tar.gz`: bung gói vào chỗ cài rồi chạy từ đó. Ở chỗ cài nó chỉ chạy bản ghi trong `current`. Mục tự chạy lúc đăng nhập trỏ vào file này, nên nó không nạp file nào khác.
//   node launch.mjs [tùy chọn của scripts/start.mjs]
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32', HERE = path.dirname(fileURLToPath(import.meta.url));
export const NODE = WIN ? 'node.exe' : 'node', APP = 'app.tar.gz';
export const CMD = WIN ? 'DeskPocket.cmd' : process.platform === 'darwin' ? 'DeskPocket.command' : 'DeskPocket.sh', START = WIN ? CMD : 'DeskPocket.sh'; // file để bấm ở chỗ cài · nguồn của nó trong scripts/. macOS chỉ mở được đuôi `.command` bằng bấm đúp
export const TAR = WIN ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'; // tar của Git Bash hiểu `C:` là tên máy

/** Chỗ cài, mỗi người dùng một chỗ, không cần quyền quản trị. */
export const baseDir = (env = process.env, home = os.homedir(), platform = process.platform) => platform === 'win32' ? path.win32.join(env.LOCALAPPDATA || path.win32.join(home, 'AppData', 'Local'), 'DeskPocket')
  : platform === 'darwin' ? path.posix.join(home, 'Library', 'Application Support', 'DeskPocket') : path.posix.join(home, '.local', 'share', 'deskpocket');

export const isVersion = v => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v);
/** Dương khi bản `a` mới hơn `b`. */
export const compare = (a, b) => a.localeCompare(b, 'en', { numeric: true });
/** Đủ những file mà thiếu thì không mở được: diệt virus cách ly, hay mất điện lúc đang ghi (file còn tên mà rỗng), thì coi như chưa cài để gói bung lại được. */
const whole = (base, v) => ['scripts/start.mjs', 'scripts/keeper.mjs', 'daemon/server.js', NODE].every(f => { try { return fs.statSync(path.join(base, 'versions', v, f)).size > 0; } catch { return false; } });
/** Các bản đã cài đủ, mới nhất trước. */
export const versions = base => { try { return fs.readdirSync(path.join(base, 'versions')).filter(v => isVersion(v) && whole(base, v)).sort((a, b) => compare(b, a)); } catch { return []; } };
/** Bản phải chạy: như `current` ghi; file đó hỏng, hay bản nó ghi không còn, thì bản mới nhất đang có. Chưa cài thì null. */
export function currentOf(base) {
  let v; try { v = fs.readFileSync(path.join(base, 'current'), 'utf8').trim(); } catch {}
  return isVersion(v) && whole(base, v) ? v : versions(base)[0] ?? null;
}
/** Bản chạy tốt gần nhất, khi bản trong `current` chưa lần nào chạy được: trông coi quay về đó nếu bản này hỏng. Nằm trên đĩa để tắt máy giữa chừng vẫn quay về được. */
export function previousOf(base) {
  let v; try { v = fs.readFileSync(path.join(base, 'previous'), 'utf8').trim(); } catch {}
  return isVersion(v) && v !== currentOf(base) && whole(base, v) ? v : null;
}
/** Bản đang dùng đã chạy được: thôi nhớ bản trước. */
export const settle = base => { try { fs.rmSync(path.join(base, 'previous'), { force: true }); } catch {} }; // file đang bị giữ: lần mở sau chỉ thử lại một lần thừa
/** Chỗ cài chứa thư mục app `root`, null khi nó là bản clone hay bản zip nhẹ. */
export const baseOf = root => { const up = path.dirname(path.resolve(root)), base = path.dirname(up); return path.basename(up) === 'versions' && fs.existsSync(path.join(base, 'current')) ? base : null; };

/** Ghi trọn rồi mới đổi tên: mất điện giữa chừng thì file cũ còn nguyên. */
const put = async (file, data, mode = 0o644) => { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, data, { flush: true, mode }); await move(tmp, file); };
/** Đổi tên; trên Windows phần mềm diệt virus có thể đang giữ file vừa ghi ra vài giây. */
export const move = async (a, b) => { for (let i = 0; ; i++) try { return fs.renameSync(a, b); } catch (e) { if (i === 24 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; await wait(200); } };

/** Bung một gói `.tar.gz` vào `dir`. Qua stdin: tar của Windows hỏng với đường dẫn có dấu. Không chặn tiến trình: daemon cũng gọi nó. */
export const untar = (dir, data, more = []) => new Promise((ok, no) => {
  const c = execFile(TAR, ['-xzf', '-', ...more], { cwd: dir, windowsHide: true }, (e, _, err) => e ? no(Object.assign(new Error(`không bung được: ${err || e.message}`), { code: 'get-unpack' })) : ok());
  c.stdin.on('error', () => {}); c.stdin.end(data); // tar bỏ cuộc giữa chừng: lỗi đã tới ở trên
});

/** Bung gói ở `from` (`version`, `app.tar.gz`, Node) vào `versions/<bản>` của `base` → bản đó. Chưa đổi bản đang dùng. Có sẵn rồi thì thôi. Hỏng giữa chừng thì không để lại gì. */
export async function unpack(from, base) {
  const v = fs.readFileSync(path.join(from, 'version'), 'utf8').trim(), all = path.join(base, 'versions'), to = path.join(all, v);
  if (!isVersion(v)) throw new Error('số bản trong gói không đúng dạng');
  if (whole(base, v)) return v;
  fs.mkdirSync(all, { recursive: true }); const tmp = fs.mkdtempSync(path.join(all, '.new-'));
  try {
    await untar(tmp, fs.readFileSync(path.join(from, APP)));
    const inside = JSON.parse(fs.readFileSync(path.join(tmp, 'daemon', 'package.json'), 'utf8')).version;
    if (inside !== v) throw Object.assign(new Error(`gói ghi bản ${v} mà bên trong là ${inside}`), { code: 'up-version' });
    fs.writeFileSync(path.join(tmp, NODE), fs.readFileSync(path.join(from, NODE)), { mode: 0o755 }); // đọc rồi ghi thay vì chép: chép thì mang theo dấu "tải từ mạng" của Windows
    await move(tmp, to).catch(async e => { if (whole(base, v) || !fs.existsSync(to)) throw e; fs.rmSync(to, { recursive: true, force: true }); await move(tmp, to); }); // bản này có sẵn mà hỏng: thay
  } catch (e) { if (!whole(base, v)) throw e; } // hai lần bấm cùng lúc: cái kia vừa bung xong, có khi đã dọn cả phần bung dở của mình
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return v;
}

/** Từ nay dùng bản `v`: `current`, và các file cố định ở chỗ cài theo bản đó. Các file kia hỏng thì bản cũ của chúng vẫn chạy được, nên `current` đổi sau cùng. Bản đang dùng được nhớ ở `previous` tới khi `v` chạy được. */
export async function use(base, v) {
  const at = path.join(base, 'versions', v), node = path.join(base, NODE), had = previousOf(base) ?? currentOf(base); // bản đang dùng mà chưa lần nào chạy được thì không đáng để quay về
  if (had && had !== v && fs.existsSync(path.join(base, 'current'))) await put(path.join(base, 'previous'), had);
  await put(path.join(base, 'launch.mjs'), fs.readFileSync(path.join(at, 'scripts', 'launch.mjs'))); await put(path.join(base, CMD), fs.readFileSync(path.join(at, 'scripts', START)), 0o755);
  try { const tmp = node + '.tmp'; fs.rmSync(tmp, { force: true }); try { fs.linkSync(path.join(at, NODE), tmp); } catch { fs.copyFileSync(path.join(at, NODE), tmp); } fs.renameSync(tmp, node); } // liên kết cứng: không tốn thêm 90 MB
  catch (e) { if (!fs.existsSync(node)) throw e; } // Node cũ đang chạy nên chưa thay được: nó vẫn chạy được file khởi động
  const ext = path.join(base, 'extension'); fs.mkdirSync(ext, { recursive: true }); // chép đè, không xóa trước: trình duyệt đang nạp tiện ích từ đây
  fs.cpSync(path.join(at, 'extension'), ext, { recursive: true });
  await put(path.join(base, 'current'), v);
  try { fs.rmSync(path.join(base, 'bad'), { force: true }); } catch {} // đã đổi bản xong: file này đang bị giữ thì thôi
}
/** Bản `bad` không chạy được: dùng lại bản `v`. `bad` bị đánh dấu là chưa cài, để lần thử sau bung lại từ gói thay vì mở đúng thư mục hỏng đó, và ghi vào `bad` để mở lại đúng zip đó không thử lại mỗi lần; "Thử lại" ở giao diện thì vẫn thử. */
export async function back(base, v, bad) { await use(base, v); settle(base); await put(path.join(base, 'bad'), bad); fs.rmSync(path.join(base, 'versions', bad, 'scripts', 'start.mjs'), { force: true }); }

/** Xóa các bản thừa, giữ `keep`, và phần bung dở. Bản nào còn file đang bị giữ thì để lần sau. */
export function prune(base, keep) {
  const all = path.join(base, 'versions');
  for (const d of fs.readdirSync(all)) if (d.startsWith('.new-') || isVersion(d) && !keep.includes(d)) try { fs.rmSync(path.join(all, d), { recursive: true, force: true }); } catch {}
}

if (import.meta.main) {
  const pack = fs.existsSync(path.join(HERE, APP)), base = pack ? baseDir() : HERE, args = process.argv.slice(2); // pack: đang chạy từ thư mục vừa giải nén
  try {
    if (pack) {
      const v = fs.readFileSync(path.join(HERE, 'version'), 'utf8').trim(), now = currentOf(base); let bad = ''; try { bad = fs.readFileSync(path.join(base, 'bad'), 'utf8').trim(); } catch {}
      if (now && v === bad) console.log(`Bản ${v} đã không chạy được trên máy này. Mở bản ${now}.`);
      else if (!now || isVersion(v) && compare(v, now) > 0) { console.log('Đang cài DeskPocket, chỉ lần đầu, mất vài giây…'); await use(base, await unpack(HERE, base)); } // máy đã có bản mới hơn thì chạy bản đó, không hạ
    }
    const v = currentOf(base); if (!v) throw new Error(`không thấy bản nào ở ${base}. Tải DeskPocket lại rồi mở từ thư mục vừa giải nén`);
    if (!fs.existsSync(path.join(base, 'current'))) await use(base, v); // lần cài trước đứt sau khi bung
    const at = path.join(base, 'versions', v), r = spawnSync(path.join(at, NODE), [path.join(at, 'scripts', 'start.mjs'), ...args], { stdio: 'inherit', windowsHide: true }); // windowsHide: daemon gọi file này lúc không có cửa sổ nào, đừng mở cửa sổ mới
    if (r.error) throw r.error;
    process.exitCode = r.status ?? 1;
  } catch (e) { console.error(`✕ Chưa mở được DeskPocket: ${e.message}`); process.exitCode = 1; }
}
