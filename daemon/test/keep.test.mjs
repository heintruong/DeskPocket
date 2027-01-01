// Giữ phiên của card khỏi bị Claude Code dọn (bảng ở docs/plans/2026-12-30-giu-phien-30-ngay.md, số trong ngoặc là dòng của bảng).
// Thư mục tạm, `query` giả; bài cuối chạy Claude Code thật đi kèm SDK với API giả. Không gọi Claude thật, không đụng ~/.claude* thật.
import { WIN, envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { createAccounts } from '../accounts.js';
import { keepSessions } from '../keep.js';
import { createSaved } from '../saved.js';
import { api } from './fixtures/fake-api.mjs';

const DAY = 86400_000;
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-keep-'))); dirs.push(d); return d; };
const age = (f, days) => { const at = new Date(Date.now() - days * DAY); fs.utimesSync(f, at, at); };
const days = f => Math.round((Date.now() - fs.statSync(f).mtimeMs) / DAY);
/** File `f` dưới `dir`, giờ sửa lùi `old` ngày. */
function put(dir, f, old = 45) {
  const p = path.join(dir, f);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, 'nội dung ' + f);
  age(p, old);
  return p;
}
/** Một thư mục cấu hình giả, thư mục quản lý giả (chưa có), và `keep` chạy trên chúng. */
function world() {
  const root = tmp(), cfg = path.join(root, '.claude'), managed = path.join(root, 'managed');
  fs.mkdirSync(cfg);
  return { root, cfg, managed, keep: (sids, o) => keepSessions(cfg, new Set(sids), { managed, ...o }) };
}

test('(1–4) đổi giờ đúng phiên của card: file cũ thành 7 ngày trước, nội dung giữ nguyên, tool-results cũng vậy; phiên mới và phiên khác để yên', async () => {
  const w = world();
  const old = put(w.cfg, 'projects/p/a.jsonl'), tool = put(w.cfg, 'projects/p/a/tool-results/x.txt'), far = put(w.cfg, 'projects/q/b.jsonl'), result = put(w.cfg, 'projects/q/b/tool-results/y.txt');
  const young = put(w.cfg, 'projects/p/c.jsonl', 3), fresh = put(w.cfg, 'projects/p/d.jsonl', 0), under = put(w.cfg, 'projects/p/d/tool-results/z.txt');
  const theirs = put(w.cfg, 'projects/p/e.jsonl'), their = put(w.cfg, 'projects/p/e/tool-results/x.txt'), memory = put(w.cfg, 'projects/p/memory/MEMORY.md');
  await w.keep(['a', 'b', 'c', 'd']);
  assert.deepEqual([old, tool, far, result, under].map(days), [7, 7, 7, 7, 7]);
  assert.deepEqual([young, fresh, theirs, their, memory].map(days), [3, 0, 45, 45, 45]);
  assert.equal(fs.readFileSync(old, 'utf8'), 'nội dung projects/p/a.jsonl');
});

test('(16, 17) chỉ đổi file cũ hơn 8 ngày, về 7 ngày; chạy lại ngay thì không đổi gì', async () => {
  const w = world(), near = put(w.cfg, 'projects/p/a.jsonl', 7.9), past = put(w.cfg, 'projects/p/b.jsonl', 8.1), was = fs.statSync(near).mtimeMs;
  await w.keep(['a', 'b']);
  assert.deepEqual([fs.statSync(near).mtimeMs, days(past)], [was, 7]);
  const touched = [];
  await w.keep(['a', 'b'], { touch: async p => touched.push(p) });
  assert.deepEqual(touched, []);
});

test('(18) mã phiên lạ trong file bàn hay kho "Đã đóng" bị bỏ: không đổi giờ file nào không phải phiên', async () => {
  const good = randomUUID(), bad = ['', 'memory', '.', '..', '../../ngoai/x', 'a/b', 'a\\b', 'x'.repeat(1e5), 'ghi-chu.txt'];
  const card = (n, sid) => ({ id: 'd' + n, type: 'work', status: 'done', turns: [{ id: 't' + n, text: 'q', state: 'done', atts: [], logs: [], events: [], lists: [], sid, lastUuid: randomUUID() }] });
  const docs = { 'desk-claude': { n: 99, view: { cards: {}, notes: [] }, cards: [good, ...bad].map((sid, i) => card(i + 1, sid)) },
    'closed-claude': { items: [{ id: 'd50', at: Date.now(), place: {}, cards: [card(50, 'memory')] }] } };
  const saved = createSaved({ store: { read: async key => ({ doc: structuredClone(docs[key]), note: null }), write: async () => {} }, key: 'desk-claude' });
  await saved.ready;
  assert.deepEqual([...saved.sessions()], [good]);
  const w = world(), mine = put(w.cfg, `projects/p/${good}.jsonl`), not = [put(w.cfg, 'projects/p/memory/MEMORY.md'), put(w.cfg, 'projects/p/ghi-chu.txt'), put(w.cfg, 'projects/p/khac.jsonl')];
  await w.keep(saved.sessions());
  assert.deepEqual([mine, ...not].map(days), [7, 45, 45, 45]);
});

