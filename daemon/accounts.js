// @ts-check
// Tài khoản: mỗi tab của giao diện là một tài khoản Claude với đăng nhập riêng. Tài khoản `main` dùng đăng nhập Claude Code sẵn có của
// máy; mỗi tài khoản khác có một thư mục cấu hình Claude Code riêng (CLAUDE_CONFIG_DIR). Mỗi tài khoản một `createSessions`,
// dùng chung khóa thư mục và giới hạn lượt chạy: đó là giới hạn của máy. Plan: docs/plans/2026-12-23-tai-khoan.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createSessions, probeAccount, cleanEnv, FALLBACK } from './sessions.js';
import { FolderLock, Limiter } from './queue.js';

export { FALLBACK };
export const COLORS = ['peri', 'mint', 'butter', 'peach', 'rose'];
const ID = /^a[0-9a-f]{8}$/; // id thành đường dẫn: chỉ nhận đúng dạng này, kể cả khi đọc từ file
const MAX = 8;
const KINDS = /** @type {Record<string, string>} */ ({ claude: '--claudeai', console: '--console' });
const NOT_HERE = 'Tab này không còn.';
const IS_MAIN = 'Tab này dùng đăng nhập Claude Code của máy.';
const BUSY = 'Tab này còn card đang chạy. Hãy dừng trước.';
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
 * Env cho Claude Code của tài khoản `id`. `main`: nguyên vẹn, và **không** đặt CLAUDE_CONFIG_DIR (đặt cả về ~/.claude cũng làm mất
 * đăng nhập). Tài khoản khác: bỏ mọi biến đăng nhập của máy, không thì khóa của máy lọt sang mọi tab.
 * @param {string} id @param {string} dir thư mục dữ liệu của DeskPocket @param {Record<string, string|undefined>} env
 */
export function envFor(id, dir, env) {
  if (id === 'main') return env;
  const login = (/** @type {string} */ k) => k === 'ANTHROPIC_API_KEY' || k === 'ANTHROPIC_AUTH_TOKEN' || k === 'CLAUDE_CODE_OAUTH_TOKEN' || k.startsWith('CLAUDE_CODE_USE_');
  return { ...Object.fromEntries(Object.entries(env).filter(([k]) => !login(k))), CLAUDE_CONFIG_DIR: path.join(dir, 'accounts', id) };
}

const goodName = (/** @type {any} */ v) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 24;
const goodId = (/** @type {any} */ v) => v === 'main' || (typeof v === 'string' && ID.test(v));

/**
 * @typedef {{id: string, name: string, color: string, auth: boolean|null, email: string|null, plan: string|null, models: {id: string, name: string}[],
 *   login: string|null, error: string|null, at: number, seq: number, probing: Promise<void>|null, child: any, query: Function, sessions: ReturnType<typeof createSessions>}} Acct
 * `auth` null: chưa hỏi xong lần đầu · `login`: đang chờ đăng nhập trên trình duyệt · `at`: lần hỏi Claude Code gần nhất, `probing`: lần hỏi đang chạy · `child`: tiến trình `claude auth login`
 */

/**
 * @param {{dir: string, query: Function, emit: (msg: any) => void, allowBypass: boolean, spawn: Function, claude: string, loginMs?: number, [k: string]: any}} o
 * `dir`: ~/.deskpocket · `claude`: file chạy Claude Code đi kèm SDK · phần còn lại chuyển cho `createSessions` (test)
 */
