// @ts-check
// Phần chữ (skill, lệnh) của plugin mà người dùng tự cài và tự bật trong Claude Code. Đưa plugin nguyên bản thì `allowed-tools` của nó tự duyệt được công cụ,
// kể cả ghi file ra ngoài thư mục làm việc, và không khóa nào của Claude Code phủ chỗ này (đã đo 30/12). Vì vậy card chỉ nhận một **bản chép đã lọc**.
// Plan: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { inside, loginFiles, oddName, realpath } from './paths.js';
import { runDir } from './rundir.js';
import { cleanHead, copyTree, inSteps, short } from './skills.js';

const MAX_ITEMS = 5000, MAX_BYTES = 50 * 1024 * 1024; // mỗi plugin; plugin lớn nhất đã đo có 1.030 mục
/**
 * Chép `skills/` và `commands/` của plugin ở `from` sang `to` (chưa có), qua hàm chép và phép lọc chung (daemon/skills.js). Không có gì khác của plugin sang được: hook, máy chủ
 * MCP, `bin/`, agent, `settings.json`. Khóa giữ lại là danh sách ngắn hơn của skill dự án: không có `OWN`. ponytail: liên kết cứng tới file khác ở ngoài, trừ chỗ cất đăng nhập, thì
 * không phân biệt được. Trả `cut`: tên các skill, lệnh bị bỏ vì không đọc chắc được phần chúng tự giới hạn; `less`: skill, lệnh bị mất khóa nào.
 * @param {string} from @param {string} to @param {string} name @param {() => Set<string>} [login] @returns {Promise<{cut: string[], less: {name: string, keys: string[]}[]}>}
 */
export async function copyPlugin(from, to, name, login) {
  /** @type {string[]} */ const cut = [];
  /** @type {Map<string, Set<string>>} */ const less = new Map();
  const head = (/** @type {string} */ text, /** @type {string} */ rel) => {
    const id = [name, ...rel.replace(/([\\/]skill)?\.md$/iu, '').split(path.sep).slice(1)].join(':'), s = cleanHead(text, [], (k) => less.set(id, (less.get(id) ?? new Set()).add(k)));
    if (s === null) { cut.push(id); less.delete(id); }
    return s;
  };
  await fsp.mkdir(path.join(to, '.claude-plugin'), { recursive: true, mode: 0o700 });
  await inSteps(copyTree(fs.realpathSync.native(from), to, { subs: ['skills', 'commands'], login, head, items: MAX_ITEMS, bytes: MAX_BYTES }));
  await fsp.writeFile(path.join(to, '.claude-plugin', 'plugin.json'), JSON.stringify({ name }), { mode: 0o600 });
  return { cut: cut.map(short), less: [...less].map(([name, keys]) => ({ name: short(name), keys: [...keys].slice(0, 10).map(short) })) };
}

/**
 * Mã băm của cả một bản chép: tên, loại và nội dung mọi thứ trong đó. `null` khi không đọc hết được. Lệnh chạy ngoài sandbox sửa được bản chép, nên phải so lại trước mỗi lượt.
 * @param {string} dir @returns {Promise<string|null>}
 */
async function sum(dir) {
  const h = crypto.createHash('sha256');
  const walk = async (/** @type {string} */ at, /** @type {string} */ rel) => {
    const all = (await fsp.readdir(at, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1)), files = all.map((d) => d.isFile());
    const read = await Promise.all(all.map((d, i) => (files[i] ? fsp.readFile(path.join(at, d.name)) : null)));
    for (const [i, d] of all.entries()) {
      const r = rel + '/' + d.name, b = read[i];
      h.update(JSON.stringify([r, b ? b.length : d.isDirectory() ? 'dir' : 'khác']));
      if (b) h.update(b); else if (d.isDirectory()) await walk(path.join(at, d.name), r);
    }
  };
  try { await walk(dir, ''); return h.digest('hex'); } catch { return null; }
}

