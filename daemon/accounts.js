// @ts-check
// Tài khoản: mỗi tab của giao diện là một instance Claude Code, và id của tab là tên instance. `claude` là đăng nhập mặc định của máy
// (~/.claude); `claude-<tên>` có thư mục cấu hình ~/.claude-<tên> (CLAUDE_CONFIG_DIR), dùng chung được với terminal. DeskPocket chỉ
// tạo thư mục cho instance mới: không đăng xuất, không xóa, không ghi gì vào instance có sẵn, trừ giờ sửa của các phiên bàn còn cần (daemon/keep.js). Mỗi tab một `createSessions`, dùng chung
// khóa thư mục và giới hạn lượt chạy: đó là giới hạn của máy. Plan: docs/plans/2026-12-23-instance-claude.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApart } from './apart.js';
import { createSessions, probeAccount, cleanEnv, FALLBACK } from './sessions.js';
import { FolderLock, Limiter } from './queue.js';
import { createBlobs } from './blobs.js';
import { createShots } from './shots.js';
import { createStore } from './store.js';
import { createSaved } from './saved.js';
import { folderCommand, reveal } from './made.js';
import { goodId, WIN } from './paths.js';
import { fixedEmpty, runDir } from './rundir.js';
import { createPlugins } from './plugins.js';
import { readServers, createTrust } from './mcp.js';
import { createTerminal } from './terminal.js';
import { keepSessions } from './keep.js';
import { askUsage, fromUsage, measured, rated } from './limits.js';

export { FALLBACK, goodId };
export const COLORS = ['peri', 'mint', 'butter', 'peach', 'rose'];
const MAX = 8;
const KINDS = /** @type {Record<string, string>} */ ({ claude: '--claudeai', console: '--console' });
const NOT_HERE = 'Tab này không còn.';
const BUSY = 'Tab này còn card đang chạy. Hãy dừng trước.';
const KEPT = /^(?:desk|closed)-[^.]+\.json(?:$|\.(?:hong|moi)-)/; // bản lưu của mọi tab, kể cả tab đang đóng và bản để riêng vì hỏng (daemon/store.js)
const NO_LOGIN = 'Đăng nhập chưa xong. Hãy thử lại.';

/** @param {any[]} raw kết quả `supportedModels()` @returns {{id: string, name: string}[]} */
export function modelList(raw) {
  const list = (Array.isArray(raw) ? raw : []).filter((m) => typeof m?.value === 'string' && m.value !== 'default' && !m.value.startsWith('claude-')).map((m) => {
    const name = String(m.displayName || m.value), v = /^claude-[a-z]+-(\d+)(?:-(\d{1,2}))?$/.exec(m.resolvedModel ?? '');
    return { id: m.value, name: /\d/.test(name) || !v ? name : `${name} ${v[1]}${v[2] ? '.' + v[2] : ''}` }; // chưa đăng nhập thì tên không kèm số bản
  });
  return list.length ? list : FALLBACK;
}

/**
 * Env cho Claude Code của instance `id`. `claude`: **không** có CLAUDE_CONFIG_DIR (đặt cả về ~/.claude cũng làm mất đăng nhập), kể cả
 * khi chính daemon được chạy với biến đó: không thì tab `claude` thành một instance khác mà giao diện không biết. Instance khác: bỏ mọi biến đăng nhập của máy, không thì khóa của máy lọt sang mọi tab.
 * @param {string} id @param {string} home thư mục nhà @param {Record<string, string|undefined>} env
 */
export function envFor(id, home, env) {
  const drop = (/** @type {(k: string) => boolean} */ f) => Object.fromEntries(Object.entries(env).filter(([k]) => !f(WIN ? k.toUpperCase() : k))); // Windows không phân biệt hoa thường ở tên biến
  if (id === 'claude') return drop((k) => k === 'CLAUDE_CONFIG_DIR');
  const login = (/** @type {string} */ k) => k === 'CLAUDE_CONFIG_DIR' || k === 'ANTHROPIC_API_KEY' || k === 'ANTHROPIC_AUTH_TOKEN' || k === 'CLAUDE_CODE_OAUTH_TOKEN' || (k.startsWith('CLAUDE_CODE_USE_') && k !== 'CLAUDE_CODE_USE_POWERSHELL_TOOL');
  return { ...drop(login), CLAUDE_CONFIG_DIR: path.join(home, '.' + id) };
}

