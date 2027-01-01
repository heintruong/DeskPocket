// @ts-check
// Mỗi thư mục nhà một daemon: hai daemon cùng đọc ghi ~/.deskpocket thì cái sau đè mất bàn của cái trước. Khóa là một giao dịch độc quyền của SQLite trên
// `lock.db`, giữ tới lúc tiến trình thoát; bị giết ngang hay mất điện thì hệ điều hành tự nhả, nên không có khóa cũ nào phải dọn.
// Đừng mở `lock.db` ở chỗ nào khác trong tiến trình đang giữ khóa: trên macOS, Linux, đóng bất kỳ lần mở nào của file là nhả khóa.
// `daemon.json` ({pid, port, version}) nói daemon đang chạy ở cổng nào; chỉ đáng tin khi khóa đang có người giữ. Plan: docs/plans/2027-01-01-zip-kem-node-pwa.md phần C.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const BUSY = 5; // SQLITE_BUSY: tiến trình khác đang giữ
const DIR = path.join(os.homedir(), '.deskpocket');
/** Giữ tham chiếu: bị dọn khỏi bộ nhớ là nhả khóa. @type {DatabaseSync|null} */ let held = null;
const info = (/** @type {string} */ dir) => path.join(dir, 'daemon.json');

/**
 * Giành khóa cho tiến trình này; đã giữ rồi thì thôi, nên scripts/start.mjs và daemon/server.js gọi lần lượt được.
 * @param {string} [dir] @returns {{ok: true} | {ok: false, busy: true} | {ok: false, busy: false, why: string}} `busy`: daemon khác đang giữ; không thì là lỗi, và không được chạy
 */
export function claim(dir = DIR) {
  if (held) return { ok: true };
  const file = path.join(dir, 'lock.db');
  /** @type {DatabaseSync|undefined} */ let db;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    db = new DatabaseSync(file, { timeout: 300 });
    db.exec('PRAGMA journal_mode=MEMORY; BEGIN EXCLUSIVE'); // MEMORY: không để lại file phụ cạnh nó. Giao dịch để mở là khóa; `locking_mode=EXCLUSIVE` thì không được: các bên cùng giữ khóa đọc nên giành cùng lúc là không ai được
    fs.rmSync(info(dir), { force: true }); // của daemon trước, chết mà chưa xóa: người đến sau không được mở theo nó
  } catch (e) {
    try { db?.close(); } catch {}
    return /** @type {any} */ (e).errcode === BUSY ? { ok: false, busy: true } : { ok: false, busy: false, why: `${file}: ${/** @type {any} */ (e).message}` };
  }
  held = db;
  return { ok: true };
}

/** Đã nghe ở `port`: ghi ra cho người đến sau. Chỉ gọi khi đang giữ khóa. Không ghi được thì vẫn chạy: người đến sau chỉ không biết cổng. @param {{port: number, version: string}} at @param {string} [dir] */
export function publish({ port, version }, dir = DIR) {
  const file = info(dir), tmp = `${file}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, port, version }), { mode: 0o600 }); fs.renameSync(tmp, file); } catch (e) { console.error(e); return; } // nguyên tử: không ai đọc được nửa file
  process.once('exit', () => { try { fs.rmSync(file, { force: true }); } catch {} });
}

/** Cổng ghi trong `daemon.json`; file thiếu hay hỏng thì null. Người gọi tự kiểm trang ở cổng đó. @param {string} [dir] @returns {number|null} */
export function portOf(dir = DIR) {
  try { const { port } = JSON.parse(fs.readFileSync(info(dir), 'utf8')); return Number.isInteger(port) && port > 0 && port < 65536 ? port : null; } catch { return null; }
}
