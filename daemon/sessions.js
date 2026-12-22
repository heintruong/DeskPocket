// @ts-check
// Card ↔ session Claude: mỗi nhánh một session (docs/ARCHITECTURE.md mục 2, 5).
// Cấu hình chốt và hành vi thật của SDK: "Kết quả spike" cuối docs/plans/2026-12-22-lat-1-claude-that.md.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { FolderLock, Limiter, DecisionQueue } from './queue.js';
import { createTranslator, short } from './translate.js';
import { resolveFolder } from './security.js';

const HOME = os.homedir();
const TOOLS = ['Read', 'Write', 'Edit', 'NotebookEdit', 'Bash', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Skill',
  'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet'];
const LOCK_TOOLS = ['Edit', 'Write', 'NotebookEdit', 'Bash'];
const MODES = { ask: 'default', edits: 'acceptEdits', plan: 'default', bypass: 'bypassPermissions' };
export const MODELS = ['opus', 'sonnet', 'haiku'];
const EFFORTS = ['low', 'medium', 'high', 'max'];
const THINK = 'đang nghĩ…';
const WAIT_TURN = 'đang chờ lượt…';
const WAIT_FOLDER = 'đang chờ thư mục (nhánh khác đang làm)…';
const GONE = 'Không tìm thấy card này.';
const LEFT = 'Kết nối đã đổi trước khi câu này chạy. Hãy gửi lại.';
const DENY = { behavior: 'deny', message: 'Người dùng từ chối.' };

/** Bỏ biến của phiên Claude host để Claude Code con chạy như mở từ terminal. @param {NodeJS.ProcessEnv} env */
export const cleanEnv = (env) => Object.fromEntries(Object.entries(env).filter(([k]) => !(
  k === 'CLAUDECODE' || k === 'CLAUDE_PID' || k === 'CLAUDE_EFFORT' || k === 'AI_AGENT' || k.startsWith('CLAUDE_AGENT_SDK_') ||
  (k.startsWith('CLAUDE_CODE_') && k !== 'CLAUDE_CODE_OAUTH_TOKEN' && !k.startsWith('CLAUDE_CODE_USE_')))));

/** realpath của phần còn tồn tại gần nhất, nối lại phần chưa tồn tại. @param {string} abs */
const real = (abs) => {
  try { return fs.realpathSync(abs); } catch {
    const up = path.dirname(abs);
    return up === abs ? abs : path.join(real(up), path.basename(abs));
  }
};

/** So trên đường dẫn thật nên symlink trong `cwd` trỏ ra ngoài không lọt. @param {string} p @param {string} cwd */
const inside = (p, cwd) => {
  const abs = real(path.resolve(cwd, p.startsWith('~') ? path.join(HOME, p.slice(1)) : p));
  const root = real(cwd);
  return abs === root || abs.startsWith(root.endsWith(path.sep) ? root : root + path.sep); // root là `/` thì đã có sẵn dấu `/`
};

/** @type {string|null} */ let tmpRoot = null;
/**
 * Thư mục tạm riêng của lần chạy này (chỉ chủ máy đọc được), xóa khi tiến trình thoát. `.git` trống chặn Claude Code đi tiếp lên
 * thư mục cha để tìm skill; `empty` là chỗ làm việc của "Không thư mục". Gọi trước mỗi lượt: hệ điều hành có thể đã dọn.
 */
function runDir() {
  if (!tmpRoot) {
    const dir = tmpRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), `dp-${process.pid}-`));
    process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  }
  for (const d of ['.git', 'empty']) fs.mkdirSync(path.join(tmpRoot, d), { recursive: true, mode: 0o700 });
  return tmpRoot;
}
const emptyDir = () => path.join(runDir(), 'empty');

/** Skill dùng được của dự án: tên → thư mục thật. Thư mục hay SKILL.md nằm ngoài `cwd` (qua symlink) thì bỏ riêng skill đó. @param {string} cwd */
function skillsOf(cwd) {
  /** @type {Map<string, string>} */ const out = new Map();
  const src = path.join(cwd, '.claude', 'skills');
  /** @type {string[]} */ let names = [];
  try { names = fs.readdirSync(src); } catch {} // chưa có, hoặc không phải thư mục
  for (const n of names) {
    const dir = path.join(src, n), md = path.join(dir, 'SKILL.md');
    try { if (fs.statSync(md).isFile() && inside(dir, cwd) && inside(md, cwd)) out.set(n, fs.realpathSync(dir)); } catch {}
  }
  return out;
}