/** File cấu hình của instance `id`, nơi `claude mcp add --scope user` ghi. @param {string} id @param {string} home */
const configOf = (id, home) => id === 'claude' ? path.join(home, '.claude.json') : path.join(home, '.' + id, '.claude.json');

const goodName = (/** @type {any} */ v) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 24;
/** Tên tab lúc mới mở: phần sau `claude-`, viết hoa chữ đầu. @param {string} id */
const firstName = (id) => id === 'claude' ? 'Cá nhân' : (id[7].toUpperCase() + id.slice(8)).slice(0, 24);

/**
 * @typedef {{id: string, name: string, color: string, auth: boolean|null, email: string|null, plan: string|null, models: {id: string, name: string}[],
 *   limits: import('./limits.js').Limits|null, asked: number, login: string|null, error: string|null, at: number, seq: number, probing: Promise<void>|null, child: any, query: Function, sessions: ReturnType<typeof createSessions>, saved: ReturnType<typeof createSaved>, store: ReturnType<ReturnType<typeof createBlobs>['of']>}} Acct
 * `auth` null: chưa hỏi xong lần đầu · `limits`: mức dùng gói, null khi chưa biết; chỉ ở RAM · `asked`: lần hỏi mức dùng gần nhất · `login`: đang chờ đăng nhập trên trình duyệt · `at`: lần hỏi Claude Code gần nhất, `probing`: lần hỏi đang chạy · `child`: tiến trình `claude auth login`
 */

/**
 * @param {{dir?: string, home?: string, query: Function, emit: (msg: any) => void, spawn: Function, claude: string, loginMs?: number, gapMs?: number, [k: string]: any}} o
 * `home`: thư mục nhà, nơi có các instance (test truyền thư mục giả) · `dir`: nơi cất danh sách tab, mặc định `<home>/.deskpocket` ·
 * `claude`: file chạy Claude Code đi kèm SDK · `gapMs`: giữa hai lần hỏi mức dùng sau lượt của một tài khoản · `blobOpts`, `saveOpts`, `termOpts`, `plugOpts`, `keepOpts`: cho `createBlobs`, `createSaved`, `createTerminal`, `createPlugins`, `keepSessions` (test) · phần còn lại chuyển cho `createSessions` (test)
 */
