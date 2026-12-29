// @ts-check
// Phần chữ (skill, lệnh) của plugin mà người dùng tự cài và tự bật trong Claude Code. Đưa plugin nguyên bản thì `allowed-tools` của nó tự duyệt được công cụ,
// kể cả ghi file ra ngoài thư mục làm việc, và không khóa nào của Claude Code phủ chỗ này (đã đo 30/12). Vì vậy card chỉ nhận một **bản chép đã lọc**.
// Plan: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inside, oddName, realpath } from './paths.js';
import { runDir } from './rundir.js';

// Khóa được giữ trong phần đầu của `SKILL.md` và file lệnh. Danh sách **cho phép**: khóa nào không có ở đây thì mất, kể cả khóa Claude Code thêm sau này.
// Cố ý không có `allowed-tools`, `hooks`, `context`, `agent`, `shell`.
const TEXTS = ['name', 'description', 'when_to_use', 'argument-hint', 'model', 'effort'], LISTS = ['arguments', 'disallowed-tools'], FLAGS = ['disable-model-invocation', 'user-invocable'];
const KEEP = [...TEXTS, ...LISTS, ...FLAGS];
const BR = '(?:\\r\\n|[\\r\\n\\u0085\\u2028\\u2029])'; // mọi thứ mà một bộ đọc YAML có thể coi là xuống dòng
const HEAD = new RegExp(`^\\ufeff?---[ \\t]*${BR}((?:[\\s\\S]*?${BR})??)---[ \\t]*(?:${BR}|$)`);

/** Một giá trị viết trên một dòng: bỏ nháy, bỏ ghi chú `#`. @param {string} s */
function plain(s) {
  const q = /^"(?:[^"\\]|\\.)*"/.exec(s)?.[0];
  if (q) try { return String(JSON.parse(q)); } catch { return q.slice(1, -1); }
  const a = /^'((?:[^']|'')*)'/.exec(s);
  return a ? a[1].replaceAll("''", "'") : s.replace(/(^|\s)#.*$/, '').trim();
}

/**
 * Viết lại phần đầu của một skill hay một lệnh: đọc ra các khóa trong `KEEP` rồi tự viết phần đầu mới, mỗi giá trị là một chuỗi JSON trên một dòng. Không dòng nào của bản gốc
 * được chép nguyên văn vào phần đầu, nên không cần biết hết các cách viết YAML: viết lạ thì cùng lắm mất khóa đó. Phần đầu mới luôn có và không bao giờ trống, để một
 * phần đầu thứ hai nằm trong thân không thành cấu hình. ponytail: danh sách `[a, b]` tách theo dấu phẩy, không hiểu dấu phẩy trong ngoặc.
 * @param {string} text
 */