/**
 * `projectConfigRoot` cho `cwd`: Claude Code đọc cấu hình dự án (settings.json, .mcp.json, agents, commands, skills…) ở đây thay cho
 * `cwd`. Trong đó chỉ có `.claude/skills`, mỗi skill của dự án một symlink; `CLAUDE.md` vẫn đọc từ `cwd`. Mỗi lượt chỉnh lại cho khớp:
 * skill thêm sau thì lượt kế thấy, thứ gì lạ thì dọn. Chỉ đụng chỗ khác đi, vì lượt khác cùng thư mục có thể đang chạy.
 * @param {string} cwd
 */
function configRoot(cwd) {
  const root = path.join(runDir(), 'cfg-' + crypto.createHash('sha256').update(cwd).digest('hex').slice(0, 16));
  const dir = path.join(root, '.claude'), skills = path.join(dir, 'skills'), want = skillsOf(cwd);
  const keep = (/** @type {string} */ d, /** @type {(n: string) => boolean} */ ok) => {
    for (const n of fs.readdirSync(d)) if (!ok(n)) fs.rmSync(path.join(d, n), { recursive: true, force: true });
  };
  const has = (/** @type {string} */ n) => { try { return fs.readlinkSync(path.join(skills, n)); } catch { return null; } };
  fs.mkdirSync(skills, { recursive: true, mode: 0o700 });
  keep(root, (n) => n === '.claude');
  keep(dir, (n) => n === 'skills');
  keep(skills, (n) => want.has(n) && has(n) === want.get(n));
  for (const [n, real] of want) if (has(n) === null) fs.symlinkSync(real, path.join(skills, n));
  return root;
}

/**
 * Thao tác chạm đường dẫn ngoài `cwd`: Read/Glob/Grep → 'deny', Bash → 'ask' (qua thẻ xin quyền), còn lại null.
 * ponytail: tách token Bash theo khoảng trắng và ký tự shell, không bắt `$HOME/…` hay đường dẫn ghép trong biến;
 * ranh giới thật cho việc ghi là sandbox, việc này chỉ để đọc ra ngoài không lặng lẽ.
 * @param {string} tool @param {any} input @param {string} cwd @returns {'deny'|'ask'|null}
 */
export function outsideCwd(tool, input, cwd) {
  const i = input ?? {};
  if (tool === 'Read' || tool === 'Glob' || tool === 'Grep') {
    const paths = [i.file_path, i.path, tool === 'Glob' ? i.pattern : null]; // pattern của Grep là regex, không phải đường dẫn
    return paths.some((p) => typeof p === 'string' && p !== '' && !inside(p, cwd)) ? 'deny' : null;
  }
  if (tool === 'Bash') {
    const tokens = String(i.command ?? '').split(/[\s;|&<>()'"`=]+/);
    return tokens.some((t) => (t.startsWith('/') || t.startsWith('~') || t.includes('..')) && t !== '/dev/null' && !inside(t, cwd)) ? 'ask' : null;
  }
  return null;
}

/** Chữ cho người dùng duyệt: tối đa 300 dòng, 20.000 ký tự; `more` là số dòng không hiện hoặc chưa hiện hết. @param {any} v */
const clip = (v) => {
  const s = String(v ?? ''), kept = s.slice(0, 20000), lines = kept.split('\n').slice(0, 300);
  const partial = kept.length < s.length && lines.length === kept.split('\n').length ? 1 : 0;
  return { text: lines.join('\n'), more: s.split('\n').length - lines.length + partial };
};
const SHOW = /** @type {Record<string, string>} */ ({ Bash: 'command', Write: 'file_path', Edit: 'file_path', NotebookEdit: 'notebook_path', Read: 'file_path', WebFetch: 'url', WebSearch: 'query' });
/**
 * Dữ liệu của thẻ xin quyền: người dùng phải thấy đúng việc sắp xảy ra. `command`: lệnh, đường dẫn hoặc địa chỉ. Tool sửa file có thêm
 * `change` {old, new: {text, more}, …}: xem docs/UI-SPEC.md mục 5. Chỉ lấy trường mà tool đó thật sự dùng.
 * @param {string} tool @param {any} input @param {string} cwd
 */
export function askData(tool, input, cwd) {
  const i = input ?? {}, main = i[SHOW[tool]];
  const command = typeof main === 'string' ? main : JSON.stringify(i);
  if (!['Write', 'Edit', 'NotebookEdit'].includes(tool)) return { tool, command };
  const abs = path.resolve(cwd, command);
  /** @type {Record<string, any>} */
  const change = { old: tool === 'Edit' ? clip(i.old_string) : null, new: clip({ Write: i.content, Edit: i.new_string, NotebookEdit: i.new_source }[tool]) };
  if (tool === 'Write' && fs.existsSync(abs)) change.over = true;
  if (tool === 'Edit' && i.replace_all) change.all = true;
  if (tool === 'NotebookEdit') Object.assign(change, { mode: String(i.edit_mode ?? 'replace'), cell: String(i.cell_id ?? '') });
  if (!inside(abs, cwd)) change.outside = real(abs);
  return { tool, command, change };
}

/**
 * Lời nhắn gửi Claude: câu mới, kèm các câu cũ chưa được trả lời làm bối cảnh. Người dùng đã bấm Dừng thì Claude không được
 * tự làm tiếp việc đó. Mỗi dòng câu cũ có `> ` nên không lẫn với câu mới.
 * Lời văn đã đo với Haiku thật. Đổi chữ nào thì đo lại cả hai: Claude nhớ các câu cũ, và không làm việc đã dừng.
 * @param {string[]} old @param {string} text
 */
export const withContext = (old, text) => !old.length ? text : [
  '[Trước đó trong cuộc trò chuyện này người dùng đã nói (lượt bị dừng hoặc lỗi trước khi bạn trả lời; việc được nhờ đã hủy, chỉ làm nếu tin nhắn mới yêu cầu):]',
  ...old.map((q) => q.replace(/^/gm, '> ')),
  '[Tin nhắn mới của người dùng:]',
  text,
].join('\n\n');

const aborted = () => new DOMException('Đã hủy', 'AbortError');
/** `p` hoặc null sau `ms`. @template T @param {Promise<T>} p @param {number} ms @returns {Promise<T|null>} */
const within = (p, ms) => {
  /** @type {any} */ let t;
  return Promise.race([p, new Promise((r) => { t = setTimeout(r, ms, null); })]).finally(() => clearTimeout(t));
};

/** @param {'deny'|'ask'} d @param {string} reason */
const decide = (d, reason) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d, permissionDecisionReason: reason } });

