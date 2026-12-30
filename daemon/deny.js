// @ts-check
// Luật cấm khai cho Claude (`permissions.deny`) trong `.claude/settings.json` và `settings.local.json` của dự án, và trong `settings.json` của người dùng. Chỉ lấy đúng phần này, và chỉ
// để siết: mọi thứ khác trong các file đó vẫn không nạp. Plan: docs/plans/2026-12-29-tuong-duong-claude-code.md (mục 3a), docs/plans/2026-12-30-luat-cam-cai-dat-rieng.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitRoot } from './mcp.js';
import { WIN, inside, readPlain, realpath, under } from './paths.js';

export const MAX_RULES = 200, MAX_CHARS = 8000, MAX_TOTAL = 24000; // luật đi vào dòng lệnh của Claude Code hai lần, mà Windows chỉ cho 32.767 ký tự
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

const same = (/** @type {string} */ a, /** @type {string} */ b) => under(a, b) && under(b, a);
/** Chỗ thật của file, để nhận ra một file nằm dưới hai đường dẫn. @param {string} f */
const spot = (f) => { try { return realpath(f); } catch { return f; } };

/**
 * `permissions.deny` trong một file cài đặt; `null` là có file mà không đọc được. Bỏ mục không phải chuỗi, và luật bắt đầu bằng `!` (gỡ bớt luật đứng trước nó).
 * `within`: file do repo viết, nên phải nằm thật trong thư mục này. File của người dùng thì theo symlink: nhiều người để nó trong kho dotfiles.
 * @param {string} file @param {string|null} within @returns {string[]|null}
 */