test('(6) không còn file, không có projects/, không có thư mục cấu hình: không làm gì và không ném', async () => {
  const w = world();
  await w.keep(['a']);
  await keepSessions(path.join(w.root, 'khong-co'), new Set(['a']), { managed: w.managed });
  const other = put(w.cfg, 'projects/p/e.jsonl');
  await w.keep(['a']);
  await w.keep([]);
  assert.equal(days(other), 45);
});

test('(7, 8) không đi theo liên kết thư mục (symlink, hay junction trên Windows): thư mục dự án, thư mục trong phiên, cả projects/ trỏ ra ngoài', async () => {
  const w = world(), out = path.join(w.root, 'ngoai');
  const inDir = put(out, 'du-an/b.jsonl'), deep = put(out, 'sau/x.txt'), real = put(w.cfg, 'projects/p/c.jsonl');
  fs.symlinkSync(path.join(out, 'du-an'), path.join(w.cfg, 'projects/link'), 'junction');
  fs.mkdirSync(path.join(w.cfg, 'projects/p/c'));
  fs.symlinkSync(path.join(out, 'sau'), path.join(w.cfg, 'projects/p/c/thu-muc'), 'junction');
  await w.keep(['b', 'c']);
  assert.deepEqual([inDir, deep, real].map(days), [45, 45, 7]);

  const v = world(), far = path.join(v.root, 'kho'), kept = put(far, 'p/a.jsonl');
  fs.symlinkSync(far, path.join(v.cfg, 'projects'), 'junction');
  await v.keep(['a']);
  assert.equal(days(kept), 45);
});

test('(7) không đi theo symlink tới file', { skip: WIN && 'tạo symlink tới file trên Windows cần quyền riêng' }, async () => {
  const w = world(), file = put(w.root, 'ngoai/a.jsonl'), deep = put(w.root, 'ngoai/sau.txt');
  put(w.cfg, 'projects/p/c.jsonl');
  fs.mkdirSync(path.join(w.cfg, 'projects/p/c'));
  fs.symlinkSync(file, path.join(w.cfg, 'projects/p/a.jsonl'));
  fs.symlinkSync(deep, path.join(w.cfg, 'projects/p/c/l.txt'));
  await w.keep(['a', 'c']);
  assert.deepEqual([file, deep].map(days), [45, 45]);
});

test('(9–11) người dùng hay công ty đã khai cleanupPeriodDays thì không đụng; cấu hình hỏng hay khai thứ khác thì vẫn giữ', async () => {
  const run = async (where, text) => {
    const w = world(), f = put(w.cfg, 'projects/p/a.jsonl');
    put(w.root, where, 0);
    fs.writeFileSync(path.join(w.root, where), text);
    await w.keep(['a']);
    return days(f);
  };
  assert.deepEqual(await Promise.all([
    run('.claude/settings.json', '{"cleanupPeriodDays": 5}'), run('.claude/settings.json', '\uFEFF{"cleanupPeriodDays": 90}'),
    run('managed/managed-settings.json', '{"cleanupPeriodDays": 7}'), run('managed/managed-settings.d/10-luu.json', '{"cleanupPeriodDays": 14}'),
  ]), [45, 45, 45, 45]);
  assert.deepEqual(await Promise.all([
    run('.claude/settings.json', '{"model": "opus"}'), run('.claude/settings.json', '{hỏng'), run('.claude/settings.json', 'null'),
    run('managed/managed-settings.d/ghi-chu.txt', '{"cleanupPeriodDays": 14}'),
  ]), [7, 7, 7, 7]);
});

