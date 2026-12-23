// @ts-check
// Thư mục tạm của lần chạy này, và dọn thư mục mà daemon chết đột ngột để lại.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Thư mục thật (không phải symlink) của chính người dùng này → stat, không thì null. @param {string} p */
const mine = (p) => {
  try { const s = fs.lstatSync(p); return s.isDirectory() && s.uid === process.getuid?.() ? s : null; } catch { return null; }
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
    if (!s || (s.mode & 0o777) !== 0o700) tmpRoot = null;
  }
  if (!tmpRoot) {
    const dir = tmpRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), `dp-${process.pid}-`));
    process.once('exit', () => remove(dir));
  }
  for (const d of ['.git', 'empty']) fs.mkdirSync(path.join(tmpRoot, d), { recursive: true, mode: 0o700 });
  return tmpRoot;
}

/** Tiến trình `pid` còn sống, kể cả khi thuộc người khác (EPERM). @param {number} pid */
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return /** @type {any} */ (e).code !== 'ESRCH'; } };

/**
 * Xóa thư mục tạm của những daemon đã chết mà chưa kịp dọn. Chỉ đụng thư mục thật, của chính người dùng này, đúng tên `dp-<pid>-<6 ký tự>`,
 * và `pid` không còn chạy: daemon khác đang mở thì để yên. @param {string} [tmp]
 */
export function sweep(tmp = os.tmpdir()) {
  /** @type {string[]} */ let names = [];
  try { names = fs.readdirSync(tmp); } catch {}
  for (const n of names) {
    const pid = /^dp-(\d+)-[A-Za-z0-9]{6}$/.exec(n)?.[1], p = path.join(tmp, n);
    if (!pid || alive(Number(pid))) continue;
    remove(p);
  }
}