function read(file, within) {
  try { fs.lstatSync(file); } catch (e) { return ['ENOENT', 'ENOTDIR'].includes(/** @type {any} */ (e).code) ? [] : null; }
  try {
    if (within && !inside(file, within)) return null;
    const list = JSON.parse(/** @type {Buffer} */ (readPlain(realpath(file), MAX_FILE)).toString('utf8').replace(/^\ufeff/, ''))?.permissions?.deny;
    return Array.isArray(list) ? list.filter((r) => typeof r === 'string' && r.trim() && !/^[^(]*\(\s*!/.test(r)) : [];
  } catch { return null; }
}

/**
 * Các thư mục mà Claude Code tìm `settings.local.json` khi đứng ở `dir`: gốc của repo chính (kể cả khi `dir` là thư mục con hay một git worktree) và chính `dir`. Không tìm ở gốc
 * khi chạy trên Windows, khi gốc là thư mục nhà, hay khi gốc thuộc người khác (đo và tra 30/12, docs/plans/2026-12-30-luat-cam-cai-dat-rieng.md).
 * @param {string} dir @param {string[]} homes @param {boolean} win
 */
function localDirs(dir, homes, win) {
  if (win) return [dir];
  const { main } = gitRoot(dir), uid = process.getuid?.();
  const mine = (/** @type {string} */ f) => { const s = fs.statSync(f, { throwIfNoEntry: false }); return !s || uid === undefined || s.uid === uid; };
  try { return main !== dir && !homes.some((h) => same(main, h)) && ['', '.git', '.claude'].every((n) => mine(path.join(main, n))) ? [main, dir] : [dir]; } catch { return [dir]; }
}

/**
 * Luật cấm cho card ở `cwd` (null: "Không thư mục", chỉ có luật của người dùng): `settings.json` của người dùng ở `user`, `.claude/settings.json` và `settings.local.json` của dự án.
 * `managed`, `settings`: cho hai chỗ đặt luật (`optionsFor`). `code`: `deny-big` (ở bản riêng còn `deny-big-apart`) là quá trần, tính chung cho mọi file, lượt không được chạy, vì bỏ
 * bớt luật là âm thầm nới; `deny-unread` (`-local`, `-user`) là có file mà không đọc được, lượt vẫn chạy và card nói ra, như Claude Code cũng bỏ qua file hỏng. `more`: hỏng nhiều file thì các mã còn lại.
 * `from`: thư mục gốc của một bản riêng. File cấu hình chưa commit, hay bị `.gitignore`, thì không có ở bản riêng, nên lấy luật của cả hai chỗ; và Claude biết đường dẫn của thư
 * mục gốc, nên mỗi luật công cụ file có thêm một bản chặn ở đó (`rooted`), ở **cả** `managed`: máy thường chỉ tính luật ở đó.
 * @param {string|null} cwd @param {string|null} [user] thư mục cấu hình của tab @param {string|null} [from]
 * @returns {{managed: string[], settings: string[], code: 'deny-big'|'deny-big-apart'|Unread|null, more?: Unread[]}}
 * @typedef {'deny-unread'|'deny-unread-local'|'deny-unread-user'} Unread
 */
export function denyOf(cwd, user = null, from = null, win = WIN) {
  const dirs = cwd === null ? [] : from ? [cwd, from] : [cwd], homes = [os.homedir(), ...(user ? [path.dirname(user)] : [])];
  /** Luật của cùng một tên file ở nhiều thư mục; một file dưới hai đường dẫn thì tính một lần, và chỉ coi là hỏng khi đứng từ thư mục nào cũng không đọc được (bản riêng có symlink tới file của thư mục gốc). @param {string[]} at @param {string} name */
  const all = (at, name) => {
    const files = new Map(); for (const d of at) { const f = path.join(d, '.claude', name), k = spot(f); if (!files.get(k)) files.set(k, read(f, d)); }
    return { files, rules: [...files.values()].flatMap((l) => l ?? []), bad: [...files].flatMap(([k, l]) => l ? [] : [k]) };
  };
  const team = all(dirs, 'settings.json'), own = all(dirs.flatMap((d) => localDirs(d, homes, win)), 'settings.local.json');
  const file = user && path.join(user, 'settings.json'), list = file ? read(file, null) : [], at = file && spot(file), twice = !!team.files.get(at); // ở thư mục nhà, `~/.claude/settings.json` là cả của người dùng lẫn của dự án (đọc được ở cả hai vai)
  // `/x` trong file của người dùng neo ở thư mục cấu hình của tab, không ở thư mục làm việc
  const mine = (list ?? []).map((r) => r.replace(/^(\s*(?:Read|Edit|Write|NotebookEdit|Glob|Grep)\(\s*)\/(?!\/)/, (_, a) => `${a}~/${path.basename(/** @type {string} */ (user))}/`));
  const uniq = (/** @type {string[]} */ l) => [...new Set(l)], fix = (/** @type {string} */ r, at = cwd) => at === null ? r : anchored(r, at), size = (/** @type {string[]} */ l) => l.reduce((n, r) => n + cost(r), 0);
  const rules = uniq([...mine, ...team.rules, ...own.rules]), said = twice ? uniq([...team.rules, ...own.rules]) : rules; // `said`: phần tính vào trần
  const big = (/** @type {'deny-big'|'deny-big-apart'} */ code) => ({ managed: [], settings: [], code });
  if (said.length > MAX_RULES || size(said.map((r) => fix(r, from ?? cwd))) > MAX_CHARS) return big('deny-big');
  const there = from ? rules.flatMap((r) => rooted(r, from) ?? []) : [], managed = uniq([...rules, ...there]), settings = uniq([...rules.map((r) => fix(r)), ...there]);
  // ở bản riêng mỗi luật nằm trên dòng lệnh tới bốn lần, ở thư mục nhà cũng có luật nằm bốn lần, nên còn trần cho tất cả, tính cả dấu ngăn cách (5 ký tự mỗi luật)
  if (size(managed) + size(settings) + 5 * (managed.length + settings.length) > MAX_TOTAL) return big(from ? 'deny-big-apart' : 'deny-big');
  const [code = null, ...more] = /** @type {Unread[]} */ ([!list && 'deny-unread-user', team.bad.some((f) => list || f !== at) && 'deny-unread', own.bad.length && 'deny-unread-local'].filter(Boolean));
  return { managed, settings, code, ...(more.length ? { more } : {}) };
}