/**
 * Phần khóa chung của **mọi** `query()` thật: chỉ nạp CLAUDE.md và skill của dự án. Đổi gì ở đây thì chạy lại các kịch bản trong
 * docs/plans/2026-12-22-lat-1-claude-that.md, mục "Kết quả spike".
 * @param {string} cwd
 */
const locked = (cwd) => ({
  cwd,
  // không có dòng này thì .claude/settings.json của dự án chạy được mã, đổi địa chỉ API, tự cho phép lệnh; managedSettings không khóa hết
  projectConfigRoot: configRoot(cwd),
  settingSources: ['project'],
  settings: {
    disableAllHooks: true,
    disableSkillShellExecution: true,
    autoMemoryEnabled: false,
    // CLAUDE.md và rules đọc từ `cwd` chứ không từ projectConfigRoot. CLAUDE.md là symlink ra ngoài thư mục thì bỏ;
    // file nó `@` tới mà nằm ngoài thì Claude Code tự bỏ. ponytail: không xét CLAUDE.md trong thư mục con
    claudeMdExcludes: [`${HOME}/.claude/**`, `${HOME}/CLAUDE.md`, '**/.claude/rules/**',
      ...['CLAUDE.md', '.claude/CLAUDE.md'].map((f) => path.join(cwd, f)).filter((f) => !inside(f, cwd))],
  },
  // lớp thứ hai. strictKnownMarketplaces: [] chặn plugin mà dự án bật (enabledPlugins), vẫn giữ plugin dựng sẵn
  managedSettings: { allowManagedPermissionRulesOnly: true, allowManagedHooksOnly: true, strictKnownMarketplaces: [] },
  strictMcpConfig: true,
  mcpServers: {},
  sandbox: { enabled: true, allowUnsandboxedCommands: false },
  env: cleanEnv(process.env),
});

/**
 * @param {{cwd: string, folder: boolean, session?: object, canUseTool?: Function, abortController?: AbortController,
 *   lock?: (signal: AbortSignal) => Promise<void>}} t
 * @param {{model?: string, effort?: string, mode?: string}} cfg
 */
