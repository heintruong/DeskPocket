// @ts-check
// Luật cấm mà dự án khai cho Claude (`permissions.deny` trong `.claude/settings.json`). Chỉ lấy đúng phần này, và chỉ để siết: mọi thứ khác trong file đó vẫn không nạp.
// Plan: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WIN, inside, under } from './paths.js';

export const MAX_RULES = 200, MAX_CHARS = 8000; // luật đi vào dòng lệnh của Claude Code hai lần, mà Windows chỉ cho 32.767 ký tự
const MAX_FILE = 1024 * 1024;
/** Độ dài của một luật trên dòng lệnh: là chuỗi JSON nằm trong một tham số có ngoặc, nên mỗi dấu `"` tốn 4 ký tự. @param {string} r */
const cost = (r) => JSON.stringify(JSON.stringify(r)).length - 6;

/**
 * Luật `Tool(/x)` neo ở thư mục làm việc, nhưng chỉ khi Claude Code đọc nó từ cấu hình dự án hay `managedSettings`. Ở `settings` thì nó neo chỗ khác và không chặn gì (đã đo),
 * nên phải viết đường dẫn tuyệt đối: `Tool(//<thư mục>/x)`. Windows: `C:\a` viết là `//c/a`; ổ mạng không có cách viết nên để nguyên. @param {string} rule @param {string} cwd
 */
export function anchored(rule, cwd, win = WIN) {
  const m = /^(\s*(?:Read|Edit|Write|NotebookEdit|Glob|Grep)\(\s*)\/(?!\/)/.exec(rule), drive = win ? /^([a-z]):[\\/]/i.exec(cwd) : null;
  if (!m || (win && !drive)) return rule;
  const at = (drive ? `/${drive[1].toLowerCase()}/${cwd.slice(3).replaceAll('\\', '/')}` : cwd.replaceAll('\\', '\\\\')).replace(/\/+$/, '').replace(/[[\]*?]/g, '\\$&');
  return `${m[1]}/${at}/${rule.slice(m[0].length)}`;
}

/**
 * `permissions.deny` trong `.claude/settings.json` của `dir`; `null` là có file mà không đọc được. Bỏ mục không phải chuỗi, và luật bắt đầu bằng `!` (gỡ bớt luật đứng trước nó).
 * `dir` là thư mục nhà thì file đó là của người dùng, không phải của dự án: không đọc, dù card ở tab nào. @param {string} dir @param {string|null} user @returns {string[]|null}
 */
function read(dir, user) {
  const file = path.join(dir, '.claude', 'settings.json');
  try { fs.lstatSync(file); } catch (e) { return ['ENOENT', 'ENOTDIR'].includes(/** @type {any} */ (e).code) ? [] : null; }
  try {
    if (!inside(file, dir)) return null;
    if ([os.homedir(), ...(user ? [path.dirname(user)] : [])].some((h) => under(dir, h) && under(h, dir))) return [];
    const s = fs.statSync(file);
    if (!s.isFile() || s.size > MAX_FILE) return null;
    const list = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, ''))?.permissions?.deny;
    return Array.isArray(list) ? list.filter((r) => typeof r === 'string' && r.trim() && !/^[^(]*\(\s*!/.test(r)) : [];
  } catch { return null; }
}

/**
 * Luật cấm của dự án ở `cwd`. `managed`, `settings`: cho hai chỗ đặt luật (`optionsFor`). `code`: `deny-big` là quá trần, lượt không được chạy, vì bỏ bớt luật là âm thầm
 * nới; `deny-unread` là có file mà không đọc được, lượt vẫn chạy và card nói ra, như Claude Code cũng bỏ qua file hỏng.
 * `from`: thư mục gốc của một bản riêng. File cấu hình chưa commit, hay bị `.gitignore`, thì không có ở bản riêng, nên lấy luật của cả hai chỗ và neo luật vào cả hai chỗ.
 * @param {string} cwd @param {string|null} [user] thư mục cấu hình của tab @param {string|null} [from]
 * @returns {{managed: string[], settings: string[], code: 'deny-big'|'deny-unread'|null}}
 */
export function denyOf(cwd, user = null, from = null) {
  const dirs = from ? [cwd, from] : [cwd], lists = dirs.map((d) => read(d, user));
  const managed = [...new Set(lists.flatMap((l) => l ?? []))], settings = [...new Set(dirs.flatMap((d) => managed.map((r) => anchored(r, d))))];
  if (managed.length > MAX_RULES || settings.reduce((n, r) => n + cost(r), 0) > MAX_CHARS) return { managed: [], settings: [], code: 'deny-big' };
  return { managed, settings, code: lists.includes(null) ? 'deny-unread' : null };
}
