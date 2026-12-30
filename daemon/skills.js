// @ts-check
// Skill mà card nạp: của dự án, riêng của người dùng, và (qua daemon/plugins.js) của plugin. Cả ba đi qua **một phép lọc** phần đầu (`cleanHead`) và **một cách đọc file**
// (`reader`). Lý do: `allowed-tools` trong skill tự duyệt được công cụ, kể cả ghi ra ngoài thư mục làm việc, trên máy mà công ty quản lý cấu hình Claude Code: ở đó
// `managedSettings` của daemon bị bỏ (đo 30/12). Plan: docs/plans/2026-12-30-loc-skill.md.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { oneLine } from './blobs.js';
import { openFile } from './made.js';
import { WIN, idOf, inside, loginFiles, oddName, real, realpath, remote, secret, standing, store, target, under } from './paths.js';
import { runDir } from './rundir.js';

// Khóa được giữ trong phần đầu của `SKILL.md` và file lệnh. Danh sách **cho phép**: khóa nào không có ở đây thì mất, kể cả khóa Claude Code thêm sau này.
// Cố ý không có `allowed-tools`, `hooks`, `shell`: tự cho phép công cụ, chạy mã, đổi cách chạy lệnh.
const NAMES = ['name', 'description', 'when_to_use', 'argument-hint'], ARGS = 'arguments', OPEN = 'user-invocable';
// Hai khóa tác giả dùng để tự giới hạn. Có mà không đọc chắc được thì bỏ cả skill: nạp thiếu chúng là nạp ở dạng lỏng hơn ý tác giả
const NO_TOOLS = 'disallowed-tools', NO_MODEL = 'disable-model-invocation', LIMITS = /disallowed-tools|disable-model-invocation/;
const KEEP = [...NAMES, ARGS, OPEN, NO_TOOLS, NO_MODEL];
/** Khóa giữ thêm cho skill của dự án và skill riêng, vì đang có tác dụng ở đó: không khóa nào tự cho phép được gì (đo 30/12). Plugin thì không có chúng. */
export const OWN = ['context', 'agent', 'background', 'paths', 'model', 'effort'];
const TEXTS = [...NAMES, 'context', 'agent', 'model', 'effort'], PATHS = 'paths', FLAGS = [OPEN, NO_MODEL, 'background'];
const NOTES = ['license', 'metadata', 'compatibility', 'version', 'author']; // chỉ là ghi chú: mất thì skill chạy vẫn y như cũ, không đáng báo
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
/** Giá trị viết ra phần đầu mới. Claude Code coi `---` ở bất cứ đâu, kể cả trong nháy, là hết phần đầu: mọi khóa đứng sau sẽ mất, có khi là khóa tác giả tự giới hạn. Nửa ký tự (surrogate lẻ) cũng làm nó bỏ cả phần đầu.
 * @param {string|(string|null)[]} v */
const quote = (v) => JSON.stringify(v, (_, x) => typeof x === 'string' ? x.toWellFormed() : x).replace(/-(?=--)/g, '\\u002d');
/** Danh sách `[a, "b"]` viết trên một dòng → các mục, `null` khi không chắc. Mỗi khoảng trắng chỉ một chỗ trong regex nhận được: hai chỗ cùng nhận thì một dòng toàn khoảng
 * trắng trong skill của repo lạ làm daemon đứng hàng giờ. @param {string} s */