export function optionsFor(t, cfg) {
  return {
    ...locked(t.cwd),
    model: cfg.model,
    effort: cfg.effort,
    permissionMode: MODES[/** @type {keyof MODES} */ (cfg.mode)] ?? 'default',
    ...(cfg.mode === 'bypass' ? { allowDangerouslySkipPermissions: true } : {}), // chỉ tới được đây khi daemon chạy với --allow-bypass
    includePartialMessages: true,
    disallowedTools: ['AskUserQuestion'],
    tools: t.folder ? TOOLS : [],
    canUseTool: t.canUseTool,
    abortController: t.abortController,
    hooks: {
      PreToolUse: [{
        matcher: 'Read|Glob|Grep|Bash|Edit|Write|NotebookEdit',
        onFailure: 'block', // không lấy được khóa thư mục thì không sửa
        timeout: 86400, // chờ khóa thư mục có thể lâu (nhánh khác đang chờ người dùng duyệt)
        hooks: [async (/** @type {any} */ input, /** @type {any} */ _id, /** @type {{signal: AbortSignal}} */ { signal }) => {
          const d = t.folder ? outsideCwd(input.tool_name, input.tool_input, t.cwd) : null;
          if (d === 'deny') return decide('deny', 'DeskPocket chỉ cho đọc file trong thư mục làm việc.');
          if (LOCK_TOOLS.includes(input.tool_name)) await t.lock?.(signal);
          return d === 'ask' ? decide('ask', 'Lệnh chạm tới đường dẫn ngoài thư mục làm việc.') : {};
        }],
      }],
    },
    ...t.session,
  };
}

/** Prompt dạng AsyncIterable, giữ mở tới khi gọi close(). @param {string} text */
function openPrompt(text) {
  let close = () => {};
  const closed = new Promise((r) => (close = () => r(undefined)));
  async function* gen() {
    yield { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, session_id: '' };
    await closed;
  }
  return { gen: gen(), close };
}

/** ponytail: tối đa 2000 file, bỏ thư mục ẩn và node_modules; đủ cho menu `@`. @param {string} root */
async function listFiles(root, max = 2000) {
  /** @type {string[]} */ const out = [];
  const dirs = [''];
  while (dirs.length && out.length < max) {
    const rel = /** @type {string} */ (dirs.shift());
    let ents;
    try { ents = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    ents.sort((a, b) => a.name.localeCompare(b.name));
    for (const d of ents) {
      if (d.name.startsWith('.') || d.name === 'node_modules') continue;
      const p = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) dirs.push(p); else if (d.isFile()) out.push(p);
    }
  }
  return out.slice(0, max);
}

/**
 * Hỏi tài khoản: một query chưa gửi prompt, không tốn lượt. null: chưa đăng nhập, hoặc không hỏi được.
 * @param {Function} query @returns {Promise<{email: string|null, subscriptionType: string|null}|null>}
 */
export async function probeAccount(query) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  try {
    const q = query({ prompt: (async function* () { await new Promise(() => {}); })(), options: { ...locked(emptyDir()), settingSources: [], tools: [], abortController: ac } });
    const info = await Promise.race([q.accountInfo(), new Promise((_, rej) => ac.signal.addEventListener('abort', () => rej(new Error('hết giờ'))))]);
    const other = info.apiProvider && info.apiProvider !== 'firstParty'; // Bedrock, Vertex…: đăng nhập nằm ngoài Claude Code
    return info.email || other || (info.apiKeySource && info.apiKeySource !== 'none') ? { email: info.email ?? null, subscriptionType: info.subscriptionType ?? null } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    ac.abort();
  }
}

/**
 * @typedef {{id: string, parent: string|null, root: boolean, cwd: string, folder: boolean, cfg: any,
 *   sessionId: string|null, lastUuid: string|null, running: AbortController|null, stopper: AbortController|null, q: any,
 *   release: (() => void)|null, locking: Promise<void>|null, shown: boolean, question: string, used: boolean, first: Card|null,
 *   taken: boolean, ended: boolean, over: Promise<void>|null}} Card
 * `lastUuid`: tin cuối của câu trả lời, null khi Claude chưa thật sự trả lời · `used`: đã có lượt đi tiếp từ card này ·
 * `first` (chỉ card gốc): card chạy câu hỏi gốc · `taken`: CLI đã nhận prompt · `ended`: đã có result
 */

/**
 * @param {{query: Function, emit: (msg: any) => void, allowBypass: boolean, lock?: FolderLock, limiter?: Limiter, settleMs?: number, stopMs?: number}} o
 */
