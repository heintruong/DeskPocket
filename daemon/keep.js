// @ts-check
// Claude Code chạy ở terminal trên cùng thư mục cấu hình thì xóa phiên có giờ sửa cũ hơn `cleanupPeriodDays` (mặc định 30 ngày), kể cả
// phiên của card. Ở đây đẩy giờ sửa của đúng những phiên bàn còn cần, không đổi nội dung. Người dùng hay công ty đã tự khai thời hạn thì
// không đụng gì. Plan: docs/plans/2026-12-30-giu-phien-30-ngay.md.
import fsp from 'node:fs/promises';
import path from 'node:path';

const DAY = 24 * 3600 * 1000; // ms
const AGE = 7 * DAY; // giờ sửa được đặt về đây, không phải "bây giờ": phiên cũ sẽ nhảy lên trước việc người dùng vừa làm ở terminal
const STALE = 8 * DAY; // chỉ đổi khi cũ hơn mức này: không thì giờ nào cũng đổi lại mọi phiên cũ, và phần mềm sao lưu chép lại chúng

/** Chỗ công ty đặt cấu hình quản lý của máy. */
const MANAGED = process.platform === 'win32' ? 'C:\\Program Files\\ClaudeCode' : process.platform === 'darwin' ? '/Library/Application Support/ClaudeCode' : '/etc/claude-code';

/** File cấu hình có khai `cleanupPeriodDays`. Không có file, hay đọc không ra: không khai. @param {string} file */
const says = (file) => fsp.readFile(file, 'utf8').then((t) => JSON.parse(t.replace(/^\uFEFF/, '')).cleanupPeriodDays !== undefined).catch(() => false);
/** @param {string} dir */
const entries = (dir) => fsp.readdir(dir, { withFileTypes: true }).catch(() => []);

/**
 * @param {string} cfg thư mục cấu hình của instance @param {Set<string>} sids phiên bàn còn cần
 * @param {{managed?: string, now?: () => number, touch?: typeof fsp.lutimes}} [o] cho test
 */
export async function keepSessions(cfg, sids, { managed = MANAGED, now = Date.now, touch = fsp.lutimes } = {}) {
  if (!sids.size) return;
  const more = path.join(managed, 'managed-settings.d');
  const settings = [path.join(cfg, 'settings.json'), path.join(managed, 'managed-settings.json'), ...(await entries(more)).filter((f) => f.name.endsWith('.json')).map((f) => path.join(more, f.name))];
  if ((await Promise.all(settings.map(says))).some(Boolean)) return;
  const projects = path.join(cfg, 'projects');
  try { if (!(await fsp.realpath(projects)).startsWith(await fsp.realpath(cfg) + path.sep)) return; } catch { return; }
  const t = now(), at = new Date(t - AGE);
  /** File hay thư mục thật (cả bên trong) cũ hơn `STALE` thì đặt giờ sửa bằng `at`; symlink thì không đụng. Lỗi nào cũng chỉ bỏ riêng chỗ đó. @param {string} p */
  async function bump(p) {
    try {
      const s = await fsp.lstat(p);
      if (s.isDirectory()) for (const name of await fsp.readdir(p)) await bump(path.join(p, name));
      if ((s.isDirectory() || s.isFile()) && s.mtimeMs < t - STALE) await touch(p, s.atime, at);
    } catch { /* vừa bị xóa, hay không đổi được */ }
  }
  // ponytail: mỗi lần đọc hết tên trong projects/; hàng chục nghìn phiên thì nhớ lại thư mục của từng phiên
  for (const project of await entries(projects)) {
    if (!project.isDirectory()) continue; // symlink không phải thư mục
    const dir = path.join(projects, project.name);
    for (const f of await entries(dir)) {
      const sid = f.isDirectory() ? f.name : f.isFile() && f.name.endsWith('.jsonl') ? f.name.slice(0, -6) : '';
      if (sids.has(sid)) await bump(path.join(dir, f.name));
    }
  }
}