function flow(s) {
  /** @type {string[]} */ const out = [];
  const part = new RegExp(`(\\s*(?:${Q2}|${Q1})\\s*|[^,[\\]{}"'#]*)([,\\]])`, 'y');
  for (part.lastIndex = 1; ;) {
    const m = part.exec(s), v = m && sure(m[1].trim());
    if (!m || v === null) return null;
    if (v) out.push(/** @type {string} */ (v));
    if (m[2] === ']') return /^\s*(#.*)?$/.test(s.slice(part.lastIndex)) ? out : null;
  }
}

/** Khối `>` hoặc `|` → chữ, đúng như YAML đọc; `null` khi thụt lề không đều hay có dòng trống ở giữa. @param {string} mark @param {string[]} more */
function block(mark, more) {
  const lines = more.slice(0, more.findLastIndex((l) => l.trim()) + 1), pad = /^[ \t]*/.exec(lines[0] ?? '')?.[0] ?? '';
  if (!/^[|>][-+]?\s*(#.*)?$/.test(mark) || lines.some((l) => !l.startsWith(pad) || !/^\S/.test(l.slice(pad.length)))) return null;
  return lines.map((l) => l.trim()).join(mark[0] === '>' ? ' ' : '\n');
}

/**
 * Viết lại phần đầu của một skill hay một lệnh: đọc ra các khóa trong `KEEP` rồi tự viết phần đầu mới, mỗi giá trị là một chuỗi JSON trên một dòng. Không dòng nào của bản gốc
 * được chép nguyên văn vào phần đầu, nên không cần biết hết các cách viết YAML: viết lạ thì cùng lắm mất khóa đó. Phần đầu mới luôn có và không bao giờ trống, để một
 * phần đầu thứ hai nằm trong thân không thành cấu hình.
 * `null`: phải bỏ cả skill hay lệnh này, vì nó tự giới hạn (`LIMITS`) mà ta không đọc chắc được giới hạn đó.
 * @param {string} text @param {string[]} [more] khóa giữ thêm ngoài `KEEP` @param {(key: string) => void} [miss] nghe tên từng khóa bị mất; `*` là có phần không đọc ra được tên khóa
 * @returns {string|null}
 */
export function cleanHead(text, more = [], miss = () => {}) {
  const m = HEAD.exec(text), body = m ? text.slice(m[0].length) : text, head = m?.[1] ?? '';
  if (head.length > MAX_HEAD || (!m && /^\s*---/.test(text) && LIMITS.test(text.slice(0, MAX_HEAD)))) return null;
  if (!m && /^\s*---/.test(text)) miss('*');
  /** @type {Map<string, string[]>} */ const got = new Map();
  /** @type {string[]|null} dòng đang thuộc khóa nào; mảng bỏ đi khi là khóa không giữ */ let on = null;
  let odd = false; // có dòng ở cấp đầu không phải `khóa: giá trị`: bảng `{…}`, `? khóa`, trộn `<<`, cả phần đầu thụt vào…
  for (const l of head.split(new RegExp(BR))) {
    const k = /^(?:"([\w-]+)"|'([\w-]+)'|([\w-]+))[ \t]*:(?:[ \t]+(.*))?$/.exec(l), name = k?.[1] ?? k?.[2] ?? k?.[3];
    if (name) {
      if (got.has(name) && LIMITS.test(name)) return null; // ghi hai lần: không biết lần nào thắng
      on = [k?.[4] ?? ''];
      if (!KEEP.includes(name) && !more.includes(name)) { if (!NOTES.includes(name)) miss(name); } else if (!got.has(name)) got.set(name, on);
    } else if (!l.trim() || l[0] === '#') { on?.push(''); }
    else if (on && (/^([ \t]|-[ \t])/.test(l) || (l[0] === ']' && on[0].trim()[0] === '['))) on.push(l);
    else { odd = true; on = null; }
  }
  if (odd && (LIMITS.test(head) || head.includes('\\'))) return null; // `\x64isallowed-tools` cũng là tên khóa
  if (odd) miss('*');
  /** @type {string[]} */ const out = [];
  for (const [k, [raw, ...tail]] of got) {
    const first = raw.trim(), rest = tail.map((l) => l.trim()).filter(Boolean), isBlock = /^[|>][-+\d]*[ \t]*(#.*)?$/.test(first);
    if (TEXTS.includes(k)) {
      const all = (isBlock ? rest : [first, ...rest]).join(' ').trim(), v = isBlock ? all : plain(all);
      if (v) out.push(`${k}: ${quote(v)}`);
      continue;
    }
    const lines = rest.filter((l) => l[0] !== '#'), none = !first || first[0] === '#', read = k === PATHS ? plain : sure, // `paths: *.py` không phải YAML đúng nhưng Claude Code vẫn đọc ra
      parts = none ? lines : [first, ...lines], all = parts.join(' ');
    /** @type {string|(string|null)[]|null} */ const v = isBlock ? block(first, tail) : none && lines[0]?.[0] === '-' ? lines.map((l) => (/^-\s/.test(l) ? read(l.slice(1).trim()) : null)) : all[0] === '[' ? flow(all) : parts.slice(0, -1).some((l) => /(^|\s)#/.test(l)) ? null : read(all);
    if (!FLAGS.includes(k)) {
      if (v === null || (Array.isArray(v) && v.includes(null))) { if (k === NO_TOOLS) return null; miss(k); } else if (v.length) out.push(`${k}: ${quote(v)}`);
    } else {
      const yes = typeof v === 'string' && /^(true|yes|on)$/i.test(v), no = typeof v === 'string' && /^(false|no|off)$/i.test(v);
      if (yes || no) out.push(`${k}: ${yes}`); else if (v !== '') { if (k === NO_MODEL) return null; miss(k); }
    }
  }
  return `---\n${(out.length ? out : ['user-invocable: true']).join('\n')}\n---\n${body}`;
}

const native = fs.realpathSync.native; // đúng chữ hoa chữ thường trên đĩa, như `process.cwd()`
const hashOf = (/** @type {string} */ s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const SKILL_MD = /^skill\.md$/iu, PLUGIN_DIR = /^\.claude-plugin$/iu; // cờ `u`: APFS coi `K` (dấu Kelvin) và `ſ` là `k` và `s`
const MAX_ITEMS = 10_000, MAX_SKILL = 200 * 1024 * 1024; // mỗi skill. Chép là việc đồng bộ, và symlink rẽ nhánh thì nhân đôi qua mỗi tầng
const MAX_MD = 4 * 1024 * 1024; // SKILL.md của dự án được đọc lại ở mỗi lượt
class TooBig extends Error { big = true; }
const lead = (/** @type {string} */ root) => root.endsWith(path.sep) ? root : root + path.sep; // root là `/` thì đã có sẵn dấu `/`
/** @param {string} p */
const look = (p) => fs.lstatSync(p, { throwIfNoEntry: false });

/**
 * Cách daemon đọc file của một skill. Nội dung đọc được sẽ nằm ở chỗ Claude đọc mà không hỏi, còn skill có thể nằm trong dự án mà lệnh của card đang ghi: lệnh đó tráo được
 * một thư mục thành symlink tới chỗ cất token bất cứ lúc nào, kể cả qua lại giữa hai lần hỏi đĩa. Nên không tin tên: vào hẳn thư mục (`chdir`), hỏi hệ điều hành đang đứng ở
 * đâu, rồi mở file bằng tên trần từ đó; đã đứng trong thư mục thì tráo đường dẫn không đổi được gì. Gọi trong `stay`, và không `await` ở giữa, để không ai khác thấy thư mục
 * hiện tại đổi. Windows thì chỉ hỏi lại sau khi mở, tức còn khe: ở đó không có sandbox, lệnh của card tự đọc được chỗ cất token rồi.
 * @param {() => Set<string>} login chỗ cất đăng nhập theo `idOf`; hỏi lại được: Claude Code ghi file đăng nhập bằng cách thay file mới
 */
function reader(login) {
  let asked = Date.now();
  const secrets = login();
  /** So chữ, không so mã file: `stat(dir)` cũng đi theo symlink vừa bị tráo vào. macOS: `/System/Volumes/Data/Users` và `/Users` là một chỗ, `cwd` luôn trả tên ngắn. @param {string} dir đường dẫn thật (`native`) */
  const enter = (dir) => { if (WIN) return; process.chdir(dir); if (![dir, dir.replace(/^\/System\/Volumes\/Data(?=\/)/, '')].includes(process.cwd())) throw Object.assign(new Error('Thư mục vừa bị đổi: ' + dir), { code: 'ESTALE' }); };
  const list = (/** @type {string} */ dir) => { enter(dir); return fs.readdirSync(WIN ? dir : '.', { withFileTypes: true }); };
  /** Mở file thường ở đường dẫn thật `abs`; null: không nhận. Người gọi đóng `fd`. @param {string} abs */
  const open = (abs) => {
    try { enter(path.dirname(abs)); } catch { return null; }
    const f = openFile(WIN ? abs : path.basename(abs));
    if (!f) return null;
    try {
      const id = idOf(fs.fstatSync(f.fd, { bigint: true }));
      // Token vừa được thay file mới, hay file vừa thêm hoặc gỡ một liên kết cứng, thì `ctime` mới hơn lần hỏi trước (trừ 2 giây: có hệ file ghi giờ chỉ tới giây). Chỉ xét `nlink` thì sót:
      // liên kết gỡ ngay sau `open` thì nó đã về 1. Vẫn xét, phòng khi đồng hồ của ổ mạng lệch, nhưng không hỏi lại cho từng file: skill cài bằng pnpm thì file nào cũng nhiều liên kết
      if (f.st.ctimeMs > asked - 2000 || f.st.nlink > 1 && Date.now() - asked > 100) { asked = Date.now(); for (const x of login()) secrets.add(x); }
      if (!secrets.has(id) && (!WIN || native(abs) === abs && idOf(fs.statSync(abs, { bigint: true })) === id)) return f;
    } catch {}
    fs.closeSync(f.fd);
    return null;
  };
  return { list, open };
}
/** Chạy `f` rồi trả thư mục hiện tại của daemon về chỗ cũ. @template T @param {() => T} f @returns {T} */
function stay(f) { const back = standing(); try { return f(); } finally { back(); } }

/**
 * Chép thư mục `root` sang `to`, symlink thành nội dung: hàm chép chung của skill riêng và plugin. Bản chép được đọc mà không hỏi, còn luật cấm đọc chỗ cất token xét theo
 * đường dẫn nên không theo tới đó: thứ gì trỏ ra ngoài `root` thì bỏ, là liên kết cứng tới chỗ cất token thì bỏ, và chỉ nhận file thường với thư mục.
 * `SKILL.md` ở mọi tầng đi qua `head`; `.claude-plugin` thì bỏ, vì có nó là Claude Code nạp được thư mục như một plugin.
 * Là generator: mỗi lần nhường là chỗ người gọi dừng được mà không giữ tên hay file nào đang mở. `root` phải là đường dẫn thật và **không** được giải lại ở đây (`reader`).
 * @param {string} root @param {string} to
 * @param {{subs?: string[], login?: () => Set<string>, head: (text: string, rel: string) => string|null, items?: number, bytes?: number}} o
 * `subs`: chỉ chép các thư mục con này; trong `commands` thì mọi file `.md`, và file nào mở đầu bằng `---`, cũng qua `head` · `rel`: đường dẫn trong `to` · `head` trả null: bỏ file đó
 * @returns {Generator<undefined, number, undefined>} số mục bị bỏ: trỏ ra ngoài, không đọc được, không phải file thường
 */
export function* copyTree(root, to, { subs = [''], login = () => new Set(), head, items = MAX_ITEMS, bytes = MAX_SKILL }) {
  let left = 0;
  const buf = Buffer.allocUnsafe(256 * 1024), { list, open } = reader(login), out = to;
  /** Ghi `s` đã lọc vào `into`; `was`: nội dung đang nằm ở đó. @param {string} s @param {string} into @param {string|null} [was] */
  const text = (s, into, was = null) => {
    const t = head(s, path.relative(out, into));
    if (was !== null && t === was) return;
    fs.rmSync(into, { force: true });
    if (t !== null) fs.writeFileSync(into, t, { mode: 0o600, flag: 'wx' });
  };
  /** @param {string} dir @param {string} to @param {string[]} up các thư mục đang chép dở: symlink trỏ ngược lên chúng là một vòng @param {boolean} cmd @returns {Generator<undefined, void, undefined>} */
  const walk = function* (dir, to, up, cmd) {
    let all;
    try { all = list(dir); } catch (e) { if (dir === root) throw e; left++; return; }
    try { fs.mkdirSync(to, { recursive: true, mode: 0o700 }); } catch (e) { if (dir === root) throw e; left++; return; } // tên quá dài ở đĩa đích, trùng một file chỉ khác hoa thường…
    for (const { name: n } of all) {
      yield;
      if (--items < 0) throw new TooBig('quá nhiều mục');
      if (PLUGIN_DIR.test(n)) continue;
      const at = path.join(dir, n), into = path.join(to, n);
      if (WIN && oddName(at)) { left++; continue; } // Windows tự bỏ dấu chấm, khoảng trắng ở cuối tên: `x.md.` chép sang thành `x.md`
      let abs, st;
      try { abs = native(at); st = abs.startsWith(lead(root)) || up.includes(abs) ? fs.statSync(abs) : null; } catch {} // symlink gãy
      if (st?.isDirectory()) { if (abs && !up.includes(abs)) yield* walk(abs, into, [...up, abs], cmd); continue; }
      const f = st && abs && !look(into) ? open(abs) : null; // đã có: đĩa nguồn phân biệt hoa thường, đĩa đích thì không
      if (!f) { left++; continue; }
      try {
        if (f.st.size > bytes) throw new TooBig('quá nặng');
        const start = cmd ? buf.toString('utf8', 0, fs.readSync(f.fd, buf, 0, 4096, 0)) : '';
        if (SKILL_MD.test(n) || (cmd && (/\.md$/iu.test(n) || /^\s*---/.test(start)))) {
          const s = Buffer.alloc(f.st.size);
          bytes -= f.st.size;
          text(s.toString('utf8', 0, fs.readSync(f.fd, s, 0, s.length, 0)), into);
          continue;
        }
        const w = fs.openSync(into, 'wx', f.st.mode & 0o777);
        try {
          for (let k, i = 0; (k = fs.readSync(f.fd, buf, 0, buf.length, i)); i += k) { if ((bytes -= k) < 0) throw new TooBig('quá nặng'); fs.writeSync(w, buf, 0, k); }
        } finally { fs.closeSync(w); }
      } finally { fs.closeSync(f.fd); }
    }
    // Tên nào là `SKILL.md`, `.claude-plugin` thì để hệ file đích trả lời lần cuối, không chỉ đoán theo chữ. Lọc lại một file đã lọc thì không đổi gì
    const md = path.join(to, 'SKILL.md');
    if (look(md)?.isFile()) { const s = fs.readFileSync(md, 'utf8'); text(s, md, s); }
    fs.rmSync(path.join(to, '.claude-plugin'), { recursive: true, force: true });
  };
  for (const d of subs) {
    let at = root;
    if (d) try { at = native(path.join(root, d)); if (!at.startsWith(lead(root)) || !fs.statSync(at).isDirectory()) continue; } catch { continue; } // không có, hoặc trỏ ra ngoài
    yield* walk(at, path.join(to, d), at === root ? [root] : [root, at], d === 'commands');
  }
  return left;
}
/** Chạy `copyTree` một mạch, daemon đứng chờ. @param {ReturnType<typeof copyTree>} g */
const atOnce = (g) => stay(() => { for (;;) { const r = g.next(); if (r.done) return r.value; } });
/** Chạy `copyTree` từng quãng ngắn, nhường cho việc khác của daemon ở giữa. @param {ReturnType<typeof copyTree>} g @param {number} [ms] */
export async function inSteps(g, ms = 10) {
  for (;;) {
    const end = performance.now() + ms, r = stay(() => { for (;;) { const r = g.next(); if (r.done || performance.now() > end) return r; } });
    if (r.done) return r.value;
    await new Promise((f) => setImmediate(f));
  }
}

/**
 * Điều đã xảy ra với một skill, để báo cho người dùng. `id`: đổi khi nội dung hay lý do đổi · `cut`: bỏ cả skill, vì không đọc chắc được phần nó tự giới hạn, hay (skill dự án) vì trỏ ra ngoài, quá lớn, không đọc được · `keys`: khóa bị mất
 * @typedef {{id: string, name: string, cut: boolean, keys: string[]}} Note
 */
const MAX_NAME = 60, MAX_KEYS = 10;
/** Tên do repo hay plugin đặt, để hiện trong câu của DeskPocket: một dòng, không dài. @param {string} s */
export const short = (s) => { const l = [...oneLine(s.slice(0, 1000))]; return l.length > MAX_NAME ? l.slice(0, MAX_NAME).join('') + '…' : l.join(''); };
/** Lọc phần đầu của một `SKILL.md` của dự án hay của người dùng. @param {string} raw @param {string} name @param {string} src @returns {{text: string|null, note: Note}} */
function filter(raw, name, src) {
  /** @type {Set<string>} */ const keys = new Set();
  const text = cleanHead(raw, OWN, (k) => { if (keys.size < MAX_KEYS) keys.add(short(k)); });
  return { text, note: { id: hashOf(src + '\0' + raw), name: short(name), cut: text === null, keys: [...keys] } };
}
/** Chép một skill ở `root` (đường dẫn thật) sang `to`. `note.cut`: SKILL.md đã bị bỏ, đừng dùng bản chép. @param {string} root @param {string} to @param {() => Set<string>} [login] @param {string} [name] */
export function copySkill(root, to, login, name = path.basename(root)) {
  /** @type {Note|null} */ let note = null;
  const left = atOnce(copyTree(root, to, { login, head: (s, rel) => { const r = filter(s, name, root); if (!rel.includes(path.sep)) note ??= r.note; return r.text; } }));
  return { left, note: /** @type {Note|null} */ (note) };
}

/** Skill trong thư mục `src`: tên → thư mục thật. Có `root` (skill của dự án) thì thư mục hay SKILL.md nằm ngoài `root` (qua symlink), hay SKILL.md trỏ tới chỗ
 * cất đăng nhập (`root` có thể là thư mục nhà), bị bỏ riêng skill đó; không có (skill riêng của người dùng) thì SKILL.md phải nằm trong chính thư mục của skill.
 * @param {string} src @param {string|null} [root] @param {(n: string, why: string) => void} [drop] nghe skill bị bỏ @param {() => Set<string>} [login] SKILL.md của dự án là liên kết cứng tới một file trong đó thì cũng bỏ */
function skillsOf(src, root = null, drop = () => {}, login = () => new Set()) {
  /** @type {Map<string, string>} */ const out = new Map();
  /** @type {string[]} */ let names = [];
  try { names = fs.readdirSync(src); } catch {} // chưa có, hoặc không phải thư mục
  for (const n of names) {
    const dir = path.join(src, n), md = path.join(dir, 'SKILL.md');
    try {
      const st = fs.statSync(md, { bigint: true });
      if (!st.isFile()) continue;
      if (root && (!inside(dir, root) || store(realpath(md)) || st.nlink > 1n && login().has(idOf(st)))) drop(n, 'nằm ngoài dự án');
      else if (!inside(md, root ?? dir)) drop(n, 'SKILL.md là symlink trỏ ra ngoài thư mục của skill');
      else if (secret(path.relative(native(root ?? dir), native(md)))) drop(n, 'SKILL.md trỏ tới một file có tên riêng tư'); // ở bản dựng nó mang tên khác, đọc thì không còn hỏi
      else out.set(n, native(dir));
    } catch {}
  }
  return out;
}

/** Chỗ chép skill riêng của người dùng có thư mục cấu hình `user`. @param {string} user */
export const ownSkills = (user) => path.join(runDir(), 'skills-' + hashOf(user));
/** @type {Map<string, {at: number, big: string|null, md: string|null, note: Note|null}>} */ const copied = new Map(); // chỗ chép → giờ của SKILL.md lúc đó; `big`: quá lớn nên không chép; `md`: mã băm SKILL.md đã lọc
/** @type {Map<string, string>} */ const told = new Map(); // chỗ dựng → lý do đã ghi ra terminal
/** @type {Map<string, string>} */ const origin = new Map(); // chỗ dựng → thư mục thật của skill
/** Ghi ra terminal một lần rằng skill dựng ở `to` bị bỏ. @param {string} to @param {string} what @param {string} why */
const say = (to, what, why) => { if (told.get(to) !== why) { told.set(to, why); console.error(`Bỏ ${what}: ${why}.`); } };
/**
 * Skill riêng của người dùng (`<user>/skills`, thứ Claude Code ở terminal vẫn thấy): tên → bản chép. Chép ra khỏi thư mục cấu hình vì ở đó công cụ đọc
 * file và sandbox đều bị cấm (NO_READ), mà skill cần đọc file phụ của chính nó. Skill nào chép hỏng thì thiếu skill đó, lượt vẫn chạy. Thư mục của skill nằm ở
 * chỗ bị cấm (ngoài `skills/`), hoặc chứa cả thư mục cấu hình, thì bỏ. Skill bị bỏ thì terminal của daemon có một dòng nêu tên và lý do.
 * ponytail: chỉ chép lại khi SKILL.md đổi, hay bản chép của nó bị sửa; sửa file phụ mà không đụng SKILL.md thì khởi động lại daemon mới thấy.
 * @param {string} user @returns {{dirs: Map<string, string>, notes: Note[]}}
 */
function userSkills(user) {
  const base = ownSkills(user); // hỏi một lần: `runDir` tạo thư mục mỗi lần gọi
  /** @type {Map<string, string>} */ const dirs = new Map();
  /** @type {Note[]} */ const notes = [];
  const drop = (/** @type {string} */ n, /** @type {string} */ why) => say(path.join(base, n), `skill riêng "${oneLine(n)}" (${path.basename(user)})`, why);
  for (const [n, src] of skillsOf(path.join(user, 'skills'), null, drop)) {
    const to = path.join(base, n), md = path.join(to, 'SKILL.md');
    if (store(src) || under(user, src)) { drop(n, 'thư mục của skill nằm ở, hoặc chứa, chỗ Claude Code cất đăng nhập'); continue; }
    const same = (/** @type {string|null} */ h) => { try { return hashOf(fs.readFileSync(md, 'utf8')) === h && !look(path.join(to, '.claude-plugin')); } catch { return false; } };
    try {
      const at = fs.statSync(path.join(src, 'SKILL.md')).mtimeMs;
      let was = copied.get(to);
      if (was?.at !== at || !was.big && !was.note?.cut && !same(was.md)) {
        copied.delete(to); fs.rmSync(to, { recursive: true, force: true });
        const { left, note } = copySkill(src, to, () => loginFiles(path.dirname(user)), n);
        if (left) console.error(`Skill riêng "${oneLine(n)}" (${path.basename(user)}): bỏ ${left} mục trỏ ra ngoài thư mục của skill hoặc không đọc được.`);
        if (note?.cut) fs.rmSync(to, { recursive: true, force: true });
        copied.set(to, was = { at, big: null, md: note?.cut ? null : hashOf(fs.readFileSync(md, 'utf8')), note });
        origin.set(to, src);
      } else if (was.big) { drop(n, was.big); continue; }
      if (was.note) notes.push(was.note);
      if (was.note?.cut) continue;
      dirs.set(n, realpath(md) && realpath(to)); told.delete(to);
    } catch (e) {
      const why = e instanceof TooBig ? e.message : `chép hỏng (${/** @type {any} */ (e)?.code ?? e})`;
      if (e instanceof TooBig) try { copied.set(to, { at: fs.statSync(path.join(src, 'SKILL.md')).mtimeMs, big: why, md: null, note: null }); } catch {} // xét lại ở mỗi lượt thì mỗi lượt daemon lại đứng một lúc
      else copied.delete(to);
      try { fs.rmSync(to, { recursive: true, force: true }); } catch {}
      drop(n, why);
    }
  }
  return { dirs, notes };
}

/** Xóa `p` mà không bao giờ đi qua symlink hay junction: bên kia là file thật của dự án. @param {string} p */
function gone(p) {
  const s = look(p);
  if (!s) return;
  if (!s.isDirectory()) return fs.unlinkSync(p);
  for (const n of fs.readdirSync(p)) gone(path.join(p, n));
  fs.rmdirSync(p);
}
/** Thay file `at`: ghi ra chỗ khác rồi đổi tên, để Claude Code của lượt đang chạy không đọc phải file dở. @param {string} at @param {string|Buffer} data @param {number} [mtime] ms */
function put(at, data, mtime) {
  const tmp = path.join(runDir(), 'w-' + crypto.randomUUID());
  try {
    fs.writeFileSync(tmp, data, { mode: 0o600, flag: 'wx' });
    if (mtime !== undefined) fs.utimesSync(tmp, mtime / 1000, mtime / 1000);
    if (look(at) && !look(at)?.isFile()) gone(at);
    fs.renameSync(tmp, at);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
/** @type {Map<string, {key: string, md: string|null, note: Note, text?: string|null}>} */ const filtered = new Map(); // chỗ dựng → SKILL.md nguồn lúc lọc lần gần nhất, mã băm bản đã lọc
/** Thư mục skill dựng dở hay chưa xóa được ở `to` vẫn an toàn để Claude Code nạp: không có SKILL.md, hoặc nó là bản đã lọc (lọc lại không đổi gì); không có `.claude-plugin`. @param {string} to */
const clean = (to) => {
  try {
    if (!look(to)?.isDirectory() || look(path.join(to, '.claude-plugin'))) return false;
    const md = path.join(to, 'SKILL.md'), st = look(md);
    if (!st) return true;
    const s = st.isFile() && st.size <= MAX_MD ? fs.readFileSync(md, 'utf8') : null;
    return s !== null && cleanHead(s, OWN) === s;
  } catch { return false; }
};
const linkOf = (/** @type {string} */ p) => { try { return path.resolve(path.dirname(p), fs.readlinkSync(p)); } catch { return null; } };

/**
 * Dựng skill của dự án ở `src` thành thư mục thật `to`: `SKILL.md` là bản daemon viết lại, `.claude-plugin` không có, mọi mục khác nối về dự án để file phụ sửa là thấy ngay và sửa
 * đúng file thật. Windows: thư mục dùng junction, còn file ở cấp đầu thì chép (symlink tới file cần quyền quản trị). Mục nào không nối hay chép được thì thiếu mục đó.
 * Chỉ ghi khi khác, vì lượt khác cùng thư mục có thể đang chạy. Không cần đi sâu hơn: `SKILL.md`, `.claude-plugin` nằm sâu trong một skill thì Claude Code không nạp (đo 30/12).
 * @param {string} src @param {string} to @param {string} name @param {string} root thư mục dự án, đường dẫn thật @param {ReturnType<typeof reader>} disk @returns {Note}
 */
function build(src, to, name, root, disk) {
  const md = native(path.join(src, 'SKILL.md'));
  if (![src, md].every((p) => lead(p).startsWith(lead(root)))) throw new Error('nằm ngoài dự án'); // vừa bị tráo sau `skillsOf`
  /** Đọc file thường ở đường dẫn thật `abs`. @param {string} abs @param {number} max */
  const read = (abs, max) => {
    const f = disk.open(abs);
    if (!f) throw new Error('không đọc được ' + path.basename(abs));
    try {
      if (f.st.size > max) throw new TooBig(path.basename(abs) + ' quá lớn');
      const b = Buffer.alloc(f.st.size);
      return { data: b.subarray(0, fs.readSync(f.fd, b, 0, b.length, 0)), at: f.st.mtimeMs };
    } finally { fs.closeSync(f.fd); }
  };
  const mine = path.join(to, 'SKILL.md'), st = fs.statSync(md, { bigint: true }), key = [md, idOf(st), st.size, st.mtimeNs, st.ctimeNs].join('\0');
  let old = null, was = filtered.get(to);
  try { if (look(to)?.isDirectory() && look(mine)?.isFile()) old = fs.readFileSync(mine, 'utf8'); } catch {}
  if (was?.key !== key || !was.note.cut && (old === null || hashOf(old) !== was.md)) { // file nguồn và bản dựng còn nguyên thì khỏi đọc và lọc lại
    const { text, note } = filter(read(md, MAX_MD).data.toString('utf8'), name, src);
    was = { key, md: text === null ? null : hashOf(text), note, text };
  }
  const { text, note } = was;
  filtered.set(to, { ...was, text: undefined });
  if (note.cut) return note;
  const all = disk.list(src);
  if (all.length > MAX_ITEMS) throw new TooBig('quá nhiều mục');
  if (!look(to)?.isDirectory()) { gone(to); fs.mkdirSync(to, { mode: 0o700 }); }
  if (typeof text === 'string' && old !== text) {
    try { put(mine, text); } catch (e) {
      filtered.delete(to); // lượt sau thử lại
      if (!clean(to)) throw e;
      console.error(`Skill "${oneLine(name)}" của dự án: chưa thay được bản cũ (${/** @type {any} */ (e)?.code}), lượt này dùng bản cũ.`);
    }
  }
  const idAt = (/** @type {string} */ p) => { try { return idOf(fs.lstatSync(p, { bigint: true })); } catch { return null; } }, size = look(mine)?.size, kept = new Set(['SKILL.md']);
  let room = MAX_SKILL;
  for (const d of all) { // mỗi mục hỏi đĩa ít nhất có thể: Windows trả lời chậm, và việc này chạy ở mỗi lượt
    const n = d.name, from = path.join(src, n), at = path.join(to, n), had = look(at);
    if (SKILL_MD.test(n) || PLUGIN_DIR.test(n) || WIN && oddName(from) || had?.isFile() && had.size === size && idAt(at) === idAt(mine)) continue; // vế cuối: đĩa đích coi `n` là `SKILL.md`
    try {
      let copy = false;
      if (WIN) {
        const link = d.isSymbolicLink() ? linkOf(from) : null;
        if (d.isSymbolicLink() && (!link || remote(link, root))) continue; // chỉ hỏi đĩa về máy khác thôi Windows đã gửi thông tin đăng nhập tới đó
        copy = !(link ? fs.statSync(from) : d).isDirectory();
      }
      if (copy) {
        const abs = d.isSymbolicLink() ? native(from) : from, st = fs.statSync(abs); // `read` hỏi lại đường dẫn thật khi mở
        if (!abs.startsWith(lead(root)) || abs !== from && secret(path.relative(root, abs)) || (room -= st.size) < 0) continue; // symlink tới `.env`: bản chép sẽ mang tên khác
        if (!(had?.isFile() && had.size === st.size && Math.abs(had.mtimeMs - st.mtimeMs) < 2)) { const f = read(abs, st.size); put(at, f.data, f.at); }
      } else if (linkOf(at) !== from) { if (had) gone(at); fs.symlinkSync(from, at, 'junction'); }
      kept.add(n);
    } catch {}
  }
  for (const n of fs.readdirSync(to)) if (!kept.has(n)) try { gone(path.join(to, n)); } catch {} // Windows: đang có tiến trình mở nó, lượt sau dọn
  gone(path.join(to, '.claude-plugin')); // tên khác mà đĩa đích coi là nó
  return note;
}

/** Chỗ dựng cấu hình cho card ở `cwd` của tab `user`. @param {string} cwd @param {string|null|undefined} user */
const rootOf = (cwd, user) => path.join(runDir(), 'cfg-' + hashOf(cwd + '\0' + (user ?? '')));
/** @type {Map<string, Note[]>} */ const notes = new Map(); // `rootOf` → các skill bị bỏ hay bị mất khóa ở lần dựng gần nhất
/** Skill mà card ở `cwd` nhận thiếu, theo lần `configRoot` gần nhất. @param {string} cwd @param {string|null|undefined} user */
export const skillNotes = (cwd, user) => notes.get(rootOf(cwd, user)) ?? [];
/** Card ở `cwd` có skill mang tên này. @param {string} n @param {string} cwd @param {string|null|undefined} user */
export const hasSkill = (n, cwd, user) => fs.existsSync(path.join(configRoot(cwd, user), '.claude', 'skills', n, 'SKILL.md'));

/**
 * `projectConfigRoot` cho `cwd`: Claude Code đọc cấu hình dự án (settings.json, .mcp.json, agents, commands, skills…) ở đây thay cho
 * `cwd`. Trong đó chỉ có `.claude/skills`: mỗi skill của dự án một thư mục do `build` dựng, mỗi skill riêng một symlink tới bản chép (`userSkills`), trùng tên thì của dự án
 * thắng. `CLAUDE.md` vẫn đọc từ `cwd`. Mỗi lượt chỉnh lại cho khớp: skill thêm hay sửa sau thì lượt kế thấy, thứ gì lạ thì dọn.
 * Làm việc ở thư mục nhà thì `.claude` của "dự án" chính là thư mục cấu hình của tab: chỉ còn skill riêng.
 * @param {string} cwd @param {string|null} [user] thư mục cấu hình Claude Code của tab
 */
export function configRoot(cwd, user = null) {
  const root = rootOf(cwd, user), dir = path.join(root, '.claude'), skills = path.join(dir, 'skills'), from = path.join(cwd, '.claude');
  const login = () => user ? loginFiles(path.dirname(user)) : new Set(), own = user ? userSkills(user) : { dirs: new Map(), notes: [] };
  /** @type {Note[]} */ const all = [];
  const drop = (/** @type {string} */ n, /** @type {string} */ why) => {
    say(path.join(skills, n), `skill "${oneLine(n)}" của dự án`, why);
    all.push({ id: hashOf([cwd, n, why].join('\0')), name: short(n), cut: true, keys: [] });
  };
  const mine = user && fs.existsSync(from) && under(from, user) ? new Map() : skillsOf(path.join(from, 'skills'), cwd, drop, login);
  const keep = (/** @type {string} */ d, /** @type {(n: string) => boolean} */ ok) => { for (const n of fs.readdirSync(d)) if (!ok(n)) gone(path.join(d, n)); };
  for (const d of [root, dir, skills]) if (!look(d)?.isDirectory()) { gone(d); fs.mkdirSync(d, { mode: 0o700 }); }
  keep(root, (n) => n === '.claude');
  keep(dir, (n) => n === 'skills');
  linked.set(root, skills);
  /** @type {Set<string>} */ const built = new Set();
  if (mine.size) stay(() => {
    const base = native(cwd), disk = reader(login);
    for (const [n, src] of mine) {
      const to = path.join(skills, n);
      try {
        const note = build(src, to, n, base, disk);
        all.push(note);
        if (!note.cut) { built.add(n); origin.set(to, src); told.delete(to); }
      } catch (e) { drop(n, /** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.message); }
    }
  });
  const tied = (/** @type {string} */ n) => own.dirs.has(n) && linkOf(path.join(skills, n)) === own.dirs.get(n);
  // Windows: thư mục mà tiến trình của card khác đang mở thì không xóa được. Thứ còn lại chỉ được để đó khi nó đã qua phép lọc; không thì lượt không chạy
  keep(skills, (n) => {
    if (built.has(n) || tied(n)) return true;
    try { gone(path.join(skills, n)); } catch (e) { if (!clean(path.join(skills, n))) throw e; }
    return true;
  });
  // Windows: symlink cần quyền quản trị, junction thì không. Junction không trỏ được tới ổ mạng: khi đó thiếu skill, lượt vẫn chạy
  for (const [n, to] of own.dirs) if (!built.has(n) && !tied(n)) try { fs.symlinkSync(to, path.join(skills, n), 'junction'); } catch {}
  const taken = new Set([...built].map(short));
  notes.set(root, [...all, ...own.notes.filter((x) => !taken.has(x.name))].filter((x) => x.cut || x.keys.length));
  return root;
}

/**
 * `p` nằm trong một bản dựng: cấu hình của card, bản chép skill riêng, bản chép plugin, của **bất cứ** tab nào. Sửa ở đó là thêm lại được `allowed-tools` cho lần chạy sau, còn việc
 * sửa thì mất. Trả về file thật để chỉ cho Claude, '' khi không biết file nào; null: không nằm trong đó. File phụ nối bằng symlink thì đường dẫn thật ở trong dự án, nên không tính.
 * @param {string} p đường dẫn tuyệt đối @returns {string|null}
 */
export function builtFrom(p) {
  if (!fs.readdirSync(runDir()).some((n) => /^(cfg-|skills-|plug$)/i.test(n) && under(p, path.join(runDir(), n)))) return null;
  for (const [to, src] of origin) if (inside(p, to)) return path.join(src, path.relative(real(to), real(p)));
  return '';
}

/** @type {Map<string, string>} */ const linked = new Map(); // `rootOf` → thư mục `skills` đã dựng ở đó
/** `p` dẫn tới đúng `to`; không hỏi được đĩa thì coi là không. @param {string} p @param {string} to */
const leads = (p, to) => { try { return real(p) === to; } catch { return false; } };
const SEEK = /\b(find|[ef]?grep|rg|fd|tree|ls\s+-\w*r|dir|gci|get-childitem|select-string)\b/i;
/**
 * Mục con của skill dự án trong bản dựng là symlink, mà Glob, Grep, `find`, `grep -r` không đi theo symlink nằm bên trong: tìm ở đó thì thiếu file, và Claude tưởng skill không có tài
 * liệu. Nên đổi đường dẫn công cụ file sang thư mục thật của skill. Trừ `SKILL.md`: đọc thì đọc bản đã lọc, sửa thì bị từ chối kèm chỗ sửa. Người gọi phải xét quyền trên `input` trả về.
 * `keep`: xét quyền trên `input`, nhưng để Claude Code chạy với đường dẫn Claude đã viết. Claude Code nhớ "đã đọc" theo đường dẫn và xét điều đó **trước** hook, nên đổi đường dẫn của
 * `Read` thì `Edit` ngay sau luôn bị coi là chưa đọc. Chỉ khi đường dẫn đó đưa tới đúng `input`: Claude Code so luật cấm với đường dẫn được viết và với nơi nó dẫn tới sau cùng, không với
 * tên ở giữa. Trong skill lại có symlink thì luật viết theo tên trong dự án không khớp cái nào, nên phải đổi. File ở cấp đầu thì vẫn phải đổi (là symlink file nên
 * Claude Code không chịu ghi, trên Windows là bản chép); `Read` kèm lời nhắc chỗ thật để Claude sửa ở đó. Có `..` cũng đổi: qua symlink thì `..` đi chỗ khác với cách nối chữ.
 * `note`: lời nhắc cho Claude; lệnh shell thì chỉ nhắc, không sửa chữ của lệnh. Skill riêng và plugin là bản chép thật nên không cần.
 * @param {string} tool @param {any} input @param {string} cwd @returns {{input?: any, keep?: boolean, note?: string}}
 */
export function throughSkill(tool, input, cwd) {
  const low = (/** @type {string} */ s) => (WIN ? s.toLowerCase() : s);
  /** Skill dự án chứa `p`, xét theo chữ. @param {any} p */
  const find = (p) => {
    if (typeof p !== 'string' || !p) return null;
    const abs = target(p, cwd);
    for (const dir of linked.values()) {
      if (!low(abs).startsWith(low(lead(dir)))) continue;
      const [n, ...rest] = abs.slice(lead(dir).length).split(path.sep), src = origin.get(path.join(dir, n));
      return src && look(path.join(dir, n))?.isDirectory() && !(rest.length === 1 && SKILL_MD.test(rest[0])) ? { src, to: path.join(dir, n), rest } : null;
    }
    return null;
  };
  if (['Bash', 'PowerShell'].includes(tool)) {
    const s = String(input?.command ?? '');
    if (!SEEK.test(s)) return {};
    for (const dir of linked.values()) for (const [to, src] of origin) if (path.dirname(to) === dir && s.includes(to)) return { note: `Folders inside ${to} are links, and recursive searches (find, grep -r, ls -R) skip them. Search the real folder instead: ${src}` };
    return {};
  }
  const k = ['Glob', 'Grep'].includes(tool) ? 'path' : tool === 'NotebookEdit' ? 'notebook_path' : 'file_path', at = find(input?.[k]);
  if (at) {
    const file = path.join(at.src, ...at.rest), seen = { ...input, [k]: file };
    if (k === 'path') return { input: seen };
    if (at.rest.length > 1 && !input[k].includes('..') && leads(path.join(at.to, ...at.rest), file)) return { input: seen, keep: true };
    return { input: seen, ...(tool === 'Read' ? { note: `This file is really ${file}. To change it, use that path.` } : {}) };
  }
  const pat = tool === 'Glob' && path.isAbsolute(String(input.pattern ?? '')) ? find(input.pattern) : null; // mẫu viết cả đường dẫn; `find` nối `..` theo chữ, như khi Claude Code tách phần đầu của mẫu
  if (!pat?.rest.length) return {};
  const wild = pat.rest.findIndex((s) => /[*?[\]{}()!@+\\]/.test(s)), cut = wild < 0 ? pat.rest.length - 1 : wild; // phần không có ký tự đại diện vào `path`: Glob đi theo symlink ở `path`, không đi theo symlink trong mẫu
  return { input: { ...input, path: path.join(pat.src, ...pat.rest.slice(0, cut)), pattern: pat.rest.slice(cut).join('/') } };
}
