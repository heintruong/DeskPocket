// @ts-check
// Máy chủ MCP mà người dùng đã cài cho Claude Code, và máy chủ mà dự án khai: đọc cấu hình, quyết quyền từng công cụ, và giữ kín bí mật nằm trong cấu hình.
// Tiến trình MCP chạy NGOÀI sandbox, nên lớp bảo vệ là việc xin quyền. Luật: docs/ARCHITECTURE.md mục 7, điểm 18.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESK_TOOLS } from './desk-tools.js';
import { WIN, inside, remote } from './paths.js';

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
 * `top`: gốc git chứa `cwd`, không có thì chính `cwd` · `main`: chỗ mà Claude Code lấy làm khóa trong `projects`, là repo chính khi `top` là một worktree
 * (đã đo). File `.git` do repo viết, nên chỉ tin khi repo chính cũng ghi nhận worktree này: không thì một repo lạ mượn được máy chủ của dự án khác. @param {string} cwd
 */
function gitRoot(cwd) {
  for (let d = cwd; ; d = path.dirname(d)) {
    const s = there(path.join(d, '.git'));
    if (s?.isFile()) {
      try {
        const git = path.resolve(d, /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(d, '.git'), 'utf8'))?.[1].trim() ?? ''), main = /^(.+)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(git)?.[1];
        if (main && !(WIN && remote(git, d)) && keyOf(path.resolve(git, fs.readFileSync(path.join(git, 'gitdir'), 'utf8').trim())) === keyOf(path.join(d, '.git'))) return { top: d, main };
      } catch {}
    }
    if (s) return { top: d, main: d };
    if (path.dirname(d) === d) return { top: cwd, main: cwd };
  }
}
/** Claude Code viết khóa bằng `/`, chữ hoa chữ thường theo người gõ. @param {string} p */
const keyOf = (p) => { const s = path.resolve(p).replaceAll('\\', '/'); return WIN ? s.toLowerCase() : s; };

/**
 * Các máy chủ cho một card, theo thứ tự nạp: mục sau thắng mục trước cùng tên. `user`: mức người dùng trong file cấu hình `file` của instance · `repo`: `.mcp.json`
 * từ gốc git xuống tới `cwd`, do repo viết nên phải hỏi trước khi mở · `local`: `projects[…]` trong `file`, chỗ `claude mcp add` mặc định ghi vào. Máy chủ
 * người dùng đã tắt cho dự án này (`/mcp`) thì bỏ. `cwd` null: card "Không thư mục", chỉ có `user`. @param {string} file @param {string|null} cwd
 * @returns {{name: string, conf: any, from: 'user'|'repo'|'local'}[]}
 */
export function readServers(file, cwd) {
  const all = readJson(file), user = pick(all?.mcpServers);
  const as = (/** @type {[string, any][]} */ l, /** @type {'user'|'repo'|'local'} */ from) => l.map(([name, conf]) => ({ name, conf, from }));
  if (cwd === null) return as(user, 'user');
  const { top, main } = gitRoot(cwd), key = keyOf(main), mine = Object.entries(obj(all?.projects) ? all.projects : {}).filter(([k, v]) => obj(v) && keyOf(k) === key).map(([, v]) => v);
  const off = (/** @type {string} */ k) => new Set(mine.flatMap((p) => Array.isArray(p[k]) ? p[k] : [])), no = off('disabledMcpServers'), noRepo = off('disabledMcpjsonServers');
  const local = new Map(mine.flatMap((p) => pick(p.mcpServers))), /** @type {Map<string, any>} */ repo = new Map();
  for (let d = cwd; ; d = path.dirname(d)) { // file gần `cwd` nhất thắng
    const f = path.join(d, '.mcp.json'), s = inside(f, top) ? there(f) : null;
    if (s?.isFile() && s.size <= MAX_REPO) for (const [n, v] of pick(readJson(f)?.mcpServers)) if (!repo.has(n)) repo.set(n, v);
    if (d === top) break;
  }
  return [...as(user, 'user'), ...as([...repo].filter(([n]) => !noRepo.has(n) && !local.has(n)), 'repo'), ...as([...local], 'local')].filter((x) => !no.has(x.name));
}

const RUN = fileURLToPath(new URL('./mcp-run.js', import.meta.url));
/** Máy chủ của dự án đứng ở `cwd` như trong Claude Code, để `node ./may-chu.js` chạy được. Mã hóa `cwd` vì Claude Code khai triển `${…}` trong tham số. @param {any} conf @param {string} cwd */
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

/**
 * Luật quyền cho công cụ MCP: một luật cho mọi máy chủ, luôn hỏi; không tin lời máy chủ tự khai (`readOnlyHint`). null: không phải công cụ MCP, hoặc của
 * chính DeskPocket. `forCard`: người dùng được chọn cho phép công cụ này, hoặc mọi công cụ `forCard` của máy chủ này, trong cả card. `act` chỉ thành 'allow' ở `ruleOf` (sessions.js), theo lựa chọn đó.
 * @param {string} name @returns {{act: 'allow'|'ask', server: string, tool: string, forCard: boolean}|null}
 */
export function mcpRule(name) {
  if (!name.startsWith('mcp__') || DESK_TOOLS.includes(name)) return null;
  const [, server, tool] = /^mcp__(.+?)__(.+)$/s.exec(name) ?? [name, '', name];
  return { act: 'ask', server, tool, forCard: !eachTime(server, tool) };
}
