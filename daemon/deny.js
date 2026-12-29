// @ts-check
// Luật cấm mà dự án khai cho Claude (`permissions.deny` trong `.claude/settings.json`). Chỉ lấy đúng phần này, và chỉ để siết: mọi thứ khác trong file đó vẫn không nạp.
// Plan: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WIN, inside, under } from './paths.js';

export const MAX_RULES = 200, MAX_CHARS = 8000, MAX_APART = 24000; // luật đi vào dòng lệnh của Claude Code hai lần, mà Windows chỉ cho 32.767 ký tự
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
 * Luật công cụ file viết lại để chặn ở `root` đúng những gì nó chặn ở thư mục làm việc. Theo cách Claude Code hiểu (đo 30/12, daemon/test/plugins-real.test.mjs): `./` ở đầu
 * không có nghĩa gì, `/x` neo ở thư mục, `a/b` cũng neo ở đó, còn `x` và cả `x/**` thì khớp ở mọi tầng. `null`: luật không gắn với thư mục làm việc (`Bash(…)`, `Read`,
 * `~/x`, `//x`) hoặc không chặn gì. @param {string} rule @param {string} root
 */
export function rooted(rule, root, win = WIN) {
  const m = /^(\s*(?:Read|Edit|Write|NotebookEdit|Glob|Grep)\()(?:\.\/)?(?!~\/|\/\/)(.*)\)\s*$/s.exec(rule), p = m?.[2] ?? '';
  if (!m || !p || p === '/') return null;
  const out = anchored(`${m[1]}${p[0] === '/' ? '' : /\/./.test(p.replace(/\/\*\*$/, '')) ? '/' : '/**/'}${p})`, root, win);
  return out.startsWith(m[1] + '//') ? out : null; // ổ mạng của Windows không viết được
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
 * Luật cấm của dự án ở `cwd`. `managed`, `settings`: cho hai chỗ đặt luật (`optionsFor`). `code`: `deny-big` (ở bản riêng còn `deny-big-apart`) là quá trần, lượt không được chạy, vì bỏ bớt luật là âm thầm
 * nới; `deny-unread` là có file mà không đọc được, lượt vẫn chạy và card nói ra, như Claude Code cũng bỏ qua file hỏng.
 * `from`: thư mục gốc của một bản riêng. File cấu hình chưa commit, hay bị `.gitignore`, thì không có ở bản riêng, nên lấy luật của cả hai chỗ; và Claude biết đường dẫn của thư
 * mục gốc, nên mỗi luật công cụ file có thêm một bản chặn ở đó (`rooted`), ở **cả** `managed`: máy thường chỉ tính luật ở đó.
 * @param {string} cwd @param {string|null} [user] thư mục cấu hình của tab @param {string|null} [from]
 * @returns {{managed: string[], settings: string[], code: 'deny-big'|'deny-big-apart'|'deny-unread'|null}}
 */
export function denyOf(cwd, user = null, from = null) {
  const lists = (from ? [cwd, from] : [cwd]).map((d) => read(d, user)), rules = [...new Set(lists.flatMap((l) => l ?? []))];
  const there = from ? rules.flatMap((r) => rooted(r, from) ?? []) : [], uniq = (/** @type {string[]} */ l) => [...new Set([...l, ...there])];
  const managed = uniq(rules), settings = uniq(rules.map((r) => anchored(r, cwd))), size = (/** @type {string[]} */ l) => l.reduce((n, r) => n + cost(r), 0);
  const big = (/** @type {'deny-big'|'deny-big-apart'} */ code) => ({ managed: [], settings: [], code });
  if (rules.length > MAX_RULES || size(rules.map((r) => anchored(r, from ?? cwd))) > MAX_CHARS) return big('deny-big');
  // ở bản riêng mỗi luật nằm trên dòng lệnh tới bốn lần nên còn trần cho cả bốn, tính cả dấu ngăn cách (5 ký tự mỗi luật)
  if (from && size(managed) + size(settings) + 5 * (managed.length + settings.length) > MAX_APART) return big('deny-big-apart');
  return { managed, settings, code: lists.includes(null) ? 'deny-unread' : null };
}
