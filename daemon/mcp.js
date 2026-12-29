// @ts-check
// Máy chủ MCP mà người dùng đã cài cho Claude Code, và máy chủ mà dự án khai: đọc cấu hình, quyết quyền từng công cụ, và giữ kín bí mật nằm trong cấu hình.
// Tiến trình MCP chạy NGOÀI sandbox, nên lớp bảo vệ là việc xin quyền. Luật: docs/ARCHITECTURE.md mục 7, điểm 18.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESK_TOOLS } from './desk-tools.js';
import { HOME, WIN, inside, remote } from './paths.js';

/** Một tham số như người dùng thấy trên thẻ xin quyền. @param {any} v */
export const argText = (v) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2)) ?? '';
// Hỏi từng lần, không có "cả card": tên không tách rõ được máy chủ (`mcp__a___x`: `a` hay `a_`), vì quyền "cả máy chủ" phải khớp đúng máy chủ
const eachTime = (/** @type {string} */ server, /** @type {string} */ tool) => !server || tool.startsWith('_');

const obj = (/** @type {any} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (/** @type {any} */ v) => typeof v === 'string' && v !== '';
const words = (/** @type {any} */ v) => v === undefined || (obj(v) && Object.values(v).every((x) => typeof x === 'string'));
/** `__` ngăn tên máy chủ với tên công cụ (`mcp__<máy chủ>__<công cụ>`), nên trong tên máy chủ thì không được có. @param {string} name @param {any} v */
const usable = (name, v) => /^[\w-]+$/.test(name) && !name.includes('__') && name !== 'desk' && obj(v)
  && (v.type === undefined || v.type === 'stdio' ? str(v.command) && (v.args === undefined || (Array.isArray(v.args) && v.args.every((/** @type {any} */ x) => typeof x === 'string'))) && words(v.env)
    : ['http', 'streamable-http', 'sse'].includes(v.type) && str(v.url) && words(v.headers));

/** Không đọc được thì null và **im lặng**: lỗi của `JSON.parse` trích cả nội dung file. @param {string} file */
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
/** Các mục dùng được. `${VAR}` do Claude Code khai triển (đã đo). `tools` là quyền mà cấu hình tự cho: bỏ. @param {any} all @returns {[string, any][]} */
const pick = (all) => Object.entries(obj(all) ? all : {}).filter(([n, v]) => usable(n, v)).map(([n, { tools, ...v }]) => [n, v]);

const MAX_REPO = 100_000; // byte của một `.mcp.json`: thẻ hỏi phải hiện hết, lớn hơn thì bỏ cả file
const there = (/** @type {string} */ f) => { try { return fs.statSync(f); } catch { return null; } };

/**
 * Chỗ git ghi về worktree `d` (`<repo>/.git/worktrees/<tên>`), null khi `d` không phải worktree. File `.git` do repo viết, nên chỉ tin khi chỗ đó cũng ghi nhận
 * đúng `d`: không thì một repo lạ mượn được máy chủ MCP của dự án khác, hay dẫn lệnh git của daemon sang kho khác (daemon/apart.js). @param {string} d
 */
export function worktreeGit(d) {
  try {
    const git = path.resolve(d, /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(d, '.git'), 'utf8'))?.[1].trim() ?? '');
    return !(WIN && remote(git, d)) && keyOf(path.resolve(git, fs.readFileSync(path.join(git, 'gitdir'), 'utf8').trim())) === keyOf(path.join(d, '.git')) ? git : null;
  } catch { return null; }
}
/**
 * `top`: gốc git chứa `cwd`, không có thì chính `cwd` · `main`: chỗ mà Claude Code lấy làm khóa trong `projects`, là repo chính khi `top` là một worktree
 * (đã đo). @param {string} cwd
 */
export function gitRoot(cwd) {
  for (let d = cwd; ; d = path.dirname(d)) {
    const s = there(path.join(d, '.git')), main = s?.isFile() && /^(.+)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(worktreeGit(d) ?? '')?.[1];
    if (s) return { top: d, main: main || d };
    if (path.dirname(d) === d) return { top: cwd, main: cwd };
  }
}
/** Claude Code viết khóa bằng `/`, chữ hoa chữ thường theo người gõ. @param {string} p */
const keyOf = (p) => { const s = path.resolve(p).replaceAll('\\', '/'); return WIN ? s.toLowerCase() : s; };

