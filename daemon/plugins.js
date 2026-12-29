// @ts-check
// Phần chữ (skill, lệnh) của plugin mà người dùng tự cài và tự bật trong Claude Code. Đưa plugin nguyên bản thì `allowed-tools` của nó tự duyệt được công cụ,
// kể cả ghi file ra ngoài thư mục làm việc, và không khóa nào của Claude Code phủ chỗ này (đã đo 30/12). Vì vậy card chỉ nhận một **bản chép đã lọc**.
// Plan: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { WIN, inside, oddName, realpath } from './paths.js';
import { runDir } from './rundir.js';

// Khóa được giữ trong phần đầu của `SKILL.md` và file lệnh. Danh sách **cho phép**: khóa nào không có ở đây thì mất, kể cả khóa Claude Code thêm sau này.
// Cố ý không có `allowed-tools`, `hooks`, `context`, `agent`, `shell`; `model`, `effort` cũng không: model và mức suy nghĩ là lựa chọn của người dùng trên card.
const TEXTS = ['name', 'description', 'when_to_use', 'argument-hint'], ARGS = 'arguments', OPEN = 'user-invocable';
// Hai khóa tác giả dùng để tự giới hạn. Có mà không đọc chắc được thì bỏ cả skill: nạp thiếu chúng là nạp ở dạng lỏng hơn ý tác giả
const NO_TOOLS = 'disallowed-tools', NO_MODEL = 'disable-model-invocation', LIMITS = /disallowed-tools|disable-model-invocation/;
const KEEP = [...TEXTS, ARGS, OPEN, NO_TOOLS, NO_MODEL];
const MAX_HEAD = 65536;
const BR = '(?:\\r\\n|[\\r\\n\\u0085\\u2028\\u2029])'; // mọi thứ mà một bộ đọc YAML có thể coi là xuống dòng
const HEAD = new RegExp(`^\\ufeff?---[ \\t]*${BR}((?:[\\s\\S]*?${BR})??)---[ \\t]*(?:${BR}|$)`);
const Q2 = '"[^"\\\\]*(?:\\\\.[^"\\\\]*)*"', Q1 = "'(?:[^']|'')*'";