test('(12) một file không đổi được giờ thì các file khác vẫn được đổi', async () => {
  const w = world(), a = put(w.cfg, 'projects/p/a.jsonl'), b = put(w.cfg, 'projects/p/b.jsonl'), c = put(w.cfg, 'projects/p/c.jsonl');
  await w.keep(['a', 'b', 'c'], { touch: (p, ...at) => p === b ? Promise.reject(Object.assign(new Error('EPERM'), { code: 'EPERM' })) : fs.promises.lutimes(p, ...at) });
  assert.deepEqual([a, b, c].map(days), [7, 45, 7]);
});

/** Một lần chạy daemon trên thư mục nhà `home`, mỗi lượt trả lời ngay với phiên mới (nối lại thì giữ mã). */
async function daemon(t, home, keepOpts = { managed: path.join(home, 'khong-co') }) {
  const out = [], calls = [];
  const fake = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [{ value: 'opus', displayName: 'Opus' }] };
    const sid = options.resume && !options.forkSession ? options.resume : randomUUID();
    calls.push(sid);
    const it = (async function* () {
      await prompt[Symbol.asyncIterator]().next();
      yield { type: 'system', subtype: 'init', session_id: sid };
      yield { type: 'assistant', parent_tool_use_id: null, uuid: randomUUID(), message: { content: [{ type: 'text', text: 'ok' }] } };
      yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
    })();
    return Object.assign(it, { interrupt: async () => {}, getContextUsage: async () => ({ percentage: 1 }) });
  };
  const a = createAccounts({ home, query: fake, spawn() { throw new Error('không được chạy'); }, claude: '/claude', emit: m => out.push(m), keepOpts });
  t.after(async () => { a.disconnectAll(); await a.idle(); });
  await a.play();
  const done = async (acct, n) => { const end = Date.now() + 3000; while (out.filter(m => m.acct === acct && m.patch?.status === 'done').length < n) { assert.ok(Date.now() < end, 'chờ mãi không xong lượt'); await new Promise(r => setTimeout(r, 2)); } };
  const cfg = { model: 'opus', mode: 'ask', effort: 'low', folder: null };
  return { a, out, calls, done, ask: (acct, text) => a.of(acct).ask({ text, cfg, msg: randomUUID() }), prompt: (acct, card, text) => a.of(acct).prompt({ card, text, cfg, msg: randomUUID() }), stop: async () => { a.disconnectAll(); await a.idle(); } };
}

test('(5, 13, 14) giữ mọi phiên bàn và kho "Đã đóng" còn trỏ tới, mỗi tab trong thư mục của nó; tab đã đóng thì thôi', async t => {
  const home = tmp();
  const first = await daemon(t, home);
  assert.equal((await first.a.handle['acct-add']({ inst: 'claude-b' })).id, 'claude-b');
  await first.ask('claude', 'một'); await first.done('claude', 1);
  await first.prompt('claude', 'd1', 'hai'); await first.done('claude', 2); // cùng card, cùng phiên
  await first.ask('claude', 'sẽ đóng'); await first.done('claude', 3);
  await first.ask('claude-b', 'tab kia'); await first.done('claude-b', 1);
  assert.deepEqual(await first.a.of('claude').close({ card: 'd2' }), { ok: true, id: 'd2' });
  await first.stop();
  const [board, , closed, other] = first.calls;
  // Phiên chỉ còn được nhắc ở lượt cũ và ở `base`: sửa thẳng file bàn như một card đã rẽ nhánh, đã /clear
  const file = path.join(home, '.deskpocket', 'desk-claude.json'), desk = JSON.parse(fs.readFileSync(file, 'utf8')), [older, base] = [randomUUID(), randomUUID()];
  desk.cards[0].turns[0].sid = older;
  desk.cards[0].base = { sid: base, lastUuid: randomUUID(), tasks: [] };
  fs.writeFileSync(file, JSON.stringify(desk));

  const plant = (inst, sid) => put(path.join(home, '.' + inst), `projects/p/${sid}.jsonl`);
  const mine = [board, older, base, closed].map(s => plant('claude', s)), theirs = plant('claude-b', other);
  const not = [plant('claude', other), plant('claude-b', board), plant('claude', randomUUID())];
  const next = await daemon(t, home);
  await next.a.keep();
  assert.deepEqual([...mine, theirs].map(days), [7, 7, 7, 7, 7]);
  assert.deepEqual(not.map(days), [45, 45, 45]);

  assert.equal((await next.a.handle['acct-remove']({ acct: 'claude-b' })).ok, true);
  age(theirs, 45);
  await next.a.keep();
  assert.equal(days(theirs), 45);

  // (19) mở lại tab thì giữ ngay, không đợi tới giờ
  assert.equal((await next.a.handle['acct-add']({ inst: 'claude-b' })).id, 'claude-b');
  await until(() => days(theirs) === 7, 'mở lại tab thì phiên của nó được giữ');
});