export function createAccounts({ dir, query, emit, allowBypass, spawn, claude, loginMs = 600000, ...rest }) {
  const file = path.join(dir, 'accounts.json'), home = (/** @type {string} */ id) => path.join(dir, 'accounts', id);
  const lock = new FolderLock(), limiter = new Limiter(3);
  /** @type {Map<string, Acct>} */ const accts = new Map();
  const OK = /** @type {const} */ ({ ok: true });
  const fail = (/** @type {string} */ message) => ({ ok: false, message });
  let sent = '';

  /** @param {{id: string, name: string, color: string}} row @returns {Acct} */
  function open({ id, name, color }) {
    const q = (/** @type {any} */ a) => query({ ...a, options: { ...a.options, env: envFor(id, dir, a.options.env) } }); // chỗ duy nhất gắn tài khoản
    /** @type {Acct} */
    const a = { id, name, color, auth: null, email: null, plan: null, models: FALLBACK, login: null, error: null, at: 0, seq: 0, probing: null, child: null, query: q,
      sessions: createSessions({ ...rest, query: q, emit: (m) => emit({ ...m, acct: id }), allowBypass, lock, limiter, prefix: id === 'main' ? '' : id + '-', models: () => a.models }) };
    if (id !== 'main') own(home(id));
    accts.set(id, a);
    return a;
  }

  /** Thư mục chỉ chủ máy đọc được, kể cả khi nó có sẵn với quyền rộng hơn. @param {string} d */
  function own(d) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.chmodSync(d, 0o700); }

  function load() {
    own(dir);
    own(path.join(dir, 'accounts'));
    /** @type {any[]} */ let rows = [];
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(j?.list)) throw new Error('thiếu list');
      rows = j.list;
    } catch (e) {
      if (fs.existsSync(file)) { // hỏng: để dành cho người dùng xem, bắt đầu lại
        const kept = `${file}.hong-${Date.now()}`;
        fs.renameSync(file, kept);
        console.error(`accounts.json hỏng (${/** @type {any} */ (e).message}), đã đổi tên thành ${kept}. Bắt đầu lại với một tài khoản.`);
      }
    }
    const good = rows.filter((r) => r && goodId(r.id) && goodName(r.name) && COLORS.includes(r.color));
    const main = good.find((r) => r.id === 'main') ?? { id: 'main', name: 'Cá nhân', color: 'peri' };
    for (const r of [main, ...good.filter((r) => r.id !== 'main')]) if (!accts.has(r.id) && accts.size < MAX) open({ id: r.id, name: r.name.trim(), color: r.color });
  }

  function save() {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, list: [...accts.values()].map(({ id, name, color }) => ({ id, name, color })) }, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  const list = () => [...accts.values()].map((a) => ({ id: a.id, name: a.name, color: a.color, main: a.id === 'main', auth: a.auth, email: a.email, plan: a.plan,
    models: a.models, folders: a.sessions.folders(), login: a.login, error: a.error }));
  /** Gửi cả danh sách, nếu khác lần gửi trước. */
  function publish() {
    const l = list(), key = JSON.stringify(l);
    if (key === sent) return;
    sent = key;
    emit({ t: 'accounts', list: l });
  }

  /** Hỏi Claude Code về tài khoản này. Lần hỏi sau thắng lần trước; không hỏi được thì giữ điều đã biết. @param {Acct} a */
  function probe(a) {
    const n = ++a.seq;
    return a.probing = (async () => {
      const r = await probeAccount(a.query);
      if (n !== a.seq || accts.get(a.id) !== a) return;
      a.at = Date.now();
      if (r) Object.assign(a, { auth: !!r.account, email: r.account?.email ?? null, plan: r.account?.plan ?? null, models: modelList(r.models) });
      else if (a.auth === null) a.auth = false;
      publish();
    })();
  }

  /** Chạy `claude auth …` của tài khoản `a`. Không đọc, không ghi log thứ nó in ra: trong đó có địa chỉ đăng nhập. @param {Acct} a @param {string[]} args */
  function claudeAuth(a, args) {
    const child = spawn(claude, ['auth', ...args], { env: envFor(a.id, dir, cleanEnv(process.env)), stdio: ['pipe', 'pipe', 'pipe'] }); // stdin để mở: đóng thì nó thoát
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

  /** @param {Acct} a @returns {Promise<boolean>} */
  async function logout(a) {
    stopLogin(a);
    const code = await claudeAuth(a, ['logout']).done;
    await probe(a);
    return code === 0;
  }

  /** @param {(a: Acct, m: any) => any} f @param {boolean} [own] chỉ cho tài khoản thêm vào, và khi không còn lượt nào chạy */
  const on = (f, own = false) => async (/** @type {any} */ m) => {
    const a = accts.get(m.acct);
    if (!a) return fail(NOT_HERE);
    if (own && a.id === 'main') return fail(IS_MAIN);
    if (own && a.sessions.busy()) return fail(BUSY);
    return f(a, m);
  };

  const handle = {
    'acct-add': async () => {
      if (accts.size >= MAX) return fail(`Tối đa ${MAX} tài khoản.`);
      let id;
      do id = 'a' + crypto.randomBytes(4).toString('hex'); while (accts.has(id));
      const taken = new Set([...accts.values()].map((a) => a.color));
      const a = open({ id, name: `Tài khoản ${accts.size + 1}`, color: COLORS.find((c) => !taken.has(c)) ?? COLORS[accts.size % COLORS.length] });
      save();
      publish();
      probe(a);
      return { ok: true, id };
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
    'acct-logout': on(async (a) => await logout(a) ? OK : fail('Đăng xuất không thành công.'), true),
    'acct-remove': on(async (a) => {
      // luôn đăng xuất, cả khi đang tưởng là chưa đăng nhập (vừa đăng nhập xong mà chưa hỏi lại kịp): xóa là xóa cả đăng nhập
      stopLogin(a);
      const out = await claudeAuth(a, ['logout']).done === 0;
      if (accts.get(a.id) !== a) return OK; // tin xóa thứ hai đã làm xong
      if (!out && a.auth !== false) { probe(a); return fail('Đăng xuất không thành công nên chưa xóa tab này.'); }
      if (a.sessions.busy()) return fail(BUSY); // có lượt mới trong lúc chờ đăng xuất
      stopLogin(a);
      a.sessions.disconnectAll();
      accts.delete(a.id); // từ đây lần hỏi đang chạy không ghi gì nữa; chờ nó thoát để thư mục không mọc lại
      // ponytail: chỉ chờ lần hỏi gần nhất, và Claude Code có thể còn đang thoát; thư mục mồ côi thì dọn tay trong ~/.deskpocket/accounts
      await a.probing?.catch(() => {});
      fs.rmSync(home(a.id), { recursive: true, force: true });
      save();
      publish();
      return OK;
    }, true),
    'acct-check': on((a) => { probe(a); return OK; }),
  };

  load();
  save();

  return {
    list,
    /** @param {any} id */
    of: (id) => accts.get(id)?.sessions,
    handle,
    /** Hỏi lại các tài khoản có lần hỏi gần nhất cũ hơn `maxAgeMs`, hoặc đang chưa đăng nhập (có thể vừa đăng nhập ở terminal). */
    refresh: (maxAgeMs = 0) => Promise.all([...accts.values()].filter((a) => a.auth === false || Date.now() - a.at >= maxAgeMs).map(probe)),
    disconnectAll() { for (const a of accts.values()) a.sessions.disconnectAll(); },
    idle: async () => { await Promise.all([...accts.values()].map((a) => a.sessions.idle())); },
    stopLogins() { for (const a of accts.values()) stopLogin(a); },
  };
}