const hash = (/** @type {string} */ s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
/** Chỗ chứa bản chép plugin của **mọi** tab: không card nào được sửa trong đó (`optionsFor`), kể cả bản của tab khác. */
export const plugRoot = () => path.join(runDir(), 'plug');
/** Bản chép plugin của tab có thư mục cấu hình `user`. @param {string} user */
export const ownPlugins = (user) => path.join(plugRoot(), hash(user));

const goodName = (/** @type {string} */ n) => /^[a-z0-9][\w.-]{0,63}$/i.test(n) && !oddName(path.resolve('/', n));
/**
 * Plugin được nạp, từ câu trả lời của `claude plugin list --json`: cài ở mức người dùng, đang bật, không lỗi. Của dự án, có sẵn trong Claude Code (`@builtin`) hay đồng bộ từ
 * claude.ai thì không. Thư mục nguồn chứa cả thư mục cấu hình thì bỏ: "nằm trong plugin" ở đó không còn nghĩa gì. @param {any} raw @param {string} user
 * @returns {{name: string, from: string, version: string}[]}
 */
export function pick(raw, user) {
  /** @type {Map<string, {name: string, from: string, version: string}>} */ const out = new Map();
  for (const p of raw) {
    if (typeof p?.id !== 'string' || p.scope !== 'user' || p.enabled !== true || p.errors?.length || p.id.endsWith('@builtin')) continue;
    const name = p.id.replace(/@[^@]*$/, ''), from = p.readFromFolder ?? p.installPath;
    if (goodName(name) && !out.has(name) && typeof from === 'string' && path.isAbsolute(from) && !inside(user, from)) out.set(name, { name, from, version: String(p.version ?? '') });
  }
  return [...out.values()];
}

/**
 * Plugin của một tab. `ready()` trả thư mục các bản chép để đưa vào card, không bao giờ ném lỗi: hỏng gì thì thiếu plugin, lượt vẫn chạy.
 * Hỏi lại Claude Code khi hai file ghi điều người dùng cài và bật đã đổi. Hỏi ở thư mục **trống**: hỏi trong một repo thì repo bật thêm, tắt bớt được.
 * Bản chép không còn đúng như lúc chép (bị sửa, hay hệ điều hành dọn thư mục tạm) thì chép lại từ nguồn. ponytail: chỉ xét lúc tiến trình của card sắp khởi động.
 * ponytail: plugin sửa tại chỗ mà không đổi phiên bản thì khởi động lại daemon mới thấy, như file phụ của skill riêng.
 * @param {{env: Record<string, string|undefined>, claude: string, user: string, cwd: () => string, run?: typeof execFile, askMs?: number, againMs?: number}} o
 * `env`: môi trường của tab, chọn thư mục cấu hình `user` · `claude`: file chạy Claude Code · `againMs`: hỏi hỏng thì bao lâu sau mới hỏi lại
 */
export function createPlugins({ env, claude, user, cwd, run = execFile, askMs = 10000, againMs = 60000 }) {
  let stamp = '', key = '', n = 0, again = Infinity;
  /** @type {Map<string, {dir: string, sum: string|null} & Awaited<ReturnType<typeof copyPlugin>>>} plugin → bản chép */ let have = new Map();
  /** @type {ReturnType<typeof pick>} */ let want = [];
  const told = new Set(); // plugin đã nói là có skill bị bỏ
  /** @type {string|null} */ let refused = null; // danh sách mà Claude Code đã không chịu chạy cùng
  /** @type {Promise<void>|null} */ let asking = null;
  const stampNow = () => ['settings.json', 'plugins/installed_plugins.json'].map((f) => { try { return hash(fs.readFileSync(path.join(user, f), 'utf8')); } catch { return '-'; } }).join();
  const intact = async (/** @type {{dir: string, sum: string|null}} */ c) => c.sum !== null && (await sum(c.dir)) === c.sum;
  const whole = async () => { for (const c of have.values()) if (!(await intact(c))) return false; return true; };
  /** @returns {Promise<any[]>} */
  const list = () => new Promise((ok, no) => {
    if (!fs.existsSync(path.join(user, 'plugins', 'installed_plugins.json'))) return ok([]); // chưa cài plugin nào: khỏi mở tiến trình
    run(claude, ['plugin', 'list', '--json'], { cwd: cwd(), env: /** @type {any} */ (env), timeout: askMs, killSignal: 'SIGKILL', maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, out) => {
      if (err) return no(err);
      try { const l = JSON.parse(String(out)); if (!Array.isArray(l)) throw new Error('không phải danh sách'); ok(l); } catch (e) { no(e); }
    });
  });
  async function ask() {
    stamp = stampNow();
    again = Infinity;
    try { want = pick(await list(), user); } catch (e) { // giữ danh sách lần trước. Chỉ ghi loại lỗi: lời báo của tiến trình con có thể mang nội dung cấu hình
      again = Date.now() + againMs;
      console.error(`Không hỏi được danh sách plugin: ${/** @type {any} */ (e)?.killed ? 'quá lâu' : /** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.name}`);
    }
    const base = path.join(ownPlugins(user), String(++n)); // chỗ mới mỗi lần: card đang chạy còn đọc bản cũ
    /** @type {typeof have} */ const next = new Map();
    for (const w of want) {
      const id = JSON.stringify(w), old = have.get(id), to = path.join(base, w.name);
      if (old && (await intact(old))) { next.set(id, old); continue; }
      if (old) console.error(`Bản chép của plugin ${w.name} không còn như lúc chép, chép lại`);
      try {
        const lost = await copyPlugin(w.from, to, w.name, () => loginFiles(path.dirname(user))), dir = realpath(to);
        next.set(id, { dir, sum: await sum(dir), ...lost });
      } catch (e) {
        fs.rmSync(to, { recursive: true, force: true });
        if (!/** @type {any} */ (e)?.big) again = Date.now() + againMs; // hỏng nhất thời thì lần sau chép lại; quá lớn thì chép lại cũng vậy
        console.error(`Không chép được plugin ${w.name}: ${/** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.message}`);
      }
    }
    const k = JSON.stringify(want);
    if (k !== key) refused = null;
    key = k;
    have = next;
  }
  return {
    async ready() {
      asking ??= (async () => { if (stampNow() !== stamp || Date.now() >= again || !(await whole())) await ask(); })().finally(() => { asking = null; });
      await asking;
      return refused === key ? [] : [...have.values()].map((c) => c.dir);
    },
    /** Skill, lệnh bị bỏ hay bị mất khóa (`copyPlugin`) mà chưa nói lần nào; mỗi bản của plugin chỉ nói một lần. */
    news() {
      const l = [...have].filter(([id, c]) => (c.cut.length || c.less.length) && !told.has(id));
      for (const [id] of l) told.add(id);
      return { cut: l.flatMap(([, c]) => c.cut), less: l.flatMap(([, c]) => c.less) };
    },
    /** Claude Code không khởi động được với các plugin này mà không có chúng thì chạy (công ty đặt `disableSideloadFlags`): thôi đưa vào, tới khi danh sách đổi. */
    refuse() { refused = key; },
  };
}