const until = async (f, what, ms = 10_000) => { const end = Date.now() + ms; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 10)); } };

test('(20) giữ phiên hỏng thì chỉ báo ở terminal, daemon không chết', async t => {
  const home = tmp();
  put(home, '.claude/projects/p/a.jsonl');
  const first = await daemon(t, home);
  await first.ask('claude', 'một'); await first.done('claude', 1);
  await first.stop();
  const said = t.mock.method(console, 'error', () => {});
  const next = await daemon(t, home, { now: () => { throw new Error('hỏng'); } });
  await next.a.keep(); // không ném
  assert.match(String(said.mock.calls[0]?.arguments[0]), /claude/);
});

test('(21) server.js thật giữ phiên lúc khởi động, rồi mỗi giờ một lần', { timeout: 60_000 }, async t => {
  const root = tmp(), home = path.join(root, 'home'), temp = path.join(root, 'tmp'), sid = randomUUID();
  for (const d of [home, temp]) fs.mkdirSync(d);
  fs.mkdirSync(path.join(home, '.deskpocket'), { mode: 0o700 });
  const card = { id: 'd1', type: 'work', status: 'done', turns: [{ id: 't1', text: 'q', state: 'done', atts: [], logs: [], events: [], lists: [], sid, lastUuid: randomUUID() }] };
  fs.writeFileSync(path.join(home, '.deskpocket', 'desk-claude.json'), JSON.stringify({ version: 1, n: 1, view: { cards: {}, notes: [] }, cards: [card] }));
  const file = put(home, `.claude/projects/p/${sid}.jsonl`);
  const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const hour = pathToFileURL(fileURLToPath(new URL('./fixtures/by-hand-hour.mjs', import.meta.url))).href;
  const child = spawn(process.execPath, ['--import', hour, fileURLToPath(new URL('../server.js', import.meta.url)), '--port', String(port)],
    { env: { ...envOf(home, temp), ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let err = ''; child.stderr.on('data', d => { err += d; });
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const gone = new Promise(r => child.once('exit', r)); child.kill('SIGKILL'); await gone; }
    await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  await until(() => days(file) === 7, 'giữ lúc khởi động; daemon báo: ' + err, 20_000);
  age(file, 45);
  child.send('hour');
  await until(() => days(file) === 7, 'giữ ở lần hẹn mỗi giờ; daemon báo: ' + err);
});

test('(15) Claude Code thật đi kèm SDK ghi phiên đúng chỗ daemon tìm để giữ', { timeout: 60_000 }, async t => {
  const root = tmp(), home = path.join(root, 'home'), temp = path.join(root, 'tmp');
  for (const d of [home, temp]) fs.mkdirSync(d);
  const model = await api([]), out = [];
  const env = { ...envOf(home, temp), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const a = createAccounts({ home, spawn() { throw new Error('không được chạy'); }, claude: '/claude', emit: m => out.push(m), keepOpts: { managed: path.join(home, 'khong-co') },
    query: x => query({ ...x, options: { ...x.options, env } }) });
  t.after(async () => { a.disconnectAll(); await a.idle(); model.close(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  await a.play();
  assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'haiku', mode: 'ask', effort: 'low', folder: null }, msg: randomUUID() }), { ok: true });
  const end = Date.now() + 40_000;
  while (!out.some(m => ['done', 'error'].includes(m.patch?.status))) { assert.ok(Date.now() < end, 'chờ mãi không xong lượt'); await new Promise(r => setTimeout(r, 20)); }
  await a.idle();
  const projects = path.join(home, '.claude', 'projects');
  const files = fs.readdirSync(projects).flatMap(p => fs.readdirSync(path.join(projects, p)).filter(f => f.endsWith('.jsonl')).map(f => path.join(projects, p, f)));
  assert.equal(files.length, 1, 'một lượt, một file phiên');
  age(files[0], 45);
  await a.keep();
  assert.equal(days(files[0]), 7);
});