/**
 * Các máy chủ cho một card, theo thứ tự nạp: mục sau thắng mục trước cùng tên. `dir`: thư mục nó đứng khi chạy.
 * `user`: mức người dùng trong file cấu hình `file` của instance · `local`: `projects[…]` trong `file`, chỗ `claude mcp add` mặc định ghi vào, tức là thư mục người dùng đứng lúc
 * cài: của thư mục nhà và mọi thư mục cha của `cwd`, gần `cwd` hơn thắng · `repo`: `.mcp.json` từ gốc git xuống tới `cwd`, do repo viết nên phải hỏi trước khi mở, thắng mục khai ở
 * ngoài dự án. Máy chủ người dùng đã tắt cho dự án này (`/mcp`) thì bỏ. `cwd` null: card "Không thư mục", chỉ có mức người dùng và của thư mục nhà.
 * @param {string} file @param {string|null} cwd @param {string} [home] @returns {{name: string, conf: any, from: 'user'|'repo'|'local', dir: string}[]}
 */
export function readServers(file, cwd, home = HOME) {
  const all = readJson(file), projects = Object.entries(obj(all?.projects) ? all.projects : {}).filter(([, v]) => obj(v)).map(([k, v]) => ({ key: keyOf(k), v }));
  const at = (/** @type {string} */ d) => { const key = keyOf(d); return projects.filter((p) => p.key === key).map((p) => p.v); };
  const off = (/** @type {any[]} */ ps, /** @type {string} */ k) => new Set(ps.flatMap((p) => Array.isArray(p[k]) ? p[k] : []));
  const as = (/** @type {[string, any][]} */ l, /** @type {'user'|'repo'|'local'} */ from, /** @type {string} */ dir) => l.map(([name, conf]) => ({ name, conf, from, dir }));
  const local = (/** @type {any[]} */ ps, /** @type {string} */ dir) => { const no = off(ps, 'disabledMcpServers'); return as(ps.flatMap((p) => pick(p.mcpServers)).filter(([n]) => !no.has(n)), 'local', dir); };
  const user = as(pick(all?.mcpServers), 'user', home), ofHome = local(at(home), home); // mức người dùng đứng ở thư mục nhà: đứng trong thư mục của card thì `npx <gói>` chạy được gói nằm sẵn trong một repo lạ
  if (cwd === null) return [...user, ...ofHome];
  const { top, main } = gitRoot(cwd), mine = at(main), no = off(mine, 'disabledMcpServers'), noRepo = off(mine, 'disabledMcpjsonServers');
  /** @type {ReturnType<typeof as>[]} */ const near = [], far = []; // từ gần tới xa
  /** @type {Map<string, any>} */ const repo = new Map();
  for (let d = cwd, out = false; ; d = path.dirname(d)) { // file gần `cwd` nhất thắng
    (out ? far : near).push(d === top ? local(mine, cwd) : local(at(d), d));
    if (!out) {
      const f = path.join(d, '.mcp.json'), s = inside(f, top) ? there(f) : null;
      if (s?.isFile() && s.size <= MAX_REPO) for (const [n, v] of pick(readJson(f)?.mcpServers)) if (!repo.has(n)) repo.set(n, v);
    }
    out ||= d === top;
    if (path.dirname(d) === d) break;
  }
  const own = near.reverse().flat(), names = new Set(own.map((x) => x.name));
  return [...user, ...ofHome, ...far.reverse().flat(), ...as([...repo].filter(([n]) => !noRepo.has(n) && !names.has(n)), 'repo', cwd), ...own].filter((x) => !no.has(x.name));
}

const RUN = fileURLToPath(new URL('./mcp-run.js', import.meta.url));
/** Mọi máy chủ stdio đứng ở một thư mục thật như trong Claude Code, để `node ./may-chu.js` chạy được, và mở được `npx`, `.cmd` trên Windows. Mã hóa `cwd` vì Claude Code khai triển `${…}` trong tham số. @param {any} conf @param {string} cwd */
export const standIn = (conf, cwd) => conf.command ? { ...conf, command: process.execPath, args: [RUN, encodeURIComponent(cwd), conf.command, ...(conf.args ?? [])] } : conf;

/** `Bearer ${TOKEN}` → `•••${TOKEN}`: không hiện giá trị, nhưng biến nào của máy người dùng sẽ gửi đi thì phải thấy. @param {string} s */
const veil = (s) => s.split(/(\$\{\w+(?::-[^}]*)?\})/).map((x, i) => i % 2 ? x.replace(/:-.+\}$/s, ':-•••}') : x && '•••').join('');
/** Thẻ hỏi trước khi mở máy chủ do repo khai: **mọi** trường, đủ từng chữ, trừ giá trị trong `env` và `headers`. `tool` trống: hỏi về cả máy chủ (src/card-view.js). @param {string} name @param {any} conf */
export const serverAsk = (name, conf) => ({ tool: '.mcp.json', command: `${name} (.mcp.json)`, forCard: false, mcp: { server: name, tool: '', args: Object.entries(conf).map(([k, v]) =>
  ({ k, v: { text: k === 'env' || k === 'headers' ? Object.entries(v).map(([n, x]) => `${n}: ${veil(x)}`).join('\n') : argText(v), more: 0 } })).filter((a) => a.v.text) } });

