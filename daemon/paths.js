// @ts-check
// Đường dẫn trong thư mục làm việc: nằm trong hay ngoài, có những file nào.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const HOME = os.homedir();
export const WIN = process.platform === 'win32';
/** Tên cất bí mật trong thư mục nhà. Hai nơi dùng chung: thẻ xin quyền đọc (`PRIVATE` của daemon/sessions.js) và sandbox của `git` (`SECRET` của daemon/apart.js). */
export const PRIVATE_NAMES = ['.ssh', '.aws', '.gnupg', '.netrc', '.npmrc', '.pypirc', '.git-credentials'];
/** Windows: bản `native` trả về đúng chữ hoa chữ thường và tên dài (`C:\PROGRA~1`), nên so chuỗi được; bản thường để nguyên chữ người ta gõ. @type {(p: string) => string} */
export const realpath = WIN ? fs.realpathSync.native : fs.realpathSync;

/**
 * Nội dung một file do repo lạ viết (trong `.git`); không có thì null, không phải file thường và nhỏ thì lỗi. Symlink thì git với daemon đọc ra hai file khác nhau được
 * (`/proc/self/cwd/…`), FIFO thì `readFileSync` đứng cả daemon. Hai cờ và `fstat` cho lúc nó bị tráo hay phình ra ngay sau `lstat`. @param {string} p @param {number} [max] byte
 */
export function readPlain(p, max = 1024 * 1024) {
  const small = (/** @type {fs.Stats} */ st) => { if (!st.isFile() || st.size > max) throw new Error('Không phải file thường: ' + p); return st.size; };
  const st = fs.lstatSync(p, { throwIfNoEntry: false });
  if (!st) return null;
  small(st);
  const fd = fs.openSync(p, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const b = Buffer.alloc(small(fs.fstatSync(fd)));
    let n = 0; for (let got; (got = fs.readSync(fd, b, n, b.length - n, null)); n += got);
    return b.subarray(0, n);
  } finally { fs.closeSync(fd); }
}

// Hai hàm dưới chỉ dùng trên Windows, nhưng là phép xét chữ thuần (path.win32) nên kiểm được trên mọi máy.
const rootOf = (/** @type {string} */ p) => path.win32.parse(p).root;
const share = (/** @type {string} */ p) => rootOf(p).replaceAll('/', '\\').replace(/\\+$/, '').toLowerCase(); // `\\srv\share` và `\\srv\share\` là một
const RAW = /^\\\\[.?]\\/;
const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(\..*)?$/i;
/** Có tên mà Windows hiểu khác chữ viết ra: thiết bị (`NUL`, `con.txt`), luồng phụ (`a.txt:x`), dấu chấm hay khoảng trắng ở cuối (Windows tự bỏ đi, nên `link.` là `link`). @param {string} abs */
export const oddName = (abs) => abs.slice(rootOf(abs).length).split(/[\\/]/).some((n) => n.includes(':') || /[. ]$/.test(n) || DEVICE.test(n));
/** Ở máy khác hoặc là thiết bị (`\\server\share`, `\\.\pipe`, `\\?\…`), không cùng chỗ với `root`. Đừng hỏi đĩa về nó: chỉ hỏi thôi Windows cũng đã nối tới máy đó và gửi thông tin đăng nhập. @param {string} abs @param {string} root */
export const remote = (abs, root) => RAW.test(abs) || (abs.startsWith('\\\\') && share(abs) !== share(root));
/** Đường dẫn thiết bị, hoặc share quản trị (`\\máy\C$`, `\\máy\ADMIN$`): lối khác vào chính ổ đĩa của một máy, kể cả máy này. @param {string} abs */
export const backdoor = (abs) => RAW.test(abs) || /^\\\\[^\\]+\\([a-z]|admin)\$(\\|$)/i.test(abs);

const ID = /^claude(-[a-z0-9]+)*$/;
/** Tên instance Claude Code, cũng là id tab. Nó thành đường dẫn (~/.<id>, ~/.deskpocket/desk-<id>.json) nên chỉ nhận đúng dạng này, kể cả khi đọc từ file. */
export const goodId = (/** @type {any} */ v) => typeof v === 'string' && v.length <= 40 && ID.test(v);

/** realpath của phần còn tồn tại gần nhất, nối lại phần chưa tồn tại. Đi từ gốc xuống: số lần hỏi đĩa theo phần có thật, không theo độ dài chuỗi.
 * Windows: hỏi không được vì lý do khác "không có" (junction vòng, không có quyền, ổ chưa mở) thì ném, vì không biết nó trỏ đi đâu. @param {string} abs */
export const real = (abs) => {
  const absent = (/** @type {any} */ e) => { if (WIN && !['ENOENT', 'ENOTDIR'].includes(e.code)) throw e; };
  try { return realpath(abs); } catch (e) { absent(e); }
  let at = path.parse(abs).root, i = 0;
  const parts = abs.slice(at.length).split(path.sep).filter(Boolean);
  try { for (; i < parts.length; i++) at = realpath(path.join(at, parts[i])); } catch (e) { absent(e); }
  return path.join(at, ...parts.slice(i));
};