export function cleanHead(text) {
  const m = HEAD.exec(text), body = m ? text.slice(m[0].length) : text;
  /** @type {Map<string, string[]>} */ const got = new Map();
  /** @type {string[]|null} */ let on = null;
  for (const l of (m?.[1] ?? '').split(new RegExp(BR))) {
    const k = /^([\w-]+)[ \t]*:(?:[ \t]+(.*))?$/.exec(l);
    if (k) { on = KEEP.includes(k[1]) && !got.has(k[1]) ? [k[2] ?? ''] : null; if (on) got.set(k[1], on); }
    else if (/^([ \t]|-[ \t]|$)/.test(l)) on?.push(l);
    else if (l[0] !== '#') on = null;
  }
  /** @type {string[]} */ const out = [];
  for (const [k, [first, ...more]] of got) {
    const rest = more.map((l) => l.trim()).filter(Boolean), block = /^[|>][-+\d]*[ \t]*(#.*)?$/.test(first.trim());
    const all = (block ? rest : [first.trim(), ...rest]).join(' ').trim();
    if (LISTS.includes(k)) {
      const items = !first.trim() && rest.length && rest.every((l) => l[0] === '-') ? rest.map((l) => l.slice(1)) : /^\[.*\]$/.test(all) ? all.slice(1, -1).split(',') : null;
      if (items) { out.push(`${k}: ${JSON.stringify(items.map((x) => plain(x.trim())).filter(Boolean))}`); continue; }
    }
    const v = block ? all : plain(all);
    if (FLAGS.includes(k) ? /^(true|false)$/i.test(v) : v) out.push(`${k}: ${FLAGS.includes(k) ? v.toLowerCase() : JSON.stringify(v)}`);
  }
  return `---\n${(out.length ? out : ['user-invocable: true']).join('\n')}\n---\n${body}`;
}

const MAX_ITEMS = 5000, MAX_BYTES = 50 * 1024 * 1024; // mỗi plugin; plugin lớn nhất đã đo có 1.030 mục
/**
 * Chép `skills/` và `commands/` của plugin ở `from` sang `to` (chưa có). Chỉ file thường và thư mục, và chỉ thứ thật sự nằm trong `from`: symlink ra ngoài, tới thư mục cha
 * của chính nó, hay thứ không phải file (ống, thiết bị) thì bỏ riêng mục đó. Không có gì khác của plugin sang được: hook, máy chủ MCP, `bin/`, agent, `settings.json`.
 * @param {string} from @param {string} to @param {string} name
 */
export function copyPlugin(from, to, name) {
  const root = realpath(from);
  let items = 0, bytes = 0;
  const walk = (/** @type {string} */ src, /** @type {string} */ dst, /** @type {string[]} */ up, /** @type {boolean} */ cmd) => {
    let at, s;
    try { at = realpath(src); s = fs.statSync(at); } catch { return; }
    if (!inside(at, root) || up.includes(at)) return;
    if (++items > MAX_ITEMS || (s.isFile() && (bytes += s.size) > MAX_BYTES)) throw new Error('plugin quá lớn');
    if (s.isDirectory()) {
      fs.mkdirSync(dst, { recursive: true, mode: 0o700 });
      for (const n of fs.readdirSync(at)) walk(path.join(at, n), path.join(dst, n), [...up, at], cmd);
    } else if (s.isFile()) { // không phân biệt hoa thường: trên macOS, Windows thì Claude Code mở được cả `skill.md`
      if ((cmd ? /\.md$/i : /^skill\.md$/i).test(path.basename(dst))) fs.writeFileSync(dst, cleanHead(fs.readFileSync(at, 'utf8')), { mode: 0o600 });
      else fs.copyFileSync(at, dst);
    }
  };
  fs.mkdirSync(path.join(to, '.claude-plugin'), { recursive: true, mode: 0o700 });
  for (const d of ['skills', 'commands']) walk(path.join(from, d), path.join(to, d), [root], d === 'commands');
  fs.writeFileSync(path.join(to, '.claude-plugin', 'plugin.json'), JSON.stringify({ name }), { mode: 0o600 });
}

const hash = (/** @type {string} */ s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
/** Chỗ chứa mọi bản chép plugin của tab có thư mục cấu hình `user`. @param {string} user */
export const ownPlugins = (user) => path.join(runDir(), 'plug-' + hash(user));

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
 * ponytail: plugin sửa tại chỗ mà không đổi phiên bản thì khởi động lại daemon mới thấy, như file phụ của skill riêng.
 * @param {{env: Record<string, string|undefined>, claude: string, user: string, cwd: () => string, run?: typeof execFile, askMs?: number, againMs?: number}} o
 * `env`: môi trường của tab, chọn thư mục cấu hình `user` · `claude`: file chạy Claude Code · `againMs`: hỏi hỏng thì bao lâu sau mới hỏi lại
 */
export function createPlugins({ env, claude, user, cwd, run = execFile, askMs = 10000, againMs = 60000 }) {
  let stamp = '', key = '', n = 0, again = Infinity;
  /** @type {string[]} */ let paths = [];
  /** @type {string|null} */ let refused = null; // danh sách mà Claude Code đã không chịu chạy cùng
  /** @type {Promise<void>|null} */ let asking = null;
  const stampNow = () => ['settings.json', 'plugins/installed_plugins.json'].map((f) => { try { return hash(fs.readFileSync(path.join(user, f), 'utf8')); } catch { return '-'; } }).join();
  const whole = () => paths.every((p) => fs.existsSync(path.join(p, '.claude-plugin', 'plugin.json'))); // hệ điều hành có thể đã dọn thư mục tạm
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
    try {
      const want = pick(await list(), user), k = JSON.stringify(want);
      if (k === key && whole()) return;
      const base = path.join(ownPlugins(user), String(++n)); // chỗ mới mỗi lần: card đang chạy còn đọc bản cũ
      /** @type {string[]} */ const next = [];
      for (const { name, from } of want) {
        const to = path.join(base, name);
        try { copyPlugin(from, to, name); next.push(realpath(to)); } catch (e) {
          fs.rmSync(to, { recursive: true, force: true });
          console.error(`Không chép được plugin ${name}: ${/** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.message}`);
        }
      }
      if (k !== key) refused = null;
      key = k;
      paths = next;
    } catch (e) { // giữ danh sách lần trước. Chỉ ghi loại lỗi: lời báo của tiến trình con có thể mang nội dung cấu hình
      again = Date.now() + againMs;
      console.error(`Không hỏi được danh sách plugin: ${/** @type {any} */ (e)?.killed ? 'quá lâu' : /** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.name}`);
    }
  }
  return {
    async ready() {
      if (!asking && (stampNow() !== stamp || Date.now() >= again || !whole())) asking = ask().finally(() => { asking = null; });
      await asking;
      return refused === key ? [] : paths.filter((p) => fs.existsSync(p));
    },
    /** Claude Code không khởi động được với các plugin này mà không có chúng thì chạy (công ty đặt `disableSideloadFlags`): thôi đưa vào, tới khi danh sách đổi. */
    refuse() { refused = key; },
  };
}