/** Đúng máy chủ này, đúng nội dung này, mở ở đúng thư mục này. @param {string|null} cwd @param {string} name @param {any} conf */
export const serverId = (cwd, name, conf) => crypto.createHash('sha256').update(JSON.stringify([cwd, name, conf])).digest('hex');

const MAX_TRUST = 1000;
/**
 * Những máy chủ của dự án mà người dùng đã đồng ý mở, chung mọi tab, trong `trust.json`. Chỉ có mã băm, không có nội dung cấu hình. File không đọc được thì hỏi lại; vì
 * không biết trong đó có gì nên cũng không ghi lên nó. @param {{read: (k: string) => Promise<any>, write: (k: string, d: object) => Promise<void>}} store
 */
export function createTrust(store) {
  /** @type {Set<string>} */ const ids = new Set();
  let shut = false;
  const ready = store.read('trust').then((r) => { for (const x of Array.isArray(r.doc?.ids) ? r.doc.ids : []) if (typeof x === 'string') ids.add(x); }).catch(() => { shut = true; });
  return {
    /** @param {string} id */
    has: async (id) => { await ready; return ids.has(id); },
    /** @param {string} id */
    add: async (id) => {
      await ready;
      ids.add(id);
      if (!shut) await store.write('trust', { ids: [...ids].slice(-MAX_TRUST) }).catch((e) => console.error('Chưa lưu được việc cho phép máy chủ MCP, lần sau sẽ hỏi lại:', e.code));
    },
  };
}

/**
 * Hàm che **mọi chuỗi** trong cấu hình `servers` (theo tên, hoặc một danh sách) khỏi một câu báo lỗi, ở trường nào cũng vậy: nguyên văn, sau khi khai triển `${VAR}`, từng phần
 * của địa chỉ, header, đường dẫn, và dạng viết trong JSON. Chuỗi dưới 6 ký tự thì để yên, không thì câu lỗi nát vụn. Che nhầm vài chữ thường thì chấp nhận; chỉ dùng cho câu báo lỗi. @param {Record<string, any>|any[]} servers @param {NodeJS.ProcessEnv} [env]
 */
export function hider(servers, env = process.env) {
  /** @type {string[]} */ const raw = [];
  JSON.stringify(Object.values(servers), (_, v) => { if (typeof v === 'string') raw.push(v); return v; });
  const full = raw.map((s) => s.replace(/\$\{(\w+)(?::-([^}]*))?\}/g, (/** @type {string} */ m, /** @type {string} */ k, /** @type {string|undefined} */ d) => env[k] ?? d ?? m));
  const hidden = [...new Set([...raw, ...full].flatMap((s) => [s, ...s.split(/[\s?&=@:/\\]+/)]).flatMap((s) => [s, JSON.stringify(s).slice(1, -1)]))].filter((s) => s.length >= 6).sort((a, b) => b.length - a.length);
  return (/** @type {string} */ text) => hidden.reduce((t, s) => t.replaceAll(s, '•••'), text);
}

/** Tên công cụ nói là xóa. `drop`, `wipe` phải là một chữ riêng: `dropdown`, `swipe` thì không. @param {string} tool */
const wipes = (tool) => /delete|remove|destroy|purge|erase|(?<![a-z])(drop|wipe)(?![a-z])/i.test(tool.replace(/([a-z0-9])([A-Z])/g, '$1_$2'));
/**
 * Luật quyền cho công cụ MCP: một luật cho mọi máy chủ, chỉ hỏi khi tên công cụ nói là xóa; không tin lời máy chủ tự khai (`readOnlyHint`). null: không phải công cụ MCP, hoặc của
 * chính DeskPocket. `forCard`: người dùng được chọn cho phép công cụ này, hoặc mọi công cụ `forCard` của máy chủ này, trong cả card. Chế độ quyền và lựa chọn đó tính ở `may` (sessions.js).
 * @param {string} name @returns {{act: 'allow'|'ask', server: string, tool: string, forCard: boolean}|null}
 */
export function mcpRule(name) {
  if (!name.startsWith('mcp__') || DESK_TOOLS.includes(name)) return null;
  const [, server, tool] = /^mcp__(.+?)__(.+)$/s.exec(name) ?? [name, '', name];
  return { act: wipes(tool) ? 'ask' : 'allow', server, tool, forCard: !eachTime(server, tool) };
}
