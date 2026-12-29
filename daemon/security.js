// @ts-check
// Các lớp bảo mật localhost: docs/ARCHITECTURE.md mục 7.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { realpathSync, statSync } from 'node:fs';
import { WIN, realpath, oddName, remote, inside, under, backdoor } from './paths.js';
import os from 'node:os';
import path from 'node:path';

/** @param {string|undefined} host @param {number} port */
export const checkHost = (host, port) => host === `127.0.0.1:${port}` || host === `localhost:${port}`;

/** @param {string|undefined} origin @param {number} port */
export const checkOrigin = (origin, port) => origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;

export const newToken = () => crypto.randomBytes(32).toString('hex');

/** Đường dẫn tuyệt đối của file tĩnh được phép phục vụ, hoặc null. @param {string} root @param {string} urlPath */
export function staticPath(root, urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split('?')[0]); } catch { return null; }
  if (p.includes('\0')) return null;
  if (p === '/') p = '/index.html';
  let abs = path.resolve(root, '.' + p);
  if (WIN && oddName(abs)) return null; // `/src/con` là thiết bị, không phải file
  /** @param {string} f */
  const real = (f) => { try { return realpathSync(f); } catch (e) { if (/** @type {any} */ (e).code === 'ENOENT') return f; throw e; } };
  let r;
  try { r = real(root); abs = real(abs); } catch { return null; } // theo symlink rồi mới so danh sách cho phép
  if (abs === path.join(r, 'index.html')) return abs;
  for (const dir of ['src', 'assets']) if (abs.startsWith(path.join(r, dir) + path.sep)) return abs;
  return null;
}

/**
 * Thư mục làm việc của một card (đã qua `resolveFolder`, hoặc đọc từ file lưu nên chưa đáng tin) có còn chạy được không: đúng đường dẫn
 * thật mà `resolveFolder` cho ra, còn đó, là thư mục. Thành symlink thì không: nó có thể trỏ đi nơi khác. Đồng bộ, để gọi ngay trước lúc chạy.
 * @param {string} cwd
 */
export function sameFolder(cwd) {
  try { return path.isAbsolute(cwd) && realpath(cwd) === cwd && statSync(cwd).isDirectory(); } catch { return false; }
}

/** Thư mục nằm trong `own`, chỗ DeskPocket cất dữ liệu. @param {string} cwd @param {string|null} own */
export const ownFolder = (cwd, own) => !!own && ((WIN && backdoor(cwd)) || under(cwd, own));
/** Vì sao không làm việc được ở `cwd`: không còn là thư mục thật, chứa cả chỗ tạm `run` của DeskPocket, hoặc nằm trong `own`. null: được. @param {string} cwd @param {string} run @param {string|null} own */
export const unfitFolder = (cwd, run, own) => !sameFolder(cwd) || inside(run, cwd) ? 'folder-gone' : ownFolder(cwd, own) ? 'folder-own' : null;

/**
 * Thư mục của một phiên Claude Code. Windows: nó được ghi đúng chữ hoa thường người dùng gõ (`cd c:\repo`, đo 29/12), mà `sameFolder` cần
 * đường dẫn thật. Khác hơn thế (junction, symlink) thì không đổi. @param {string} cwd
 */
export function trueCase(cwd) {
  if (WIN) try { const to = realpath(cwd); if (to.toLowerCase() === cwd.toLowerCase()) return to; } catch {}
  return cwd;
}

/** @param {string|null} input @returns {Promise<{cwd: string|null, error?: string}>} */
export async function resolveFolder(input) {
  if (input === null) return { cwd: null };
  try {
    const p = input === '~' || input.startsWith('~/') || (WIN && input.startsWith('~\\')) ? path.join(os.homedir(), input.slice(1)) : input;
    const cwd = await fs.realpath(p);
    if (WIN && (remote(cwd, cwd) || oddName(cwd))) throw new Error('thiết bị'); // ổ mạng thì được
    if (!(await fs.stat(cwd)).isDirectory()) return { cwd: null, error: 'Đây không phải thư mục.' };
    return { cwd };
  } catch {
    return { cwd: null, error: 'Không tìm thấy thư mục này.' };
  }
}
