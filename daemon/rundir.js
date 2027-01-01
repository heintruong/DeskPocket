// @ts-check
// Thư mục tạm của lần chạy này, và dọn thư mục mà daemon chết đột ngột để lại.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WIN, realpath } from './paths.js';

/** Thư mục thật (không phải symlink) của chính người dùng này → stat, không thì null. Windows không có uid và mode: dựa vào quyền của thư mục người dùng (TEMP, thư mục nhà). @param {string} p */
const mine = (p) => {
  try { const s = fs.lstatSync(p); return s.isDirectory() && (WIN || s.uid === process.getuid?.()) ? s : null; } catch { return null; }
};
const remove = (/** @type {string} */ p) => { if (mine(p)) try { fs.rmSync(p, { recursive: true, force: true }); } catch {} };

/** @type {string|null} */ let tmpRoot = null;
/**
 * Thư mục tạm riêng của lần chạy này (chỉ chủ máy đọc được), xóa khi tiến trình thoát. `.git` trống chặn Claude Code đi tiếp lên
 * thư mục cha để tìm skill; `empty` là chỗ làm việc của "Không thư mục"; `att` là file đính kèm nằm trên đĩa (daemon/blobs.js).
 * Gọi trước mỗi lượt: hệ điều hành có thể đã dọn, khi đó tạo lại đúng chỗ cũ. Ở chỗ cũ mà là thứ khác (symlink, thư mục của người khác, quyền
 * không phải 0700) thì không dùng, mở thư mục mới.
 */
export function runDir() {
  if (tmpRoot) {
    try { fs.mkdirSync(tmpRoot, { mode: 0o700 }); } catch {} // thường là đã có; ai đó vừa chiếm chỗ thì bị bắt ở dòng dưới
    const s = mine(tmpRoot);
    if (!s || (!WIN && (s.mode & 0o777) !== 0o700)) tmpRoot = null;
  }
  if (!tmpRoot) {
    const dir = tmpRoot = fs.mkdtempSync(path.join(realpath(os.tmpdir()), `dp-${process.pid}-`));
    process.once('exit', () => remove(dir));
  }
  for (const d of ['.git', 'empty']) fs.mkdirSync(path.join(tmpRoot, d), { recursive: true, mode: 0o700 });
  return tmpRoot;
}

/**
 * Chỗ làm việc cố định của các card "Không thư mục": `dir` (~/.deskpocket/empty), để session của chúng nằm chung một chỗ qua các lần khởi động.
 * `.git` trống chặn Claude Code đi ngược lên thư mục nhà. Claude Code đọc CLAUDE.md và cấu hình git ở đây, nên chỉ dùng khi nó đúng là thư mục
 * thật của người dùng này và không có gì khác bên trong; không thì null, và để yên thứ đang nằm đó. @param {string} dir @returns {string|null}
 */
export function fixedEmpty(dir) {
  const git = path.join(dir, '.git');
  try {
    for (const d of [dir, git]) {
      try { fs.mkdirSync(d, { mode: 0o700 }); } catch {} // đã có: dòng dưới xét
      const s = mine(d);
      if (!s) return null;
      if (!WIN && s.mode & 0o077) fs.chmodSync(d, 0o700);
    }
    const other = (/** @type {string} */ d, /** @type {string[]} */ ok) => fs.readdirSync(d).some((n) => !ok.includes(n));
    return other(dir, ['.git', '.DS_Store']) || other(git, []) ? null : realpath(dir);
  } catch { return null; }
}

/**
 * Thư mục mặc định, khi người dùng không chọn thư mục nào: `DeskPocket` trong thư mục nhà. Là thư mục bình thường, người dùng tự mở và để file vào được, nên không đổi quyền
 * và không đụng gì bên trong. Trả đường dẫn thật; null khi không tạo được, hoặc chỗ đó đang là thứ khác. @param {string} home bắt buộc, để bài test không tạo nhầm ở nhà thật @returns {Promise<string|null>}
 */