/** Chỗ mà `p` trỏ tới: `~` là thư mục nhà, tương đối thì tính từ `cwd`. @param {string} p @param {string} cwd */
export const target = (p, cwd) => path.resolve(cwd, p.startsWith('~') ? path.join(HOME, p.slice(1)) : p);

/** `p` là `dir` hay nằm trong đó, chỉ so chữ: cho hai đường dẫn đã là đường dẫn thật (`sameFolder`), kể cả khi không còn trên đĩa. @param {string} p @param {string} dir */
export const below = (p, dir) => p === dir || p.startsWith(dir + path.sep);

/** So trên đường dẫn thật nên symlink trong `cwd` trỏ ra ngoài không lọt. @param {string} p @param {string} cwd */
export const inside = (p, cwd) => {
  const to = target(p, cwd);
  if (WIN && (remote(to, cwd) || oddName(to))) return false;
  let abs, root;
  try { abs = real(to); root = real(cwd); } catch { return false; }
  return abs === root || abs.startsWith(root.endsWith(path.sep) ? root : root + path.sep); // root là `/` thì đã có sẵn dấu `/`
};

/**
 * `p` có nằm trong thư mục `root` không, so bằng định danh thư mục (dev, inode) chứ không bằng chữ: bắt cả chữ hoa chữ thường trên APFS và
 * `/System/Volumes/Data/…`, là những cách viết khác của cùng một chỗ mà `inside` coi là ở ngoài. Dùng cho lệnh cấm: `inside` sai thì mở, không khóa.
 * Không biết `p` trỏ đi đâu thì coi như ở trong. Có hỏi đĩa: đường dẫn do Claude viết phải qua `remote` trước.
 * @param {string} p tuyệt đối @param {string} root
 */
export function under(p, root) {
  const id = (/** @type {string} */ f) => { try { const s = fs.statSync(f, { bigint: true }); return `${s.dev}:${s.ino}`; } catch { return null; } };
  const want = id(root);
  if (!want) return false;
  let d;
  try { d = real(p); } catch { return true; }
  for (; ; d = path.dirname(d)) {
    if (id(d) === want) return true;
    if (path.dirname(d) === d) return false;
  }
}

/**
 * Nhớ thư mục daemon đang đứng; gọi hàm trả về để đứng lại ở đó. Thư mục đó bị xóa trong lúc chờ thì về `/`: không ném lỗi, vì người gọi còn việc phải làm nốt, và không đứng lại trong
 * thư mục của card. Windows thì không nơi nào đổi thư mục hiện tại. @returns {() => void}
 */
export function standing() {
  if (WIN) return () => {};
  let was = '/';
  try { was = process.cwd(); } catch {} // đã bị xóa từ trước
  return () => { try { process.chdir(was); } catch { process.chdir('/'); } };
}

/** Đường dẫn tương đối với `root`, luôn dùng dấu `/` như `listFiles`: giao diện và Thành quả lấy nó làm khóa. @param {string} root @param {string} abs */
export const relative = (root, abs) => path.relative(root, abs).split(path.sep).join('/');

/** ponytail: tối đa 2000 file, bỏ thư mục ẩn và node_modules; đủ cho menu `@`. @param {string} root */
export async function listFiles(root, max = 2000) {
  /** @type {string[]} */ const out = [];
  const dirs = [''];
  while (dirs.length && out.length < max) {
    const rel = /** @type {string} */ (dirs.shift());
    let ents;
    try { ents = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    ents.sort((a, b) => a.name.localeCompare(b.name));
    for (const d of ents) {
      if (d.name.startsWith('.') || d.name === 'node_modules') continue;
      const p = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) dirs.push(p); else if (d.isFile()) out.push(p);
    }
  }
  return out.slice(0, max);
}

/** Tên các thư mục con (kể cả ẩn và symlink tới thư mục), cho hộp chọn thư mục. @param {string} dir */
export async function listDirs(dir) {
  /** @type {string[]} */ const out = [];
  for (const d of await fsp.readdir(dir, { withFileTypes: true }))
    if (d.isDirectory() || (d.isSymbolicLink() && await fsp.stat(path.join(dir, d.name)).then((s) => s.isDirectory(), () => false))) out.push(d.name);
  return out.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
}

const DRIVES = [...'CDEFGHIJKLMNOPQRSTUVWXYZAB'].map((c) => c + ':');
/** @type {Set<string>} */ const asking = new Set(); // ổ chưa trả lời: ổ mạng chết giữ một luồng của Node cả chục giây, mà Node chỉ có bốn luồng cho mọi việc với file
/** @type {Set<string>} */ const drives = new Set(); // ổ đã trả lời là có
/** @type {Promise<string[]>|null} */ let scan = null;
/**
 * Các ổ đĩa của máy Windows (`C:`, `D:`). Hỏi tối đa hai ổ một lúc, kể cả ổ còn treo từ lần trước; mỗi ổ chờ 1 giây, cả lượt 2 giây.
 * Ổ chưa kịp hỏi thì theo câu trả lời lần trước, ổ đang treo thì bỏ. @param {(p: string) => Promise<any>} [access]
 */