export function createSessions({ query, emit, allowBypass, lock = new FolderLock(), limiter = new Limiter(3), settleMs = 10000, stopMs = 3000 }) {
  /** @type {Map<string, Card>} */ const cards = new Map();
  const decisions = new DecisionQueue();
  const limitState = { sent: 'allowed' }; // giới hạn dùng là của tài khoản: nhớ qua các lượt
  /** @type {Set<string>} */ const used = new Set();
  /** @type {Set<Promise<void>>} */ const overs = new Set(); // lượt chưa thoát hẳn, kể cả của card đã đóng
  let n = 0;
  let gen = 0; // tăng mỗi lần mất kết nối: việc còn đang `await` từ trước đó thì bỏ, không chạy khi không ai xem
  const OK = /** @type {const} */ ({ ok: true });
  const fail = (/** @type {string} */ message) => ({ ok: false, message });
  decisions.onOpen((a) => emit({ t: 'ask', ask: a.ask, card: a.card, kind: a.kind, data: a.data }));

  /** @param {Partial<Card>} f @returns {Card} */
  function add(f) {
    /** @type {Card} */
    const c = { id: 'd' + ++n, parent: null, root: false, cwd: '', folder: false, cfg: null, sessionId: null, lastUuid: null,
      running: null, stopper: null, q: null, release: null, locking: null, shown: false, question: '', used: false, first: null, taken: false, ended: false, over: null, ...f };
    cards.set(c.id, c);
    return c;
  }
  const children = (/** @type {string} */ id) => [...cards.values()].filter((c) => c.parent === id);
  /** Card gốc của một `ask` chưa có card trả lời: lượt chạy nằm ở card con chưa hiện. @param {string} id */
  const runner = (id) => { const e = cards.get(id); return e?.root ? children(id).find((c) => !c.shown) ?? e : e; };
  /** Lượt còn chạy thật, không phải đã xong, đã dừng hay bị hủy mà tiến trình chưa thoát. @param {Card} e */
  const live = (e) => !!e.running && !e.running.signal.aborted && !e.ended && !e.stopper?.signal.aborted;
  /**
   * Trình duyệt thấy `done` ngay khi có result hoặc bấm Dừng, còn tiến trình Claude Code vài giây sau mới thoát hẳn: người dùng gõ tiếp
   * hay Thử lại trong khoảng đó thì chờ, không báo "đang chạy". Quá `settleMs` thì hủy hẳn tiến trình cũ; vẫn không thoát thì
   * `running` còn đó. @param {Card} e
   */
  const exited = async (e) => {
    if (e.running && !live(e) && e.over) {
      await within(e.over, settleMs);
      if (e.running) { e.running.abort(); await within(e.over, settleMs / 5); }
    }
  };
  /**
   * Chờ `e` thoát. Nếu đường đi của `route` (từ `from`) tới tận card gốc thì chờ cả lượt đầu vừa bị dừng: chưa có result thì chưa biết
   * nó đã trả lời dở hay chưa. Trả card, hoặc undefined nếu card không còn; `running` còn đó thì nơi gọi báo lỗi.
   * @param {Card|undefined} e @param {Card|undefined} [from]
   */
  const settled = async (e, from = e) => {
    if (e) await exited(e);
    let c = from;
    while (c && !c.root && !c.lastUuid) c = cards.get(c.parent ?? '');
    const first = c?.first;
    if (first && first !== e && !first.ended) await exited(first);
    return e && cards.get(e.id) === e ? e : undefined;
  };
  /** Tin từ trình duyệt chưa đáng tin: đúng kiểu, đúng danh sách, không thì báo lỗi. @param {any} cfg @param {any} [text] */
  const bad = (cfg, text = '') => typeof text !== 'string' ? 'Câu hỏi phải là chữ.'
    : !cfg || typeof cfg !== 'object' ? 'Thiếu cấu hình.'
    : typeof cfg.mode !== 'string' || !Object.hasOwn(MODES, cfg.mode) ? 'Chế độ quyền không hợp lệ.'
    : cfg.mode === 'bypass' && !allowBypass ? 'Bỏ qua quyền đang bị tắt. Chạy daemon với --allow-bypass để bật.'
    : !MODELS.includes(cfg.model) ? 'Model không hợp lệ.'
    : !EFFORTS.includes(cfg.effort) ? 'Mức suy nghĩ không hợp lệ.'
    : cfg.folder !== null && typeof cfg.folder !== 'string' ? 'Thư mục không hợp lệ.' : null;

  /** @param {Card} e @param {AbortController} ac @param {(m: any) => void} send */
  const permit = (e, ac, send) => async (/** @type {string} */ tool, /** @type {any} */ input, /** @type {any} */ opts) => {
    if (cards.get(e.id) !== e || ac.signal.aborted || e.stopper?.signal.aborted) return DENY; // card đã đóng hoặc đã dừng: không mở thẻ nào
    send({ t: 'update', card: e.id, patch: { status: 'wait' } });
    const ok = await decisions.open(e.id, 'perm', askData(tool, input, e.cwd), opts?.signal);
    // còn quyết định khác đang mở (tool chạy song song) thì card vẫn chờ người dùng
    if (e.running === ac && !ac.signal.aborted && !decisions.has(e.id)) send({ t: 'update', card: e.id, patch: { status: 'working' } });
    return ok === true ? { behavior: 'allow', updatedInput: input } : DENY;
  };

  /** Khóa thư mục giữ tới hết lượt; nhiều hook cùng lượt dùng chung một lần lấy. */
  function lockFolder(/** @type {Card} */ e, /** @type {AbortController} */ ac, /** @type {AbortSignal} */ hookSignal, /** @type {(b: string) => void} */ busy) {
    e.locking ??= (async () => {
      // Dừng (stopper), đóng/mất kết nối (ac) hay SDK hủy hook đều cắt việc chờ khóa, không dựa vào interrupt() của SDK.
      const signal = AbortSignal.any([ac.signal, /** @type {AbortController} */ (e.stopper).signal, hookSignal].filter(Boolean));
      if (signal.aborted) throw aborted();
      /** @type {(() => void)|null} */ let release = null;
      const got = lock.acquire(e.cwd, signal).then((r) => { release = r; });
      got.catch(() => {}); // bị hủy trước khi kịp await bên dưới thì không thành unhandled rejection
      await new Promise((r) => setImmediate(r));
      if (!release && !signal.aborted) { busy(WAIT_FOLDER); await got; busy(THINK); }
      if (e.running !== ac || signal.aborted) { release?.(); throw aborted(); } // lượt đã xong hoặc bị dừng trong lúc chờ
      e.release = release;
    })().catch((err) => { e.locking = null; throw err; });
    return e.locking;
  }

  /**
   * Luật duy nhất chọn session và lời nhắn cho một lượt mới (gõ tiếp và Thử lại): docs/ARCHITECTURE.md mục 5.
   * Đi ngược từ `from` tới "mối nối", card gần nhất mà Claude đã thật sự trả lời (`lastUuid`). Chưa ai đi tiếp từ đó thì resume,
   * có rồi (kể cả card đã đóng, dừng hay lỗi) thì fork ngay sau câu trả lời ấy. Không có mối nối thì session mới.
   * Câu hỏi của các card chưa được trả lời trên đường đi được kèm làm bối cảnh (`withContext`), lấy từ `question` của từng card
   * nên không bao giờ lồng nhau.
   * Đánh dấu mối nối ngay tại đây: không `await` giữa lúc gọi hàm này và lúc gọi `run`.
   * @param {Card|undefined} from @param {string} text @param {Card} [via] card con trên đường đi (Thử lại: chính card đó)
   */
  function route(from, text, via) {
    /** @type {string[]} */ const said = [];
    let c = from;
    for (; c && !c.root; via = c, c = cards.get(c.parent ?? '')) {
      if (c.sessionId && c.lastUuid) {
        const session = c.used ? { resume: c.sessionId, forkSession: true, resumeSessionAt: c.lastUuid } : { resume: c.sessionId };
        c.used = true;
        return { session, text: withContext(said, text) };
      }
      said.unshift(c.question);
    }
    const first = c?.first; // lượt đầu của câu hỏi gốc; nếu nó nằm trên đường đi thì câu gốc đã có trong `said`
    if (first && first !== via && !live(first) && !first.lastUuid) said.unshift(first.question);
    return { session: {}, text: withContext(said, text) };
  }

  /**
   * Chạy một lượt cho card trả lời `e`. Không chờ: kết quả đi qua `emit`. `question` là câu người dùng vừa gõ (cho tiêu đề),
   * còn `text` có thể kèm bối cảnh là các câu trước chưa được trả lời.
   * @param {Card} e @param {{text: string, session: object}} r @param {any} cfg @param {string} question
   */
  function run(e, { text, session }, cfg, question) {
    const ac = new AbortController();
    const stopper = new AbortController();
    Object.assign(e, { running: ac, stopper, cfg, question, sessionId: null, lastUuid: null, used: false, locking: null, taken: false, ended: false });
    const send = (/** @type {any} */ m) => {
      // card đã đóng thì im lặng; đã bấm Dừng cũng vậy, vì stop() đã báo xong. Giới hạn dùng là chuyện chung nên vẫn báo.
      if (m.t === 'status' || (cards.get(e.id) === e && !stopper.signal.aborted)) emit(m);
    };
    const where = () => (e.shown ? e.id : /** @type {string} */ (e.parent)); // ask: card gốc cho tới khi có card trả lời
    const busy = (/** @type {string} */ b) => send({ t: 'update', card: where(), patch: { busy: b } });
    const note = () => {
      if (cfg.mode === 'plan') send({ t: 'log', card: e.id, line: 'Plan mode có ở bản sau' });
      if (Array.isArray(cfg.images) && cfg.images.length) send({ t: 'log', card: e.id, line: 'Ảnh chưa được gửi ở bản này' });
    };
    const tr = createTranslator({ card: e.id, emit: send, question, limitState });
    let waited = false;
    if (e.shown) note();
    const turn = limiter.run(async () => {
      if (waited) busy(THINK);
      const input = openPrompt(text);
      const q = (e.q = query({ prompt: input.gen, options: optionsFor({
        cwd: e.cwd, folder: e.folder, session, abortController: ac, canUseTool: permit(e, ac, send),
        lock: (signal) => lockFolder(e, ac, signal, busy),
      }, cfg) }));
      let gotResult = false;
      try {
        for await (const m of q) {
          if (m.type === 'system' && m.subtype === 'init') e.taken = true;
          if (!e.shown && !stopper.signal.aborted) {
            e.shown = true;
            send({ t: 'child', id: e.id, parent: e.parent, data: { type: 'reply', status: 'working', busy: THINK, title: short(question) } });
            send({ t: 'update', card: e.parent, patch: { status: 'done', busy: null, meta: 'đã trả lời' } });
            note();
          }
          tr.feed(m);
          if (m.type === 'result') {
            gotResult = true;
            Object.assign(e, { ended: true, sessionId: tr.sessionId(), lastUuid: tr.lastUuid() }); // biết ngay đã trả lời hay chưa, không đợi thoát
            try { // không trả lời trong 5 giây thì bỏ usage, để prompt vẫn đóng và lượt nhả chỗ
              const u = stopper.signal.aborted ? null : await within(q.getContextUsage({ detail: 'summary' }), 5000);
              if (u) send({ t: 'usage', card: e.id, context: u.percentage });
            } catch {}
            input.close(); // getContextUsage cần prompt còn mở
          }
        }
        if (!gotResult) throw new Error('Claude Code dừng mà không có kết quả.');
      } catch (err) {
        if (!gotResult) throw err; // SDK ném lỗi ngay sau mỗi result lỗi: result đã báo rồi
      } finally {
        input.close();
      }
    }, ac.signal);
    if (limiter.waiting) { waited = true; busy(WAIT_TURN); } // FIFO: có người chờ thì mình cũng đang chờ
    const over = e.over = turn.catch((err) => {
      if (!ac.signal.aborted) send({ t: 'update', card: where(), patch: { status: 'error', busy: null, error: String(err?.message ?? err).slice(0, 160) } });
    }).finally(() => {
      e.sessionId = tr.sessionId();
      e.lastUuid = tr.lastUuid();
      if (e.running === ac) { e.running = null; e.q = null; }
      e.release?.();
      e.release = null;
      overs.delete(over);
    });
    overs.add(over);
  }

  /** Dừng lượt, trả deny cho quyết định, nhả khóa, xóa khỏi bảng. @param {Card[]} list */
  function drop(list) {
    for (const e of list) {
      cards.delete(e.id);
      decisions.cancelCard(e.id, false);
      e.running?.abort();
    }
    for (const e of list) e.release?.(); // hủy hết người chờ trước, để khóa không chuyển sang lượt sắp bị dừng
  }
  /** @param {string} id @returns {Card[]} */
  const branch = (id) => { const e = cards.get(id); return e ? [e, ...children(id).flatMap((c) => branch(c.id))] : []; };

  return {
    /** @param {{text: string, cfg: any}} m */
    async ask({ text, cfg }) {
      const no = bad(cfg, text), g = gen;
      if (no) return fail(no);
      const r = await resolveFolder(cfg.folder);
      if (g !== gen) return fail(LEFT);
      if (r.error) return fail(r.error);
      // Claude ghi được trong `cwd`, nên cấu hình khóa (configRoot) không được nằm trong đó
      if (r.cwd && inside(runDir(), r.cwd)) return fail('Thư mục này quá rộng, chứa cả chỗ tạm của DeskPocket. Hãy chọn thư mục hẹp hơn.');
      if (r.cwd) used.add(cfg.folder);
      const cwd = r.cwd ?? emptyDir();
      const root = add({ root: true, cwd, folder: !!r.cwd, shown: true });
      emit({ t: 'root', id: root.id, data: { text, status: 'working', busy: THINK } });
      root.first = add({ parent: root.id, cwd, folder: root.folder });
      run(root.first, { text, session: {} }, cfg, text);
      return OK;
    },

    /** @param {{card: string, text: string, cfg: any}} m */
    async prompt({ card, text, cfg }) {
      const no = bad(cfg, text), g = gen;
      if (no) return fail(no);
      const p = await settled(cards.get(card));
      if (g !== gen) return fail(LEFT);
      if (!p) return fail(GONE);
      if (p.running && !p.root) return fail('Card này đang chạy.');
      const r = route(p, text);
      const c = add({ parent: p.id, cwd: p.cwd, folder: p.folder, shown: true });
      emit({ t: 'child', id: c.id, parent: p.id, data: { type: 'reply', status: 'working', busy: THINK, title: short(text) } });
      run(c, r, cfg, text);
      return OK;
    },

    /**
     * Dừng luôn thắng: báo "Đã dừng" ngay, từ đó lượt này im lặng. CLI chưa nhận prompt thì `interrupt()` bị bỏ qua, nên hủy hẳn;
     * nhận rồi thì interrupt (để phần đã trả lời được ghi vào session), quá `stopMs` không có result thì cũng hủy.
     * @param {{card: string}} m
     */
    async stop({ card }) {
      const e = runner(card);
      if (!e) return fail(GONE);
      const ac = e.running;
      if (!ac || !live(e)) return OK; // đã xong hoặc đã dừng
      e.stopper?.abort(); // cắt việc chờ khóa thư mục ngay
      decisions.cancelCard(e.id, false);
      const at = e.shown ? e.id : e.parent;
      emit({ t: 'update', card: at, patch: { status: 'done', busy: null } });
      emit({ t: 'log', card: at, line: '✕ Đã dừng' });
      if (!e.taken) ac.abort();
      else {
        e.q.interrupt().catch(() => ac.abort());
        const t = setTimeout(() => { if (!e.ended) ac.abort(); }, stopMs);
        e.over?.finally(() => clearTimeout(t));
      }
      return OK;
    },

    /**
     * Thử lại: chạy lại đúng câu của lượt lỗi, vào chính card đó, từ trước lượt ấy (`route` tính từ card cha), cùng thư mục;
     * model, chế độ lấy theo `cfg` mới.
     * @param {{card: string, cfg: any}} m
     */
    async retry({ card, cfg }) {
      const no = bad(cfg), g = gen;
      if (no) return fail(no);
      const old = runner(card);
      const e = await settled(old, cards.get(old?.parent ?? ''));
      if (g !== gen) return fail(LEFT);
      if (!e) return fail(GONE);
      if (e.running) return fail('Card này đang chạy.');
      if (children(card).some((c) => c.shown)) return fail('Card này đã có card con nên không chạy lại được. Hãy gõ câu mới.'); // session dưới chân card con sẽ đổi
      if (e.root) return fail('Không có gì để thử lại.');
      emit({ t: 'update', card: e.shown ? e.id : e.parent, patch: { status: 'working', busy: THINK, error: null } });
      run(e, route(cards.get(e.parent ?? ''), e.question, e), cfg, e.question);
      return OK;
    },

    /** @param {{ask: string, value: any}} m */
    async answer({ ask, value }) {
      return decisions.answer(ask, value) ? OK : fail('Quyết định này không còn.');
    },

    /** @param {{card: string}} m */
    async close({ card }) {
      drop(branch(card));
      return OK;
    },

    /** @param {{folder: string|null}} m */
    async files({ folder }) {
      const r = await resolveFolder(folder);
      if (r.error) return fail(r.error);
      emit({ t: 'files', folder, list: r.cwd ? await listFiles(r.cwd) : [] });
      return OK;
    },

    /** Mất kết nối hoặc tab khác chiếm: mọi quyết định trả deny, dừng mọi lượt, nhả mọi khóa, xóa bảng. */
    disconnectAll() {
      gen++;
      decisions.cancelAll(false);
      limitState.sent = 'allowed'; // trang nối lại bắt đầu với limits: null
      drop([...cards.values()]);
    },

    /** Xong khi mọi lượt đã thoát hẳn (gọi sau `disconnectAll`, lúc tắt daemon). */
    idle: async () => { await Promise.all(overs); },

    /** Thư mục đã dùng trong lần chạy này (cho `welcome.folders`). */
    folders: () => [...used],
  };
}