export async function workDir(home) {
  const dir = path.join(home, 'DeskPocket');
  try {
    await fs.promises.mkdir(dir).catch(() => {}); // thường là đã có; không tạo được thì dòng dưới biết
    return (await fs.promises.stat(dir)).isDirectory() ? await fs.promises.realpath(dir) : null; // không dùng `realpath` ở trên: trên macOS nó giữ chữ hoa chữ thường được gõ, còn menu thư mục thì không, và khóa thư mục so theo chữ
  } catch { return null; }
}

/** Tiến trình `pid` còn sống, kể cả khi thuộc người khác (EPERM). @param {number} pid */
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return /** @type {any} */ (e).code !== 'ESRCH'; } };

const PS = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), QUIET = ['-NoProfile', '-NonInteractive', '-Command'];
/** @param {number} pid @returns {[string, string[], any]} */
const birth = (pid) => [...(WIN ? /** @type {[string, string[]]} */ ([PS, [...QUIET, `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().ToString('o')`]])
  : /** @type {[string, string[]]} */ (['ps', ['-o', 'lstart=', '-p', String(pid)]])), { encoding: 'utf8', timeout: 10_000, windowsHide: true, env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } }];
const when = (/** @type {string} */ out) => Date.parse(out.trim() + (WIN ? '' : ' UTC')) || 0;
/** Lúc tiến trình `pid` khởi động (ms, làm tròn xuống tới giây), 0 khi không biết: phân biệt nó với tiến trình cũ từng mang số đó. Mở một chương trình của hệ điều hành, trên Windows mất tới cả giây. @param {number} pid @returns {Promise<number>} */
export const startedAt = (pid) => new Promise((ok) => { execFile(...birth(pid), (/** @type {any} */ e, /** @type {string} */ out) => ok(e ? 0 : when(out))); });
/** Như trên mà daemon đứng chờ: chỉ dùng lúc mới mở. @param {number} pid */
export const startedAtNow = (pid) => { const [bin, args, o] = birth(pid); try { return when(execFileSync(bin, args, { ...o, stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return 0; } };
/**
 * Windows: còn `git worktree remove` nào đang xóa bản riêng tên `own` không, null khi không hỏi được. Không dùng PID được: `git` mà daemon chạy chỉ là cái vỏ (`cmd\git.exe`), chết cùng daemon, còn `git` thật do nó mở thì xóa tiếp.
 * @param {string} own chỉ gồm chữ thường, số và `-` @returns {Promise<boolean|null>}
 */
export const removing = (own) => new Promise((ok) => { execFile(PS, [...QUIET, `@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'git.exe' -and $_.CommandLine -like '*worktree remove*${own}*' }).Count`], { encoding: 'utf8', timeout: 20_000, windowsHide: true }, (/** @type {any} */ e, /** @type {string} */ out) => ok(e || !/^\d+$/.test(out.trim()) ? null : Number(out) > 0)); });

/**
 * Xóa thư mục tạm của những daemon đã chết mà chưa kịp dọn. Chỉ đụng thư mục thật, của chính người dùng này, đúng tên `dp-<pid>-<6 ký tự>`,
 * và `pid` không còn chạy: daemon khác đang mở thì để yên. @param {string} [tmp] @param {string} [head] chữ đầu của tên; `.git` cho `stand` của daemon/apart.js
 */
export function sweep(tmp = os.tmpdir(), head = 'dp') {
  /** @type {string[]} */ let names = [];
  try { names = fs.readdirSync(tmp); } catch {}
  for (const n of names) {
    const pid = n.startsWith(head + '-') && /^(\d+)-[A-Za-z0-9]{6}$/.exec(n.slice(head.length + 1))?.[1], p = path.join(tmp, n);
    if (!pid || alive(Number(pid))) continue;
    remove(p);
  }
}