export function listDrives(access = fsp.access) {
  const todo = [...DRIVES], end = Date.now() + 2000;
  const ask = async () => {
    for (let d; asking.size < 2 && Date.now() < end && (d = todo.shift());) {
      if (asking.has(d)) continue;
      const drive = d;
      asking.add(d);
      const said = access(d + '\\').then(() => drives.add(drive), () => drives.delete(drive)).finally(() => asking.delete(drive));
      /** @type {any} */ let t;
      await Promise.race([said, new Promise((r) => { t = setTimeout(r, Math.min(1000, end - Date.now())); })]);
      clearTimeout(t);
    }
  };
  return scan ??= Promise.all([ask(), ask()]).then(() => DRIVES.filter((d) => drives.has(d) && !asking.has(d)).sort()).finally(() => { scan = null; });
}

export const idOf = (/** @type {fs.BigIntStats} */ s) => `${s.dev}:${s.ino}`; // bigint: số thường làm tròn mất mã file của Windows
/** Các file cất đăng nhập, khóa (`settings*.json`) và lịch sử câu hỏi của mọi instance ở thư mục nhà `home`, kể cả bản sao lưu, theo `idOf`: nhận ra một liên kết cứng tới chúng. @param {string} home @returns {Set<string>} */
export function loginFiles(home) {
  /** @type {Set<string>} */ const out = new Set();
  const list = (/** @type {string} */ d) => { try { return fs.readdirSync(d); } catch { return []; } };
  for (const d of [home, ...list(home).filter((n) => /^\.claude(-|$)/i.test(n)).flatMap((n) => [path.join(home, n), path.join(home, n, 'backups')])])
    for (const n of list(d)) if (/^(\.(claude|credentials)\.json|settings.*\.json$|history\.jsonl)/i.test(n)) try { out.add(idOf(fs.statSync(path.join(d, n), { bigint: true }))); } catch {}
  return out;
}

/** Lệnh PowerShell như khi nó chạy: `g""it` là `git`, `."."` là `..`; nháy cong cũng là nháy (đã đo: Claude Code tự cho phép các cách viết này). @param {unknown} s */
export const unquote = (s) => String(s ?? '').replace(/[`'"\u2018-\u201e]/g, '');


/**
 * Lệnh nhắc tới chỗ cất đăng nhập của Claude Code: `.claude.json` và bản sao lưu của nó, `.credentials.json`, mục Keychain của macOS, hoặc thư mục cấu hình ở
 * thư mục nhà (`~/.claude`, `~/.claude-<tên>`; trừ `skills/` và `plans/` trong đó). Từ chối ở mọi chế độ, kể cả "Bỏ qua quyền": lệnh thường nay không hỏi,
 * lệnh ngoài sandbox và mọi lệnh trên Windows không có gì khác giữ. `.claude/` của dự án thì không tính.
 * ponytail: xét chữ của lệnh sau khi bỏ nháy. Vẫn lọt: mẫu (`~/.cl*`), tên ghép trong biến, `cd ~` rồi đường dẫn tương đối, tìm cả thư mục nhà (`grep -r x ~`),
 * chương trình tự mở file. Muốn chắc hơn thì cần sandbox trên Windows. @param {unknown} command @param {string} [home]
 */
export function store(command, home = HOME) {
  const bare = unquote(command), at = home.replaceAll('\\', '/').replace(/[.*+?^${}()|[\]]/g, '\\$&');
  const dir = new RegExp(`(?:~|\\$HOME|\\$\\{HOME\\}|\\$env:(?:USERPROFILE|HOME)|%USERPROFILE%|${at})/+\\.claude(?:-[a-z0-9]+)*(?![\\w.-])(?!/+(?:skills|plans)(?:[/\\s]|$))`, 'i');
  return [bare.replaceAll('\\', '/'), bare.replaceAll('\\', '')].some((s) => /\.claude(-[a-z0-9]+)*\.json|\.credentials\.json|Claude Code-credentials/i.test(s) || dir.test(s));
}

const PRIVATE = new RegExp(`^(\\.env([.*?].*)?|${PRIVATE_NAMES.map((n) => n.replace('.', '\\.')).join('|')})$`, 'i');
const PRIVATE_FILE = /^id_(rsa|ed25519)|\.(pem|key|pfx|p12|keystore)$|credential|secret|token|password|passwd/i;
/** Đường dẫn có tên riêng tư: bảng "Tên riêng tư" trong docs/plans/2026-12-28-bot-hoi-quyen.md. Dấu `\` và `/` như nhau trên mọi máy. @param {string} p */
export function secret(p) {
  const parts = p.split(/[\\/:]+/).filter(Boolean);
  return PRIVATE_FILE.test(parts.at(-1) ?? '') || parts.some((n, i) => n.split(/[()|]/).some((x) => PRIVATE.test(x)) || /^\.docker config\.json$|^\.kube config$/i.test(`${n} ${parts[i + 1]}`));
}