/** Một giá trị viết trên một dòng: bỏ nháy, bỏ ghi chú `#`. @param {string} s */
function plain(s) {
  const q = new RegExp('^' + Q2).exec(s)?.[0];
  if (q) try { return String(JSON.parse(q)); } catch { return q.slice(1, -1); }
  const a = new RegExp('^' + Q1).exec(s)?.[0];
  return a ? a.slice(1, -1).replaceAll("''", "'") : s.replace(/(^|\s)#.*$/, '').trim();
}
/** Như `plain` nhưng `null` khi không chắc đọc đúng: neo, thẻ, bảng, nháy chưa đóng, `\` mà JSON không có. @param {string} s */
function sure(s) {
  if (/^["']/.test(s)) {
    if (!new RegExp(`^(?:${Q2}|${Q1})\\s*(?:#.*)?$`).test(s)) return null;
    if (s[0] === '"') try { JSON.parse(/** @type {any} */ (new RegExp('^' + Q2).exec(s))[0]); } catch { return null; }
    return plain(s);
  }
  return /^[&*!|>%@`{}[\],?]/.test(s) || /:(\s|$)/.test(s.replace(/(^|\s)#.*$/, '')) ? null : plain(s);
}
/** Danh sách `[a, "b"]` viết trên một dòng → các mục, `null` khi không chắc. @param {string} s */
function flow(s) {
  /** @type {string[]} */ const out = [];
  const part = new RegExp(`\\s*(${Q2}|${Q1}|[^,[\\]{}"'#]*)\\s*([,\\]])`, 'y');
  for (part.lastIndex = 1; ;) {
    const m = part.exec(s), v = m && sure(m[1].trim());
    if (!m || v === null) return null;
    if (v) out.push(/** @type {string} */ (v));
    if (m[2] === ']') return /^\s*(#.*)?$/.test(s.slice(part.lastIndex)) ? out : null;
  }
}

/**
 * Viết lại phần đầu của một skill hay một lệnh: đọc ra các khóa trong `KEEP` rồi tự viết phần đầu mới, mỗi giá trị là một chuỗi JSON trên một dòng. Không dòng nào của bản gốc
 * được chép nguyên văn vào phần đầu, nên không cần biết hết các cách viết YAML: viết lạ thì cùng lắm mất khóa đó. Phần đầu mới luôn có và không bao giờ trống, để một
 * phần đầu thứ hai nằm trong thân không thành cấu hình.
 * `null`: phải bỏ cả skill hay lệnh này, vì nó tự giới hạn (`LIMITS`) mà ta không đọc chắc được giới hạn đó. @param {string} text @returns {string|null}
 */
export function cleanHead(text) {
  const m = HEAD.exec(text), body = m ? text.slice(m[0].length) : text, head = m?.[1] ?? '';
  if (head.length > MAX_HEAD || (!m && /^\s*---/.test(text) && LIMITS.test(text.slice(0, MAX_HEAD)))) return null;
  /** @type {Map<string, string[]>} */ const got = new Map();
  /** @type {string[]|null} dòng đang thuộc khóa nào; mảng bỏ đi khi là khóa không giữ */ let on = null;
  let odd = false; // có dòng ở cấp đầu không phải `khóa: giá trị`: bảng `{…}`, `? khóa`, trộn `<<`, cả phần đầu thụt vào…
  for (const l of head.split(new RegExp(BR))) {
    const k = /^(?:"([\w-]+)"|'([\w-]+)'|([\w-]+))[ \t]*:(?:[ \t]+(.*))?$/.exec(l), name = k?.[1] ?? k?.[2] ?? k?.[3];
    if (name) {
      if (got.has(name) && LIMITS.test(name)) return null; // ghi hai lần: không biết lần nào thắng
      on = [k?.[4] ?? ''];
      if (KEEP.includes(name) && !got.has(name)) got.set(name, on);
    } else if (!l.trim() || l[0] === '#') { on?.push(''); }
    else if (on && /^([ \t]|-[ \t])/.test(l)) on.push(l);
    else { odd = true; on = null; }
  }
  if (odd && (LIMITS.test(head) || head.includes('\\'))) return null; // `\x64isallowed-tools` cũng là tên khóa
  /** @type {string[]} */ const out = [];
  for (const [k, [raw, ...more]] of got) {
    const first = raw.trim(), rest = more.map((l) => l.trim()).filter(Boolean), block = /^[|>][-+\d]*[ \t]*(#.*)?$/.test(first);
    if (TEXTS.includes(k)) {
      const all = (block ? rest : [first, ...rest]).join(' ').trim(), v = block ? all : plain(all);
      if (v) out.push(`${k}: ${JSON.stringify(v)}`);
      continue;
    }
    const lines = rest.filter((l) => l[0] !== '#'), none = !first || first[0] === '#', parts = none ? lines : [first, ...lines], all = parts.join(' ');
    /** @type {string|(string|null)[]|null} */ const v = none && lines[0]?.[0] === '-' ? lines.map((l) => (/^-\s/.test(l) ? sure(l.slice(1).trim()) : null)) : all[0] === '[' ? flow(all) : parts.slice(0, -1).some((l) => /(^|\s)#/.test(l)) ? null : sure(all);
    if (k === ARGS || k === NO_TOOLS) {
      if (v === null || (Array.isArray(v) && v.includes(null))) { if (k === NO_TOOLS) return null; } else if (v.length) out.push(`${k}: ${JSON.stringify(v)}`);
    } else {
      const yes = typeof v === 'string' && /^(true|yes|on)$/i.test(v), no = typeof v === 'string' && /^(false|no|off)$/i.test(v);
      if (yes || no) out.push(`${k}: ${yes}`); else if (k === NO_MODEL && v !== '') return null;
    }
  }
  return `---\n${(out.length ? out : ['user-invocable: true']).join('\n')}\n---\n${body}`;
}

const MAX_ITEMS = 5000, MAX_BYTES = 50 * 1024 * 1024; // mỗi plugin; plugin lớn nhất đã đo có 1.030 mục
/**
 * Chép `skills/` và `commands/` của plugin ở `from` sang `to` (chưa có). Chỉ file thường và thư mục, và chỉ thứ thật sự nằm trong `from`: symlink ra ngoài, tới thư mục cha
 * của chính nó, hay thứ không phải file (ống, thiết bị) thì bỏ riêng mục đó. Không có gì khác của plugin sang được: hook, máy chủ MCP, `bin/`, agent, `settings.json`.
 * Chép không đồng bộ: ở đúng trần thì đồng bộ làm daemon đứng 0,7 giây (đo 30/12, macOS). ponytail: liên kết cứng tới một file ở ngoài thì không phân biệt được.
 * @param {string} from @param {string} to @param {string} name
 */
export async function copyPlugin(from, to, name) {
  const root = realpath(from);
  let items = 0, bytes = 0;
  const write = async (/** @type {string} */ dst, /** @type {string} */ text) => {
    const s = cleanHead(text);
    if (s === null) { console.error(`Bỏ một skill hoặc lệnh của plugin ${name} (${path.relative(to, dst)}): không đọc chắc được phần nó tự giới hạn`); await fsp.rm(dst, { force: true }); }
    else await fsp.writeFile(dst, s, { mode: 0o600 });
  };
  const walk = async (/** @type {string} */ src, /** @type {string} */ dst, /** @type {string[]} */ up, /** @type {boolean} */ cmd) => {
    let at, s;
    try { at = realpath(src); s = await fsp.stat(at); } catch { return; }
    if (!inside(at, root) || up.includes(at)) return;
    if (++items > MAX_ITEMS || (s.isFile() && (bytes += s.size) > MAX_BYTES)) throw Object.assign(new Error('plugin quá lớn'), { big: true });
    if (s.isDirectory()) {
      await fsp.mkdir(dst, { recursive: true, mode: 0o700 });
      // Windows tự bỏ dấu chấm, khoảng trắng ở cuối tên: `x.md.` chép sang thành `x.md`
      for (const n of await fsp.readdir(at)) if (!WIN || !oddName(path.join(at, n))) await walk(path.join(at, n), path.join(dst, n), [...up, at], cmd);
      // Tên nào là `SKILL.md` thì để hệ file trả lời, không đoán theo chữ: APFS coi `K` (dấu Kelvin) và `ſ` là `k` và `s`
      const md = path.join(dst, 'SKILL.md'), had = await fsp.stat(md).catch(() => null);
      if (had?.isFile()) { await fsp.chmod(md, 0o600); await write(md, await fsp.readFile(md, 'utf8')); }
      await fsp.rm(path.join(dst, '.claude-plugin'), { recursive: true, force: true }); // thư mục skill có mục này thì Claude Code nạp được nó như một plugin riêng
    } else if (s.isFile()) {
      const n = path.basename(dst), raw = cmd || /^skill\.md$/iu.test(n) ? await fsp.readFile(at) : null;
      // trong `commands/`: mọi thứ mở đầu bằng `---`, dù đuôi là gì
      if (raw && (!cmd || /\.md$/iu.test(n) || /^\s*---/.test(raw.toString('utf8', 0, 4096)))) await write(dst, raw.toString('utf8'));
      else await fsp.copyFile(at, dst);
    }
  };
  for (const d of ['skills', 'commands']) await walk(path.join(from, d), path.join(to, d), [root], d === 'commands');
  await fsp.mkdir(path.join(to, '.claude-plugin'), { recursive: true, mode: 0o700 });
  await fsp.writeFile(path.join(to, '.claude-plugin', 'plugin.json'), JSON.stringify({ name }), { mode: 0o600 });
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
 * ponytail: plugin sửa tại chỗ mà không đổi phiên bản thì khởi động lại daemon mới thấy, như file phụ của skill riêng.
 * @param {{env: Record<string, string|undefined>, claude: string, user: string, cwd: () => string, run?: typeof execFile, askMs?: number, againMs?: number}} o
 * `env`: môi trường của tab, chọn thư mục cấu hình `user` · `claude`: file chạy Claude Code · `againMs`: hỏi hỏng thì bao lâu sau mới hỏi lại
 */
export function createPlugins({ env, claude, user, cwd, run = execFile, askMs = 10000, againMs = 60000 }) {
  let stamp = '', key = '', n = 0, again = Infinity;
  /** @type {Map<string, string>} plugin → bản chép */ let have = new Map();
  /** @type {string|null} */ let refused = null; // danh sách mà Claude Code đã không chịu chạy cùng
  /** @type {Promise<void>|null} */ let asking = null;
  const stampNow = () => ['settings.json', 'plugins/installed_plugins.json'].map((f) => { try { return hash(fs.readFileSync(path.join(user, f), 'utf8')); } catch { return '-'; } }).join();
  const there = (/** @type {string} */ p) => fs.existsSync(path.join(p, '.claude-plugin', 'plugin.json')); // hệ điều hành có thể đã dọn thư mục tạm
  const whole = () => [...have.values()].every(there);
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
    const lost = again < Infinity; // lần trước có gì đó hỏng
    again = Infinity;
    try {
      const want = pick(await list(), user), k = JSON.stringify(want);
      if (k === key && !lost && whole()) return;
      const base = path.join(ownPlugins(user), String(++n)); // chỗ mới mỗi lần: card đang chạy còn đọc bản cũ
      /** @type {Map<string, string>} */ const next = new Map();
      for (const w of want) {
        const id = JSON.stringify(w), old = have.get(id), to = path.join(base, w.name);
        if (old && there(old)) { next.set(id, old); continue; }
        try { await copyPlugin(w.from, to, w.name); next.set(id, realpath(to)); } catch (e) {
          fs.rmSync(to, { recursive: true, force: true });
          if (!/** @type {any} */ (e)?.big) again = Date.now() + againMs; // hỏng nhất thời thì lần sau chép lại; quá lớn thì chép lại cũng vậy
          console.error(`Không chép được plugin ${w.name}: ${/** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.message}`);
        }
      }
      if (k !== key) refused = null;
      key = k;
      have = next;
    } catch (e) { // giữ danh sách lần trước. Chỉ ghi loại lỗi: lời báo của tiến trình con có thể mang nội dung cấu hình
      again = Date.now() + againMs;
      console.error(`Không hỏi được danh sách plugin: ${/** @type {any} */ (e)?.killed ? 'quá lâu' : /** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.name}`);
    }
  }
  return {
    async ready() {
      if (!asking && (stampNow() !== stamp || Date.now() >= again || !whole())) asking = ask().finally(() => { asking = null; });
      await asking;
      return refused === key ? [] : [...have.values()].filter(there);
    },
    /** Claude Code không khởi động được với các plugin này mà không có chúng thì chạy (công ty đặt `disableSideloadFlags`): thôi đưa vào, tới khi danh sách đổi. */
    refuse() { refused = key; },
  };
}