export function createAccounts({ home = os.homedir(), dir = path.join(home, '.deskpocket'), query, emit, spawn, claude, loginMs = 600000, gapMs = 60000, blobOpts, saveOpts, termOpts, plugOpts, keepOpts, ...rest }) {
  const file = path.join(dir, 'accounts.json');
  const lock = new FolderLock(), limiter = new Limiter(3), apart = createApart({ home }), blobs = createBlobs(blobOpts), shots = createShots(), desks = createStore(dir), trust = createTrust(desks); // trần của kho file tính chung mọi tab · `desks`: bản lưu các bàn, cạnh accounts.json
  apart.mend(); // trước mọi card
  /** @type {Promise<any>} */ let tidying = apart.resume(); // xóa, liệt kê bản riêng: lần lượt từng việc. Windows không xóa được thư mục mà một lệnh `git` khác đang đứng ở đó
  const inTurn = (/** @type {() => Promise<any>} */ f) => tidying = tidying.then(f, f);
  /** @type {Map<string, Acct>} */ const accts = new Map();
  const OK = /** @type {const} */ ({ ok: true }), few = (/** @type {string[]} */ l) => ({ files: l.slice(0, 5), more: Math.max(0, l.length - 5) });
  const fail = (/** @type {string} */ message) => ({ ok: false, message });
  /** @type {Map<string, Promise<void>>} */ const closing = new Map(); // tab vừa đóng còn đang ghi: mở lại thì chờ, để đọc đúng bản cuối
  let sent = '';
  const OFF = { cmd: false, mcp: false };
  /** @type {null|{cmd: boolean, mcp: boolean}} */ let auto = null; // công tắc tự cho phép, chung mọi tab, mọi trang: chỉ ở RAM. null: chưa trang nào nói từ lúc bàn không có ai, nghĩa là tắt, và trang vừa vào sẽ nói
  let linked = false; // công tắc "Kết nối": bật thì việc chạy tiếp cả khi không còn trang nào.

  /** @param {{id: string, name: string, color: string}} row @returns {Acct} */
  function open({ id, name, color }) {
    const store = blobs.of(id), saved = createSaved({ store: desks, key: 'desk-' + id, ...saveOpts });
    const q = (/** @type {any} */ a) => query({ ...a, options: { ...a.options, env: envFor(id, home, a.options.env) } }); // chỗ duy nhất gắn tài khoản
    const user = path.join(home, id === 'claude' ? '.claude' : '.' + id), own = { env: { ...envFor(id, home, cleanEnv(process.env)), HOME: home, USERPROFILE: home }, claude }; // `own`: chạy Claude Code của tab ngoài các lượt
    const plugins = createPlugins({ ...own, user, cwd: () => fixedEmpty(path.join(dir, 'empty')) ?? path.join(runDir(), 'empty'), ...plugOpts });
    plugins.ready(); // hỏi sẵn, để lượt đầu khỏi chờ
    /** @type {Acct} */
    const a = { id, name, color, auth: null, email: null, plan: null, models: FALLBACK, limits: null, asked: 0, login: null, error: null, at: 0, seq: 0, probing: null, child: null, query: q, store, saved,
      sessions: createSessions({ apart, tidy, ...rest, query: q, emit: (m) => emit({ ...m, acct: id }), spawn, lock, limiter, prefix: id === 'claude' ? '' : id + '-', own: dir, empty: () => fixedEmpty(path.join(dir, 'empty')), blobs: store, shots, saved, models: () => a.models, measure: (/** @type {any} */ q) => Date.now() - a.asked < gapMs ? Promise.resolve() : measure(a, q), rated: (/** @type {any} */ info) => heard(a, rated(a.limits, info, Date.now())), mcp: (/** @type {string|null} */ cwd) => readServers(configOf(id, home), cwd, home), trust, auto: () => auto ?? OFF, user, plugins,
        terminal: createTerminal({ ...own, ...termOpts }) }) };
    accts.set(id, a);
    return a;
  }

  /**
   * Instance `id` có dùng được không: `claude` thì luôn được (không đụng tới đường dẫn nào); còn lại ~/.<id> phải là thư mục thật nằm
   * ngay trong thư mục nhà. Symlink thì không: nó có thể trỏ ra ngoài. `make`: chưa có thì tạo, chỉ chủ máy đọc được; mkdir không
   * đi theo symlink và không đụng tới thứ có sẵn. @param {string} id
   */
  function usable(id, make = false) {
    if (id === 'claude') return true;
    const d = path.join(home, '.' + id);
    try { if (make) fs.mkdirSync(d, { mode: 0o700 }); } catch { /* có sẵn, hoặc không tạo được: dòng dưới trả lời */ }
    try { return fs.lstatSync(d).isDirectory(); } catch { return false; }
  }

  function load() {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700); // chỉ chủ máy đọc được, kể cả khi nó có sẵn với quyền rộng hơn
    /** @type {any[]} */ let rows = [];
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(j?.list)) throw new Error('thiếu list');
      rows = j.version === 1 ? j.list.filter((/** @type {any} */ r) => r?.id === 'main').map((/** @type {any} */ r) => ({ ...r, id: 'claude' })) : j.list; // bản 1: chỉ `main` còn nghĩa
    } catch (e) {
      if (fs.existsSync(file)) { // hỏng: để dành cho người dùng xem, bắt đầu lại
        const kept = `${file}.hong-${Date.now()}`;
        fs.renameSync(file, kept);
        console.error(`accounts.json hỏng (${/** @type {any} */ (e).message}), đã đổi tên thành ${kept}. Bắt đầu lại với một tài khoản.`);
      }
    }
    // instance đã bị xóa khỏi đĩa (hoặc thành symlink) thì tab của nó cũng thôi: không tạo lại thứ người dùng đã xóa
    for (const r of rows) if (r && goodId(r.id) && goodName(r.name) && COLORS.includes(r.color) && !accts.has(r.id) && accts.size < MAX && usable(r.id)) open({ id: r.id, name: r.name.trim(), color: r.color });
    if (!accts.size) open({ id: 'claude', name: firstName('claude'), color: 'peri' });
  }

  function save() {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 2, list: [...accts.values()].map(({ id, name, color }) => ({ id, name, color })) }, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  const list = () => [...accts.values()].map((a) => ({ id: a.id, name: a.name, color: a.color, main: a.id === 'claude', agent: fs.existsSync(claude), auth: a.auth, email: a.email, plan: a.plan,
    models: a.models, folders: a.sessions.folders(), limits: a.limits, login: a.login, error: a.error }));
  /** Gửi cả danh sách, nếu khác lần gửi trước. */
  function publish() {
    const l = list(), key = JSON.stringify(l);
    if (key === sent) return;
    sent = key;
    emit({ t: 'accounts', list: l });
  }

  /** Bản chụp bàn của `a` cho trang `to` (không nói: mọi trang). Chụp và phát trong một nhịp, nên tin tới sau nối đúng vào nó. @param {Acct} a @param {string} [to] */
  const play = (a, to) => a.saved.ready.then(() => {
    if (accts.get(a.id) === a) for (const m of [...a.saved.play(a.sessions.codeOf), ...a.sessions.now()]) emit({ ...m, acct: a.id, ...(to && { to }) });
    publish(); // bản lưu đọc xong thì mới biết các thư mục gần đây
  });

  /** Phiên mà bàn của `a` còn cần thì không để Claude Code dọn (daemon/keep.js). Không bao giờ ném: hỏng thì daemon vẫn chạy. @param {Acct} a */
  const keep = (a) => a.saved.ready.then(() => keepSessions(path.join(home, '.' + a.id), a.saved.sessions(), keepOpts)).catch((e) => console.error(`Không giữ được phiên của tab ${a.id}:`, e));

  /** @param {Acct} a @param {Acct['limits']} l */
  function heard(a, l) {
    if (l === a.limits || accts.get(a.id) !== a) return;
    a.limits = l;
    publish();
  }
  /** Hỏi mức dùng của `a` qua `q` đang mở. `after`: chờ tới khi biết `q` là của tài khoản nào; trả false thì bỏ. @param {Acct} a @param {any} q @param {Promise<boolean>} [after] */
  async function measure(a, q, after) {
    const from = a.asked = Date.now(), l = fromUsage(await askUsage(q), from);
    if (await (after ?? true) && l && !(a.limits && a.limits.at > from)) heard(a, measured(a.limits, l)); // trong lúc hỏi đã có tin mới hơn (vừa bị từ chối): giữ tin đó
  }

  /** Hỏi Claude Code về tài khoản này. Lần hỏi sau thắng lần trước; không hỏi được thì giữ điều đã biết. @param {Acct} a */
  function probe(a) {
    const n = ++a.seq;
    return a.probing = (async () => {
      /** @type {(ok: boolean) => void} */ let known = () => {};
      const after = /** @type {Promise<boolean>} */ (new Promise((ok) => { known = ok; }));
      const r = await probeAccount(a.query, (q) => measure(a, q, after)), mine = n === a.seq && accts.get(a.id) === a;
      known(mine); // mức dùng được ghi sau khi đoạn dưới chạy xong
      if (!mine) return;
      a.at = Date.now();
      if (r && (r.account?.email ?? null) !== a.email) a.limits = null; // số của tài khoản cũ
      if (r) Object.assign(a, { auth: !!r.account, email: r.account?.email ?? null, plan: r.account?.plan ?? null, models: modelList(r.models) });
      else if (a.auth === null) a.auth = false;
      publish();
    })();
  }

  /** Chạy `claude auth …` của tài khoản `a`. Không đọc, không ghi log thứ nó in ra: trong đó có địa chỉ đăng nhập. @param {Acct} a @param {string[]} args */
  function claudeAuth(a, args) {
    const child = spawn(claude, ['auth', ...args], { env: envFor(a.id, home, cleanEnv(process.env)), stdio: ['pipe', 'pipe', 'pipe'] }); // stdin để mở: đóng thì nó thoát
    child.stdout?.resume();
    child.stderr?.resume();
    /** @type {Promise<number|null>} */
    const done = new Promise((r) => { child.once('error', () => r(null)); child.once('exit', (/** @type {number|null} */ code) => r(code)); });
    return { child, done };
  }

  /** @param {Acct} a */
  function stopLogin(a) {
    const c = a.child;
    a.child = null;
    a.login = null;
    c?.kill('SIGTERM');
  }

  /** Card nào đang dùng bản riêng ở `dir`, trong các tab đang mở: `desk` trên bàn, `closed` là số mục "Đã đóng". @param {string} dir */
  const usersOf = (dir) => { const l = [...accts.values()]; return { desk: l.flatMap((a) => a.sessions.inDir(dir).map((/** @type {any} */ e) => ({ acct: a.id, id: e.id, title: e.title }))), closed: l.reduce((n, a) => n + a.saved.closedIn(dir), 0) }; };
  /** Chữ của mọi bản lưu trên đĩa, trừ tab trong `skip`; null khi có file không đọc được: khi đó không biết chắc bản riêng nào hết card. @param {(id: string) => boolean} [skip] */
  async function records(skip = () => false) {
    try {
      const out = [];
      for (const f of await fs.promises.readdir(dir)) if (KEPT.test(f) && !skip(f.replace(/^\w+-/, '').replace(/\.json$/, ''))) { const s = await fs.promises.readFile(path.join(dir, f), 'utf8'); JSON.parse(s); out.push(s); }
      return out;
    } catch (e) { return null; }
  }
  /** Giữ `dir` cho việc xóa: false khi còn card đang làm ở đó, ở tab nào cũng vậy, hay có ai đang giữ thư mục. @param {string} dir @param {(free: () => void) => void} hold */
  async function vacant(dir, hold) {
    if (!(await Promise.all([...accts.values()].map((a) => a.sessions.vacate(dir)))).every(Boolean)) return false;
    const ac = new AbortController(), free = await lock.acquireTree([dir], ac.signal, () => ac.abort()).catch(() => null);
    if (free) hold(free);
    return !!free;
  }
  /** Tự xóa những bản riêng không còn card nào, ở tab nào cũng vậy, mà chưa ai đụng vào. */
  const tidy = () => inTurn(async () => {
    const free = (/** @type {string} */ own) => { const u = usersOf(apart.dirOf(own)); return !u.desk.length && !u.closed && ![...accts.values()].some((a) => a.sessions.making()); };
    if (!apart.spare().length) return;
    await Promise.all([...accts.values()].map((a) => a.saved.ready));
    const l = apart.spare().filter(free);
    if (!l.length) return;
    await Promise.all([...accts.values()].map((a) => a.saved.flush()));
    const texts = await records();
    let did = false;
    for (const own of texts ? l : []) if (!texts?.some((s) => s.includes(own))) {
      let give = () => {};
      const r = await apart.drop(own, { auto: true, ready: async (d) => free(own) && await vacant(d, (f) => { give = f; }) }).finally(() => give());
      if ('did' in r && r.did) did = true;
    }
    if (did) emit({ t: 'owns' });
  }).catch((e) => console.error('Không tự dọn được bản riêng:', e));

  /** @param {(a: Acct, m: any) => any} f */
  const on = (f) => async (/** @type {any} */ m) => {
    const a = accts.get(m.acct);
    return a ? f(a, m) : fail(NOT_HERE);
  };

  const handle = {
    /** Tự cho phép lệnh (`cmd`), công cụ MCP (`mcp`); chỉ đúng `true` mới là bật. */
    auto: async (/** @type {any} */ { cmd, mcp, by }) => { auto = { cmd: cmd === true, mcp: mcp === true }; emit({ t: 'auto', ...auto, ...(by && { by }) }); for (const a of accts.values()) a.sessions.recheck(); return OK; },
    /** Mở tab cho instance `inst`; chưa có trên đĩa thì tạo thư mục của nó. */
    'acct-add': async (/** @type {any} */ { inst: id }) => {
      if (!goodId(id)) return fail('Tên instance chỉ gồm chữ thường không dấu, số và dấu gạch nối, tối đa 40 ký tự.');
      await closing.get(id);
      if (accts.has(id)) return fail('Instance này đang mở ở một tab.');
      if (accts.size >= MAX) return fail(`Tối đa ${MAX} tab.`);
      if (!usable(id, true)) return fail(`Không dùng được ~/.${id}: phải là một thư mục thật trong thư mục nhà.`);
      const taken = new Set([...accts.values()].map((a) => a.color));
      const a = open({ id, name: firstName(id), color: COLORS.find((c) => !taken.has(c)) ?? COLORS[accts.size % COLORS.length] });
      save();
      publish();
      play(a);
      probe(a);
      keep(a); // tab từng đóng mở lại: bàn cũ còn trên đĩa
      return { ok: true, id };
    },
    /**
     * Các instance có trên đĩa mà chưa mở thành tab. Công cụ khác cũng đặt thư mục kiểu ~/.claude-<tên>: chỉ liệt kê thư mục Claude Code
     * đã dùng (có .claude.json hoặc projects). ponytail: instance mới tạo mà chưa chạy lần nào thì không hiện, gõ tên vẫn mở được.
     */
    'acct-list': async () => {
      /** @type {string[]} */ let found = [];
      try { // Dirent không đi theo symlink: symlink không phải thư mục
        found = fs.readdirSync(home, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name[0] === '.').map((d) => d.name.slice(1)).filter((id) => id !== 'claude' && goodId(id)
          && ['.claude.json', 'projects'].some((f) => fs.existsSync(path.join(home, '.' + id, f)))).sort();
      } catch { /* không đọc được thư mục nhà: chỉ còn `claude` */ }
      return { ok: true, list: ['claude', ...found].filter((id) => !accts.has(id)) };
    },
    'acct-set': on((a, { name, color }) => {
      if (!goodName(name)) return fail('Tên phải có từ 1 đến 24 ký tự.');
      if (!COLORS.includes(color)) return fail('Màu không hợp lệ.');
      Object.assign(a, { name: name.trim(), color });
      save();
      publish();
      return OK;
    }),
    'acct-login': on((a, { kind }) => {
      if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) return fail('Cách đăng nhập không hợp lệ.');
      if (a.login) return fail('Tab này đang chờ đăng nhập trên trình duyệt.');
      if (a.auth === true) return fail('Tab này đã đăng nhập.');
      const { child, done } = claudeAuth(a, ['login', KINDS[kind]]);
      Object.assign(a, { child, login: kind, error: null });
      const timer = setTimeout(() => child.kill('SIGTERM'), loginMs); // bỏ dở (đóng cửa sổ đăng nhập): không chờ mãi
      done.then(async (code) => {
        clearTimeout(timer);
        if (a.child !== child) return; // đã hủy
        a.child = null;
        a.login = null;
        // máy bận thì lần hỏi đầu có thể hỏng: hỏi thêm một lần, vẫn chưa thấy đăng nhập thì nói ra, không lặng lẽ về "chưa đăng nhập"
        for (let i = 0; code === 0 && i < 2 && a.auth !== true && !a.login && accts.get(a.id) === a; i++) await probe(a);
        if (a.auth === true || a.login || accts.get(a.id) !== a) return;
        a.error = NO_LOGIN;
        publish();
      });
      publish();
      return OK;
    }),
    'acct-cancel': on((a) => { stopLogin(a); publish(); return OK; }),
    /** Đóng tab. Đăng nhập và mọi thứ của instance trên đĩa giữ nguyên: mở lại được bằng acct-add. */
    'acct-remove': on(async (a) => {
      if (accts.size < 2) return fail('Đây là tab cuối cùng nên chưa đóng được.');
      if (a.sessions.busy()) return fail(BUSY);
      stopLogin(a);
      a.sessions.dispose();
      a.store.clear();
      shots.drop(a.saved.shots());
      accts.delete(a.id); // từ đây lần hỏi đang chạy không ghi gì nữa
      save();
      publish();
      const wrote = a.saved.stop(); // file của bàn ở lại trên đĩa
      closing.set(a.id, wrote);
      await wrote;
      return OK;
    }),
    'acct-check': on((a) => { probe(a); return OK; }),
    /** Mọi bản riêng của máy, và ai đang dùng. */
    'own-list': () => inTurn(async () => {
      await Promise.all([...accts.values()].map((a) => a.saved.ready));
      const rows = await apart.list(), away = rows.length ? await records((id) => accts.has(id)) : [];
      return { ok: true, list: rows.map(({ nested, ...r }) => ({ ...r, nested: few(nested), ...usersOf(apart.dirOf(r.own)), away: !away || away.some((s) => s.includes(r.own)) })) };
    }),
    /** Xóa bản riêng `own`. `seen`: mã của danh sách file sẽ mất mà trang đã hiện. */
    'own-drop': (/** @type {any} */ { own, seen }) => inTurn(async () => {
      let give = () => {};
      const r = await apart.drop(own, { seen, ready: (d) => vacant(d, (f) => { give = f; }) }).finally(() => give());
      if (!('code' in r) || !['apart-gone', 'apart-aside'].includes(r.code)) { const d = apart.dirOf(own); for (const a of accts.values()) a.sessions.lock(d); if (!('code' in r) || r.code === 'apart-rest') publish(); } // cả khi bị từ chối: trang dựng bàn đúng lúc đang xét thì chưa biết card đã xóa dở từ trước
      emit({ t: 'owns' }); // cả khi bị từ chối: danh sách mà trang đang hiện có thể đã cũ
      return 'code' in r ? { ok: false, message: r.code, code: r.code, files: few(r.files) } : { ok: true, ...(r.kept && { id: r.kept }), ...(r.also && { also: r.also }) };
    }),
    /** Xóa chỗ giữ bản cũ của `own`. `times`, `size`: như trang đã hiện. */
    'own-clear': (/** @type {any} */ { own, times, size }) => inTurn(async () => {
      const r = await apart.clear(own, { times, size });
      if (!('code' in r)) for (const a of accts.values()) a.sessions.unshelve(r.at);
      emit({ t: 'owns' });
      return 'code' in r ? { ok: false, message: r.code, code: r.code, files: few(r.files) } : OK;
    }),
    /** Mở bản riêng, hay chỗ giữ bản cũ của nó (`old`), trong trình quản lý file. */
    'own-reveal': async (/** @type {any} */ { own, old }) => {
      const at = apart.place(own, old === true), no = (/** @type {string} */ code) => ({ ok: false, message: code, code });
      if (!at) return no('apart-gone');
      return await reveal(spawn, folderCommand(at)) ? OK : no('made-open');
    },
  };

  load();
  save();
  tidy();

  return {
    list,
    /** @param {any} id */
    of: (id) => accts.get(id)?.sessions,
    /** Tab đầu danh sách: nơi chạy các tin không thuộc tab nào (`files`, `dirs`). */
    first: () => [...accts.values()][0].sessions,
    handle,
    /** Kho file đính kèm của tab `id`; tab không có thì undefined. @param {any} id */
    blobs: (id) => accts.get(id)?.store,
    /** Ảnh gốc do công cụ trả về, undefined khi không còn. @param {string} id */
    shot: (id) => shots.get(id),
    /** File `path` mà card `card` đã tạo hay sửa, mở sẵn để đọc; null khi không được xem. Id card không trùng giữa các tab. @param {string} card @param {string} path */
    made(card, path) { for (const a of accts.values()) { const f = a.sessions.made(card, path); if (f) return f; } return null; },
    /** Hỏi lại các tài khoản có lần hỏi gần nhất cũ hơn `maxAgeMs`, hoặc đang chưa đăng nhập (có thể vừa đăng nhập ở terminal). */
    refresh: (maxAgeMs = 0) => Promise.all([...accts.values()].filter((a) => a.auth === false || Date.now() - a.at >= maxAgeMs).map(probe)),
    /** Trang `to` vừa vào: bản chụp mọi bàn, chỉ cho nó. @param {string} [to] */
    play: (to) => Promise.all([...accts.values()].map((a) => play(a, to))),
    /** `keep` cho mọi tab đang mở. */
    keep: () => Promise.all([...accts.values()].map(keep)),
    /** Công tắc tự cho phép, null khi chưa trang nào nói. */
    auto: () => auto,
    /** @param {boolean} on @param {boolean} [alone] không còn trang nào: tắt Kết nối mà trang cuối cùng vừa rời trong lúc đó, thì việc đang chạy cũng phải dừng như khi nó rời sau */
    link(on, alone = false) { linked = on; if (alone) this.left(); },
    /** Trang cuối cùng vừa rời. Tự cho phép luôn về tắt; việc đang chạy thì theo công tắc Kết nối: bật thì chạy tiếp và quyết định chờ, không có trần giờ. */
    left() { if (linked) auto = null; else this.disconnectAll(); },
    /** Dừng và giữ mọi thứ: không còn ai xem, hoặc daemon sắp tắt. */
    disconnectAll() { auto = null; for (const a of accts.values()) a.sessions.disconnectAll(); },
    /** Xong khi mọi lượt đã thoát hẳn và mọi bàn đã nằm trên đĩa. */
    idle: async () => { await Promise.all([...accts.values()].map(async (a) => { await a.sessions.idle(); await a.saved.flush(); })); await tidying; },
    /** Bản riêng đang tạo dở thì dừng và gỡ; `idle` chờ nó. Đang xóa một bản riêng thì `idle` cũng chờ, còn `shutdown` chỉ chờ 4 giây: quá thì `git worktree remove` chạy tiếp một mình, lần mở sau thấy nó ở sổ và làm nốt. Không giết: dừng giữa chừng chỉ để lại một bản xóa dở. */
    stopCopies() { apart.stop(); },
    stopLogins() { for (const a of accts.values()) stopLogin(a); },
  };
}
